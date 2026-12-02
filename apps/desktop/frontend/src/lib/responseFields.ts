import type { AssertionOperator } from './assertions';
import { parseJsonFilter } from './jsonFilter';

export type JsonPath = Array<string | number>;

export type ResponseField = { path: JsonPath; value: unknown };

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
const MAX_SAFE_DIGITS = 15;

function indentOf(line: string) {
  return line.length - line.trimStart().length;
}

export function jsonPathAtLine(lines: string[], line: number): JsonPath | null {
  if (line < 0 || line >= lines.length) return null;
  let current = line;
  let indent = indentOf(lines[current]);
  if (/^\s*[}\]]/.test(lines[current])) {
    current -= 1;
    while (current >= 0 && indentOf(lines[current]) !== indent) current -= 1;
    if (current < 0) return null;
  }
  const path: JsonPath = [];
  while (indent > 0) {
    let index = 0;
    let parent = current - 1;
    while (parent >= 0 && indentOf(lines[parent]) >= indent) {
      if (indentOf(lines[parent]) === indent && !/^\s*[}\]]/.test(lines[parent])) index += 1;
      parent -= 1;
    }
    if (parent < 0) return null;
    if (lines[parent].endsWith('[')) {
      path.unshift(index);
    } else {
      const key = /^\s*("(?:\\.|[^"\\])*"):/.exec(lines[current]);
      if (!key) return null;
      path.unshift(JSON.parse(key[1]) as string);
    }
    current = parent;
    indent = indentOf(lines[parent]);
  }
  return path;
}

export function responseFieldAtLine(source: string, line: number): ResponseField | null {
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch {
    return null;
  }
  const path = jsonPathAtLine(source.split('\n'), line);
  if (!path) return null;
  for (const part of path) {
    if (value === null || typeof value !== 'object' || !Object.hasOwn(value, part)) return null;
    value = (value as Record<string | number, unknown>)[part];
  }
  return { path, value };
}

export function filterBasePath(query: string): JsonPath | null {
  try {
    const parsed = parseJsonFilter(query);
    if (!parsed.definite) return null;
    const path: JsonPath = [];
    for (const segment of parsed.segments) {
      const selector = segment.selectors[0];
      if (selector.kind === 'name') path.push(selector.name);
      else if (selector.kind === 'index' && selector.index >= 0) path.push(selector.index);
      else return null;
    }
    return path;
  } catch {
    return null;
  }
}

export function responseExpression(path: JsonPath) {
  return `res.body${path.map(part => typeof part === 'number' ? `[${part}]` : IDENTIFIER.test(part) ? `.${part}` : `[${JSON.stringify(part)}]`).join('')}`;
}

export function assertionTarget(path: JsonPath): string | null {
  let target = 'body';
  for (const part of path) {
    if (typeof part === 'number') target += `[${part}]`;
    else if (part.includes('{{')) return null;
    else if (IDENTIFIER.test(part)) target += `.${part}`;
    else if (!part.includes(']')) target += `["${part}"]`;
    else if (!/[.[]/.test(part) && part === part.trim()) target += `.${part}`;
    else return null;
  }
  return target;
}

function expectedText(value: string) {
  if (!value || value !== value.trim() || /[\r\n]/.test(value)) return JSON.stringify(value);
  try {
    JSON.parse(value);
    return JSON.stringify(value);
  } catch {
    return value;
  }
}

export function assertionCheck(value: unknown): { operator: AssertionOperator; value: string } {
  if (Array.isArray(value)) return { operator: 'length', value: String(value.length) };
  if (typeof value === 'string' && !value.includes('{{')) return { operator: 'eq', value: expectedText(value) };
  if (typeof value === 'number' && String(value).replace(/e.*$/, '').replace(/\D/g, '').length <= MAX_SAFE_DIGITS) return { operator: 'eq', value: String(value) };
  if (typeof value === 'boolean' || value === null) return { operator: 'eq', value: String(value) };
  return { operator: 'exists', value: '' };
}

export function suggestedVariableName(path: JsonPath) {
  const name = path.filter(part => typeof part === 'string').at(-1) ?? 'value';
  return name.replace(/[\s{}]+/g, '_') || 'value';
}

export function fieldText(value: unknown) {
  return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
}
