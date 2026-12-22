import { describe, expect, it } from 'vitest';
import { bulkTextToRows, rowsToBulkText } from '../lib/bulkEdit';
import { applySnippet, preRequestSnippets, testSnippets } from '../lib/scriptSnippets';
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

  it('keeps rows the text leaves untouched exactly as they were', () => {
    const original = [
      row({ key: 'custom:id', value: 'sku-55' }),
      row({ key: 'template', value: 'alpha\nbeta' }),
      row({ key: 'other', value: '1' }),
    ];
    const text = rowsToBulkText(original).replace('other:1', 'other:2');
    const next = bulkTextToRows(text, original);
    expect(next.filter(item => item.key).map(item => [item.key, item.value])).toEqual([
      ['custom:id', 'sku-55'],
      ['template', 'alpha\nbeta'],
      ['other', '2'],
    ]);
    expect(next[0]).toBe(original[0]);
    expect(next[1]).toBe(original[1]);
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
      expect(() => new Function(`return async () => {\n${snippet.code}\n}`)).not.toThrow();
    }
  });

  it('appends to an existing script instead of replacing it', () => {
    expect(applySnippet('', null, 'a()')).toBe('a()\n');
    expect(applySnippet('a()\n', null, 'b()')).toBe('a()\nb()\n');
    expect(applySnippet('a()\n\n\n', null, 'b()')).toBe('a()\nb()\n');
  });

  it('inserts at the cursor line when the cursor was placed', () => {
    expect(applySnippet('a()\nb()\n', 0, 'x()')).toBe('x()\na()\nb()\n');
    expect(applySnippet('a()\nb()\n', 2, 'x()')).toBe('a()\nx()\nb()\n');
    expect(applySnippet('a()\n\nb()', 4, 'x()\ny()')).toBe('a()\nx()\ny()\nb()');
    expect(applySnippet('if (a) {\n  b()\n}', 14, 'x()\ny()')).toBe('if (a) {\n  b()\n  x()\n  y()\n}');
    expect(applySnippet('if (a) {\n  b()\n}', 11, 'x()')).toBe('if (a) {\n  x()\n  b()\n}');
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

  it('keeps a plain variable that shares its name with a hidden secret', () => {
    const shared = [
      { ...mkRow(), key: 'region', value: 'masked', secret: true },
      { ...mkRow(), key: 'region', value: 'region-public' },
      { ...mkRow(), key: 'other', value: '1' },
    ];
    const next = bulkTextToRows('region:region-public\nother:2', shared, true);
    expect(next.filter(row => row.key).map(row => [row.key, row.value, row.secret ?? false])).toEqual([
      ['region', 'masked', true],
      ['region', 'region-public', false],
      ['other', '2', false],
    ]);
  });

  it('carries a linked secret over when the text keeps the variable', () => {
    const [token] = bulkTextToRows('token:', rows);
    expect(token.secretRef).toBe(ref);
  });
});
