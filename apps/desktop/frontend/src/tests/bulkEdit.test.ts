import { describe, expect, it } from 'vitest';
import { bulkTextToRows, rowsToBulkText } from '../lib/bulkEdit';
import { appendSnippet, preRequestSnippets, testSnippets } from '../lib/scriptSnippets';
import { mkRow } from '../lib/constants';
import type { KVRow } from '../lib/types/models';

function row(overrides: Partial<KVRow>): KVRow {
  return { ...mkRow(), ...overrides };
}

describe('rowsToBulkText', () => {
  it('writes one key:value per line and marks disabled rows', () => {
    const text = rowsToBulkText([
      row({ key: 'Content-Type', value: 'application/json' }),
      row({ key: 'X-Debug', value: '1', enabled: false }),
      row({ key: '', value: '' }),
    ]);

    expect(text).toBe('Content-Type:application/json\n//X-Debug:1');
  });

  it('keeps values that contain a colon intact', () => {
    expect(rowsToBulkText([row({ key: 'Authorization', value: 'Bearer a:b:c' })]))
      .toBe('Authorization:Bearer a:b:c');
  });
});

describe('bulkTextToRows', () => {
  it('parses keys, values, and disabled lines', () => {
    const rows = bulkTextToRows('Content-Type:application/json\n//X-Debug:1\n\nAccept:*/*');

    expect(rows.slice(0, 3)).toMatchObject([
      { key: 'Content-Type', value: 'application/json', enabled: true },
      { key: 'X-Debug', value: '1', enabled: false },
      { key: 'Accept', value: '*/*', enabled: true },
    ]);
  });

  it('splits on the first colon only', () => {
    expect(bulkTextToRows('Authorization:Bearer a:b:c')[0]).toMatchObject({
      key: 'Authorization',
      value: 'Bearer a:b:c',
    });
  });

  it('always leaves a trailing blank row to type into', () => {
    const rows = bulkTextToRows('a:1');
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ key: '', value: '' });
  });

  it('accepts a key with no value', () => {
    expect(bulkTextToRows('X-Trace')[0]).toMatchObject({ key: 'X-Trace', value: '' });
  });

  it('carries descriptions, secrets, and file attachments across by key', () => {
    const previous = [
      row({ key: 'token', value: 'abc', description: 'auth token', secret: true }),
      row({ key: 'avatar', value: '/tmp/a.png', isFile: true, fileName: 'a.png' }),
    ];

    const rows = bulkTextToRows('token:xyz\navatar:/tmp/a.png', previous);

    expect(rows[0]).toMatchObject({ key: 'token', value: 'xyz', description: 'auth token', secret: true });
    expect(rows[1]).toMatchObject({ key: 'avatar', isFile: true, fileName: 'a.png' });
  });

  it('round-trips a table unchanged', () => {
    const original = [
      row({ key: 'a', value: '1' }),
      row({ key: 'b', value: '2', enabled: false }),
      row({ key: '', value: '' }),
    ];

    expect(rowsToBulkText(bulkTextToRows(rowsToBulkText(original), original))).toBe(rowsToBulkText(original));
  });

  it('produces just the blank row for empty text', () => {
    expect(bulkTextToRows('   \n\n')).toHaveLength(1);
  });
});

describe('script snippets', () => {
  it('offers valid JavaScript examples for both script kinds', () => {
    expect(preRequestSnippets.length).toBeGreaterThan(0);
    expect(testSnippets.length).toBeGreaterThan(0);
    for (const snippet of [...preRequestSnippets, ...testSnippets]) {
      expect(snippet.label.trim()).not.toBe('');
      expect(snippet.code.trim()).not.toBe('');
      expect(() => new Function(snippet.code)).not.toThrow();
    }
  });

  it('appends to an existing script instead of replacing it', () => {
    expect(appendSnippet('', 'a()')).toBe('a()\n');
    expect(appendSnippet('a()\n', 'b()')).toBe('a()\nb()\n');
    expect(appendSnippet('a()\n\n\n', 'b()')).toBe('a()\nb()\n');
  });
});

describe('bulk edit of variables with secrets', () => {
  const ref = { provider: 'vault', path: 'kv/app', field: 'token' } as unknown as NonNullable<KVRow['secretRef']>;
  const rows: KVRow[] = [
    { ...mkRow(), key: 'baseUrl', value: 'https://api.test' },
    { ...mkRow(), key: 'password', value: 'hunter2', secret: true },
    { ...mkRow(), key: 'token', value: '', secretRef: ref },
  ];

  it('leaves secret and linked variables out of the text', () => {
    expect(rowsToBulkText(rows, true)).toBe('baseUrl:https://api.test');
    expect(rowsToBulkText(rows)).toContain('password:hunter2');
  });

  it('keeps hidden variables untouched and ignores a line that names one of them', () => {
    const next = bulkTextToRows('baseUrl:https://prod.test\npassword:leaked\nregion:eu', rows, true);
    expect(next.filter(row => row.key).map(row => [row.key, row.value, row.secret ?? false, Boolean(row.secretRef)])).toEqual([
      ['password', 'hunter2', true, false],
      ['token', '', false, true],
      ['baseUrl', 'https://prod.test', false, false],
      ['region', 'eu', false, false],
    ]);
  });

  it('carries a linked secret over when the text keeps the variable', () => {
    const [token] = bulkTextToRows('token:', rows);
    expect(token.secretRef).toBe(ref);
  });
});
