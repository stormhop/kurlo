import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import {
  applyCodeFont,
  CODE_FONT_SIZE_MAX,
  CODE_FONT_SIZE_MIN,
  CODE_FONT_STORAGE_KEY,
  codeFont,
  codeFontFamilyList,
  DEFAULT_CODE_FONT,
  loadCodeFont,
  normalizeCodeFont,
  setCodeFont,
} from '../lib/codeFont';

describe('code font', () => {
  let store: Record<string, string>;
  let rootStyle: Record<string, string>;

  beforeEach(() => {
    store = {};
    rootStyle = {};
    (globalThis as { localStorage?: Storage }).localStorage = {
      getItem: (k: string) => (k in store ? store[k] : null),
      setItem: (k: string, v: string) => { store[k] = v; },
      removeItem: (k: string) => { delete store[k]; },
      clear: () => { store = {}; },
      key: () => null,
      length: 0,
    } as Storage;
    (globalThis as { document?: unknown }).document = {
      documentElement: {
        style: {
          setProperty: (name: string, value: string) => { rootStyle[name] = value; },
          removeProperty: (name: string) => { delete rootStyle[name]; },
        },
      },
    };
  });

  afterEach(() => {
    applyCodeFont(DEFAULT_CODE_FONT);
    delete (globalThis as { document?: unknown }).document;
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });

  it('keeps sizes whole and within the allowed range', () => {
    expect(normalizeCodeFont({ size: 3 }).size).toBe(CODE_FONT_SIZE_MIN);
    expect(normalizeCodeFont({ size: 99 }).size).toBe(CODE_FONT_SIZE_MAX);
    expect(normalizeCodeFont({ size: '14.6' }).size).toBe(15);
    expect(normalizeCodeFont({ size: 'big' }).size).toBe(12);
    expect(normalizeCodeFont(null)).toEqual(DEFAULT_CODE_FONT);
  });

  it('quotes each family and drops characters that could escape the CSS value', () => {
    expect(codeFontFamilyList('JetBrains Mono')).toBe('"JetBrains Mono"');
    expect(codeFontFamilyList(' "Fira Code", Menlo ,, ')).toBe('"Fira Code", "Menlo"');
    expect(codeFontFamilyList('Evil"; } body { color: red')).toBe('"Evil  body  color: red"');
    expect(codeFontFamilyList('   ')).toBe('');
    expect(codeFontFamilyList('Fi\u0000ra\u001f Code\n')).toBe('"Fira Code"');
  });

  it('applies the font as editor variables and clears them for the defaults', () => {
    applyCodeFont({ family: 'JetBrains Mono', size: 16 });
    expect(rootStyle['--code-editor-font']).toBe('"JetBrains Mono", var(--font-mono)');
    expect(rootStyle['--code-editor-size']).toBe('1rem');
    expect(get(codeFont)).toEqual({ family: 'JetBrains Mono', size: 16 });
    applyCodeFont(DEFAULT_CODE_FONT);
    expect(rootStyle).toEqual({});
  });

  it('remembers the choice and forgets it once back to the defaults', () => {
    setCodeFont({ family: 'Menlo', size: 14 });
    expect(JSON.parse(store[CODE_FONT_STORAGE_KEY])).toEqual({ family: 'Menlo', size: 14 });
    expect(loadCodeFont()).toEqual({ family: 'Menlo', size: 14 });
    setCodeFont({ family: '', size: 12 });
    expect(CODE_FONT_STORAGE_KEY in store).toBe(false);
    store[CODE_FONT_STORAGE_KEY] = '{not json';
    expect(loadCodeFont()).toEqual(DEFAULT_CODE_FONT);
  });
});
