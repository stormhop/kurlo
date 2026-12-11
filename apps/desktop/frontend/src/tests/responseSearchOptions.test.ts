import { describe, expect, it } from 'vitest';
import {
  buildResponseMatchOffsets,
  countLineMatches,
  countMatches,
  countMatchesAsync,
  renderResponseBodyLines,
  responseSearchError,
} from '../lib/response-render';

const body = [
  '{',
  '  "name": "Иван",',
  '  "nickname": "иван_1",',
  '  "title": "Ivan the NAME",',
  '  "email": "ivan@example.com"',
  '}',
].join('\n');

function hits(source: string, query: string, options = {}) {
  return renderResponseBodyLines(source, 'json', query, -1, options)
    .flatMap(line => [...line.html.matchAll(/<mark class="rsp-search-hit[^"]*">([^<]*)<\/mark>/g)].map(match => match[1]));
}

describe('response search options', () => {
  it('ignores case by default and respects match case', () => {
    expect(countMatches(body, 'name')).toBe(3);
    expect(countMatches(body, 'name', { search: { caseSensitive: true } })).toBe(2);
    expect(countMatches(body, 'NAME', { search: { caseSensitive: true } })).toBe(1);
  });

  it('matches whole words, Cyrillic included', () => {
    expect(countMatches(body, 'иван')).toBe(2);
    expect(countMatches(body, 'иван', { search: { wholeWord: true } })).toBe(1);
    expect(countMatches(body, 'name', { search: { wholeWord: true } })).toBe(2);
    expect(hits(body, 'Иван', { wholeWord: true, caseSensitive: true })).toEqual(['Иван']);
  });

  it('searches with a regular expression per line', () => {
    expect(countMatches(body, '"\\w+":', { search: { regex: true } })).toBe(4);
    expect(hits(body, 'iv[a-z]+@', { regex: true })).toEqual(['ivan@']);
    expect(countMatches(body, '^\\s+"n', { search: { regex: true } })).toBe(2);
    expect(countMatches('a\nb', 'a\\nb', { search: { regex: true } })).toBe(0);
  });

  it('keeps regex counts, offsets and highlights in step', async () => {
    const options = { regex: true, caseSensitive: true };
    const lines = body.split('\n');
    const offsets = buildResponseMatchOffsets(lines, '[A-Z]\\w+', options);
    const total = offsets[offsets.length - 1];
    expect(total).toBe(2);
    expect(await countMatchesAsync(body, '[A-Z]\\w+', { search: options, chunkSize: 8 })).toBe(total);
    expect(hits(body, '[A-Z]\\w+', options)).toHaveLength(total);
  });

  it('skips empty regex matches without hanging', () => {
    expect(countLineMatches('abc', 'x*', { regex: true })).toBe(0);
    expect(countLineMatches('😀😀', '(?:)', { regex: true })).toBe(0);
  });

  it('reports an invalid regular expression and finds nothing', () => {
    expect(responseSearchError('(', { regex: true })).toBe('Invalid regular expression');
    expect(responseSearchError('(', {})).toBe('');
    expect(countMatches(body, '(', { search: { regex: true } })).toBe(0);
    expect(countMatches(body, '(', {})).toBe(0);
    expect(countMatches('f(x)', '(', {})).toBe(1);
  });

  it('treats regex characters literally without the regex option', () => {
    expect(countMatches('a.b axb', 'a.b', { search: { wholeWord: true } })).toBe(1);
    expect(countMatches('a.b axb', 'a.b', { search: { regex: true } })).toBe(2);
  });
});
