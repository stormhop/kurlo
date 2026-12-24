import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '..', '..');

function walk(dir: string, pattern: RegExp): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'tests' ? [] : walk(path, pattern);
    return pattern.test(name) ? [path] : [];
  });
}

function offenders(pattern: RegExp, files: RegExp, allowed: string[] = []) {
  return walk(SRC, files).filter(file => !allowed.some(name => file.endsWith(name))).flatMap(file => {
    const text = readFileSync(file, 'utf8');
    return Array.from(text.matchAll(pattern), match => `${relative(SRC, file)}:${text.slice(0, match.index).split('\n').length} ${match[0].slice(0, 90)}`);
  });
}

describe('screen states', () => {
  it('shows a failed screen with the ErrorState component', () => {
    expect(offenders(/class="request-error-(shell|card|title)"/g, /\.svelte$/, ['ErrorState.svelte'])).toEqual([]);
    expect(offenders(/<EmptyState icon="warning"/g, /\.svelte$/)).toEqual([]);
  });

  it('writes empty states with the EmptyState component', () => {
    expect(offenders(/<(div|section)[^>]*class="empty-state[\s"][^>]*>/g, /\.svelte$/, ['EmptyState.svelte', 'Select.svelte', 'ProxyWorkspace.svelte'])).toEqual([]);
  });

  it('draws messages about a problem with the Notice component', () => {
    expect(offenders(/class="[^"]*(?<!update-)\b[\w-]+-banner\b[^"]*" role="alert"/g, /\.svelte$/)).toEqual([]);
  });

  it('keeps the loader of a content area out of buttons', () => {
    expect(offenders(/<button(?:(?!<\/button>)[\s\S])*<BirdLoader/g, /\.svelte$/)).toEqual([]);
    expect(offenders(/<KurloBird mode="flying"/g, /\.svelte$/, ['BirdLoader.svelte', 'BirdSpinner.svelte'])).toEqual([]);
  });

  it('times transitions with the duration tokens', () => {
    expect(offenders(/transition:[^;{}]*?(?<![\w.-])(?!0m?s)\d*\.?\d+m?s\b[^;{}]*/g, /\.(svelte|css)$/)).toEqual([]);
  });
});
