#!/usr/bin/env node
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const docsRoot = join(root, 'apps/web/src/content/docs');
const marks = /^\*\*Unreleased\.\*\* [^\n]*\n\n| \(unreleased\)/gm;
const clear = process.argv.includes('--clear');

let total = 0;
for (const name of readdirSync(docsRoot, { recursive: true }).filter(path => /\.mdx?$/.test(path) && !path.startsWith('changelog')).sort()) {
  const path = join(docsRoot, name);
  const text = readFileSync(path, 'utf8');
  const found = text.match(marks)?.length ?? 0;
  if (!found) continue;
  total += found;
  console.log(`${relative(root, path)}: ${found}`);
  if (clear) writeFileSync(path, text.replace(marks, ''));
}
console.log(clear ? `Removed ${total} unreleased marks.` : `${total} unreleased marks.`);
