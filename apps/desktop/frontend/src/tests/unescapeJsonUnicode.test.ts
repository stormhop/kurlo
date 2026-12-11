import { describe, expect, it } from 'vitest';
import { unescapeJsonUnicode } from '../lib/utils';

describe('copying JSON with escaped Unicode', () => {
  it('turns \\u escapes into the characters they stand for', () => {
    const raw = '{"name":"\\u0418\\u0432\\u0430\\u043d","emoji":"\\ud83d\\ude00"}';
    expect(unescapeJsonUnicode(raw)).toBe('{"name":"Иван","emoji":"😀"}');
    expect(JSON.parse(unescapeJsonUnicode(raw))).toEqual(JSON.parse(raw));
  });

  it('keeps escapes that JSON needs and escaped backslashes', () => {
    const raw = '{"q":"\\u0022","b":"\\u005c","nl":"\\u000a","lit":"\\\\u0418","lone":"\\ud83d"}';
    expect(unescapeJsonUnicode(raw)).toBe(raw);
    expect(JSON.parse(unescapeJsonUnicode(raw))).toEqual(JSON.parse(raw));
  });

  it('leaves bodies without escapes untouched', () => {
    expect(unescapeJsonUnicode('{"a":"plain"}')).toBe('{"a":"plain"}');
  });
});
