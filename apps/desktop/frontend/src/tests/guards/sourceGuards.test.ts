import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '..', '..');
const E2E = join(SRC, '..', 'e2e');

function walk(dir: string, pattern: RegExp): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'tests' || name === 'wailsjs' ? [] : walk(path, pattern);
    return pattern.test(name) ? [path] : [];
  });
}

function styleBlocks(file: string): Array<{ text: string; offset: number }> {
  const text = readFileSync(file, 'utf8');
  if (file.endsWith('.css')) return [{ text, offset: 0 }];
  return Array.from(text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g), match => ({ text: match[1], offset: match.index! + match[0].indexOf(match[1]) }));
}

function lineOf(file: string, offset: number): number {
  return readFileSync(file, 'utf8').slice(0, offset).split('\n').length;
}

function find(files: string[], pattern: RegExp, allowed: string[] = []): string[] {
  return files.flatMap(file => {
    const text = readFileSync(file, 'utf8');
    return Array.from(text.matchAll(pattern), match => `${relative(SRC, file)}:${text.slice(0, match.index).split('\n').length} ${match[0].trim()}`);
  }).filter(hit => !allowed.some(entry => hit.startsWith(entry)));
}

const WHITE_ALLOWED = [
  'styles/tokens.css',
  'lib/components/KurloBird.svelte',
  'lib/components/AboutNight.svelte',
  'lib/components/ResponsePreviewPanel.svelte',
];

describe('source guards', () => {
  it('paints white only through tokens and the few places that must stay white', () => {
    const hits = walk(SRC, /\.(css|svelte)$/).flatMap(file => styleBlocks(file).flatMap(({ text, offset }) =>
      Array.from(text.matchAll(/#fff(?:fff)?\b|(?<![-\w])white(?![-\w])/gi), match => `${relative(SRC, file)}:${lineOf(file, offset + match.index!)} ${match[0]}`)));
    expect(hits.filter(hit => !WHITE_ALLOWED.some(entry => hit.startsWith(`${entry}:`)))).toEqual([]);
  });

  it('keeps the old postman-setting row classes out of the code and tests', () => {
    expect(find([...walk(SRC, /\.(svelte|css|ts)$/), ...walk(E2E, /\.ts$/)], /\b(postman-setting|setting-copy|setting-default-muted)\b/g)).toEqual([]);
  });

  it('writes the ellipsis in UI strings as one character', () => {
    const files = walk(SRC, /\.(svelte|ts)$/);
    expect(find(files, /[A-Za-z0-9)}]\.\.\.(?=['"`<\s]|$)/gm)).toEqual([]);
    expect(find(files, /(?:placeholder|searchPlaceholder|aria-label|title|label)=["'][^"']*\.\.\.[^"']*["']/g)).toEqual([]);
  });

  it('keeps every test that reads project files in guards, which a changed-only run always includes', () => {
    const tests = join(SRC, 'tests');
    const outside = readdirSync(tests)
      .filter(name => name.endsWith('.test.ts') && /['"](?:node:)?fs(?:\/promises)?['"]/.test(readFileSync(join(tests, name), 'utf8')));
    expect(outside).toEqual([]);
  });
});
