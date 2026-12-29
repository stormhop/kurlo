import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..', '..', 'lib');
const showsPagedResponses = ['backend.ts', 'stores/features/requestExecution.ts', 'stores/features/collectionRunner.ts'];

function argument(source: string, start: number) {
  let depth = 0;
  for (let i = start; i < source.length; i++) {
    if (source[i] === '(') depth++;
    if (source[i] === ')' && --depth === 0) return source.slice(start, i + 1);
  }
  return source.slice(start);
}

describe('responses read by Kurlo itself', () => {
  it('ask for the whole body, because a large one otherwise arrives as its first page', () => {
    const calls = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter(file => /\.(ts|svelte)$/.test(file))
      .map(file => ({ file: file.replaceAll('\\', '/'), source: readFileSync(join(root, file), 'utf8') }))
      .filter(({ file }) => !showsPagedResponses.includes(file))
      .flatMap(({ file, source }) => [...source.matchAll(/\bsendHttpRequest\(/g)].map(match => ({ file, call: argument(source, match.index + match[0].length - 1) })));

    expect(calls.length).toBeGreaterThan(5);
    expect(calls.filter(({ call }) => !/\bwholeBody: true\b/.test(call)).map(({ file }) => file)).toEqual([]);
  });
});
