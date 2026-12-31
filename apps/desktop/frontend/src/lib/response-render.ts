import type { ResponseLine } from './types/models';
import { escapeHtml } from './utils';

export type ResponseRenderMode = 'json' | 'html' | 'text';

export type ResponseSearchOptions = {
  caseSensitive?: boolean;
  wholeWord?: boolean;
  regex?: boolean;
};

type CountMatchesOptions = {
  chunkSize?: number;
  shouldContinue?: () => boolean;
  search?: ResponseSearchOptions;
};

type SearchPlan =
  | { kind: 'none' }
  | { kind: 'literal'; needle: string; caseSensitive: boolean }
  | { kind: 'pattern'; re: RegExp };

const searchPlanCache = new Map<string, SearchPlan>();
const SEARCH_PLAN_CACHE_LIMIT = 32;

const DEFAULT_MATCH_CHUNK_SIZE = 256 * 1024;
const RESPONSE_DOM_NODE_BUDGET = 2_500;
const RESPONSE_LONG_LINE_CHARS = 4_096;
const RESPONSE_TEXT_CHARS_PER_COST_UNIT = 256;
const JSON_TOKEN_RE = /("[^\\"]*(?:\\(?:u[a-zA-Z0-9]{4}|[^u])[^\\"]*)*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g;

function escapeRegExp(text: string) {
  return text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
}

function compilePattern(source: string, options: ResponseSearchOptions): RegExp | null {
  const flags = options.caseSensitive ? 'gu' : 'giu';
  const body = options.wholeWord ? `(?<![\\p{L}\\p{N}_])(?:${source})(?![\\p{L}\\p{N}_])` : source;
  try {
    return new RegExp(body, flags);
  } catch {
    if (!options.regex) return null;
  }
  const loose = options.wholeWord ? `(?<!\\w)(?:${source})(?!\\w)` : source;
  try {
    return new RegExp(loose, flags.replace('u', ''));
  } catch {
    return null;
  }
}

function buildSearchPlan(query: string, options: ResponseSearchOptions): SearchPlan {
  const text = options.regex ? query : query.trim();
  if (!text) return { kind: 'none' };
  if (!options.regex && !options.wholeWord) {
    return { kind: 'literal', needle: options.caseSensitive ? text : text.toLowerCase(), caseSensitive: Boolean(options.caseSensitive) };
  }
  const re = compilePattern(options.regex ? text : escapeRegExp(text), options);
  return re ? { kind: 'pattern', re } : { kind: 'none' };
}

function searchPlan(query: string, options: ResponseSearchOptions = {}): SearchPlan {
  const key = `${options.caseSensitive ? 1 : 0}${options.wholeWord ? 1 : 0}${options.regex ? 1 : 0}${query}`;
  const cached = searchPlanCache.get(key);
  if (cached) return cached;
  const plan = buildSearchPlan(query, options);
  if (searchPlanCache.size >= SEARCH_PLAN_CACHE_LIMIT) searchPlanCache.clear();
  searchPlanCache.set(key, plan);
  return plan;
}

export function responseSearchError(query: string, options: ResponseSearchOptions = {}): string {
  if (!options.regex || !query) return '';
  return searchPlan(query, options).kind === 'none' ? 'Invalid regular expression' : '';
}

function lineMatchRanges(line: string, plan: SearchPlan): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  if (plan.kind === 'literal') {
    const haystack = plan.caseSensitive ? line : line.toLowerCase();
    let pos = 0;
    while (true) {
      const idx = haystack.indexOf(plan.needle, pos);
      if (idx === -1) break;
      ranges.push([idx, idx + plan.needle.length]);
      pos = idx + plan.needle.length;
    }
  } else if (plan.kind === 'pattern') {
    const re = plan.re;
    re.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = re.exec(line)) !== null) {
      const start = match.index;
      const end = start + match[0].length;
      if (end === start) {
        re.lastIndex = start + ((line.codePointAt(start) ?? 0) > 0xffff ? 2 : 1);
        if (re.lastIndex > line.length) break;
        continue;
      }
      ranges.push([start, end]);
    }
  }
  return ranges;
}

function countLineMatchesPlan(line: string, plan: SearchPlan): number {
  if (plan.kind === 'literal') {
    const needleLen = plan.needle.length;
    if (line.length < needleLen) return 0;
    const haystack = plan.caseSensitive ? line : line.toLowerCase();
    let count = 0;
    let pos = 0;
    while (true) {
      const idx = haystack.indexOf(plan.needle, pos);
      if (idx === -1) break;
      count += 1;
      pos = idx + needleLen;
    }
    return count;
  }
  if (plan.kind === 'pattern') {
    const re = plan.re;
    re.lastIndex = 0;
    let count = 0;
    let match: RegExpExecArray | null;
    while ((match = re.exec(line)) !== null) {
      const start = match.index;
      const end = start + match[0].length;
      if (end === start) {
        re.lastIndex = start + ((line.codePointAt(start) ?? 0) > 0xffff ? 2 : 1);
        if (re.lastIndex > line.length) break;
        continue;
      }
      count += 1;
    }
    return count;
  }
  return 0;
}

function countPatternLines(source: string, plan: SearchPlan, from: number, budget: number) {
  let count = 0;
  let pos = from;
  while (pos <= source.length && budget > 0) {
    let next = source.indexOf('\n', pos);
    if (next === -1) next = source.length;
    let end = next;
    if (end > pos && source.charCodeAt(end - 1) === 13) end -= 1;
    count += countLineMatchesPlan(source.slice(pos, end), plan);
    budget -= end - pos + 1;
    pos = next + 1;
  }
  return { count, next: pos };
}

function countMatchesChunk(source: string, needle: string, start: number, end: number, caseSensitive = false) {
  const scanEnd = Math.min(source.length, end + needle.length - 1);
  const slice = source.slice(start, scanEnd);
  const haystack = caseSensitive ? slice : slice.toLowerCase();
  let count = 0;
  let pos = 0;
  let nextStart = end;
  while (true) {
    const idx = haystack.indexOf(needle, pos);
    if (idx === -1 || start + idx >= end) return { count, nextStart };
    count += 1;
    nextStart = start + idx + needle.length;
    pos = idx + needle.length;
  }
}

function countStep(source: string, plan: SearchPlan, start: number, chunkSize: number) {
  if (plan.kind === 'pattern') return countPatternLines(source, plan, start, chunkSize);
  if (plan.kind !== 'literal') return { count: 0, next: source.length + 1 };
  const end = Math.min(source.length, start + chunkSize);
  const chunk = countMatchesChunk(source, plan.needle, start, end, plan.caseSensitive);
  return { count: chunk.count, next: Math.max(chunk.nextStart, end) };
}

function countEnd(source: string, plan: SearchPlan) {
  return plan.kind === 'pattern' ? source.length + 1 : source.length;
}

export function countMatches(source: string, query: string, options: CountMatchesOptions = {}) {
  const plan = searchPlan(query, options.search);
  if (plan.kind === 'none') return 0;
  let count = 0;
  const chunkSize = Math.max(plan.kind === 'literal' ? plan.needle.length : 1, options.chunkSize ?? DEFAULT_MATCH_CHUNK_SIZE);
  const end = countEnd(source, plan);
  for (let start = 0; start < end;) {
    if (options.shouldContinue && !options.shouldContinue()) return count;
    const step = countStep(source, plan, start, chunkSize);
    count += step.count;
    start = step.next;
  }
  return count;
}

export async function countMatchesAsync(source: string, query: string, options: CountMatchesOptions = {}) {
  const plan = searchPlan(query, options.search);
  if (plan.kind === 'none') return 0;
  const chunkSize = Math.max(plan.kind === 'literal' ? plan.needle.length : 1, options.chunkSize ?? DEFAULT_MATCH_CHUNK_SIZE);
  const total = countEnd(source, plan);
  let count = 0;
  let start = 0;

  return new Promise<number>((resolve) => {
    const step = () => {
      if (options.shouldContinue && !options.shouldContinue()) {
        resolve(count);
        return;
      }
      const chunk = countStep(source, plan, start, chunkSize);
      count += chunk.count;
      start = chunk.next;
      if (start >= total) {
        resolve(count);
      } else {
        globalThis.setTimeout(step, 0);
      }
    };
    globalThis.setTimeout(step, 0);
  });
}

function jsonTokenClass(token: string) {
  if (/^"/.test(token)) return /:$/.test(token) ? 'jk' : 'js';
  if (/^(true|false)$/.test(token)) return 'jb';
  if (token === 'null') return 'jnull';
  return 'jn';
}

function normalizeRenderMode(mode: ResponseRenderMode | boolean): ResponseRenderMode {
  if (mode === true) return 'json';
  if (mode === false) return 'text';
  return mode;
}

type SearchMarks = { ranges: Array<{ start: number; end: number; index: number }>; currentIndex: number };

function lineSearchMarks(line: string, query: string, counter: { value: number }, currentIndex: number, options?: ResponseSearchOptions): SearchMarks {
  const ranges: SearchMarks['ranges'] = [];
  for (const [start, end] of lineMatchRanges(line, searchPlan(query, options))) {
    ranges.push({ start, end, index: counter.value });
    counter.value += 1;
  }
  return { ranges, currentIndex };
}

function markSegment(text: string, offset: number, marks: SearchMarks) {
  const end = offset + text.length;
  let html = '';
  let pos = 0;
  for (const range of marks.ranges) {
    if (range.end <= offset + pos) continue;
    if (range.start >= end) break;
    const from = Math.max(range.start, offset) - offset;
    const to = Math.min(range.end, end) - offset;
    if (from > pos) html += escapeHtml(text.slice(pos, from));
    html += `<mark class="rsp-search-hit${range.index === marks.currentIndex ? ' rsp-search-current' : ''}">${escapeHtml(text.slice(from, to))}</mark>`;
    pos = to;
  }
  if (pos < text.length) html += escapeHtml(text.slice(pos));
  return html;
}

function renderJsonLine(line: string, marks: SearchMarks) {
  JSON_TOKEN_RE.lastIndex = 0;
  let html = '';
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = JSON_TOKEN_RE.exec(line)) !== null) {
    if (match.index > last) html += markSegment(line.slice(last, match.index), last, marks);
    const token = match[0];
    html += `<span class="${jsonTokenClass(token)}">${markSegment(token, match.index, marks)}</span>`;
    last = match.index + token.length;
  }
  if (last < line.length) html += markSegment(line.slice(last), last, marks);
  return html || '&nbsp;';
}

function renderHtmlTag(token: string, offset: number, marks: SearchMarks) {
  if (/^<!--/.test(token) || /^<!\[CDATA\[/.test(token)) {
    return `<span class="hc">${markSegment(token, offset, marks)}</span>`;
  }
  if (/^<!/.test(token) || /^<\?/.test(token)) {
    return `<span class="hm">${markSegment(token, offset, marks)}</span>`;
  }

  const partRE = /(\s+|<\/?|\/?>|=|"[^"]*"|'[^']*'|[^\s=<>"']+)/g;
  let html = '';
  let last = 0;
  let match: RegExpExecArray | null;
  let tagNamePending = false;
  let tagNameSeen = false;
  let valuePending = false;

  while ((match = partRE.exec(token)) !== null) {
    if (match.index > last) html += markSegment(token.slice(last, match.index), offset + last, marks);
    const part = match[0];
    let className: string;

    if (/^\s+$/.test(part)) {
      html += markSegment(part, offset + match.index, marks);
      last = match.index + part.length;
      continue;
    }
    if (part === '<' || part === '</') {
      className = 'ht';
      tagNamePending = true;
    } else if (part === '>' || part === '/>' || part === '=') {
      className = 'ht';
      if (part === '=') valuePending = true;
    } else if (/^["']/.test(part) || valuePending) {
      className = 'js';
      valuePending = false;
    } else if (tagNamePending && !tagNameSeen) {
      className = 'hn';
      tagNamePending = false;
      tagNameSeen = true;
    } else {
      className = 'ha';
    }

    html += `<span class="${className}">${markSegment(part, offset + match.index, marks)}</span>`;
    last = match.index + part.length;
  }

  if (last < token.length) html += markSegment(token.slice(last), offset + last, marks);
  return html || markSegment(token, offset, marks);
}

function renderHtmlLine(line: string, marks: SearchMarks) {
  const tagRE = /(<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\/?[A-Za-z][^>]*>|<![^>]*>|<\?[^>]*\?>)/g;
  let html = '';
  let last = 0;
  let match: RegExpExecArray | null;

  while ((match = tagRE.exec(line)) !== null) {
    if (match.index > last) html += markSegment(line.slice(last, match.index), last, marks);
    html += renderHtmlTag(match[0], match.index, marks);
    last = match.index + match[0].length;
  }

  if (last < line.length) html += markSegment(line.slice(last), last, marks);
  return html || '&nbsp;';
}

export function shouldVirtualizeResponseBody(source: string, mode: ResponseRenderMode) {
  if (!source) return false;

  let estimatedNodes = 3 + Math.ceil(source.length / RESPONSE_TEXT_CHARS_PER_COST_UNIT);
  let currentLineLength = 0;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source.charCodeAt(i);
    if (ch === 10 || ch === 13) {
      if (ch === 13 && source.charCodeAt(i + 1) === 10) i += 1;
      estimatedNodes += 3;
      currentLineLength = 0;
      if (estimatedNodes >= RESPONSE_DOM_NODE_BUDGET) return true;
    } else {
      currentLineLength += 1;
      if (currentLineLength >= RESPONSE_LONG_LINE_CHARS) return true;
    }
  }

  if (mode === 'json') {
    JSON_TOKEN_RE.lastIndex = 0;
    while (JSON_TOKEN_RE.exec(source)) {
      estimatedNodes += 1;
      if (estimatedNodes >= RESPONSE_DOM_NODE_BUDGET) return true;
    }
  } else if (mode === 'html') {
    for (let i = 0; i < source.length; i += 1) {
      if (source.charCodeAt(i) !== 60) continue;
      estimatedNodes += 3;
      if (estimatedNodes >= RESPONSE_DOM_NODE_BUDGET) return true;
    }
  }

  return false;
}

export function countLineMatches(line: string, query: string, options?: ResponseSearchOptions) {
  return countLineMatchesPlan(line, searchPlan(query, options));
}

export function buildResponseMatchOffsets(lines: string[], query: string, options?: ResponseSearchOptions) {
  const plan = searchPlan(query, options);
  if (plan.kind === 'none') return [0];
  const offsets = new Array<number>(lines.length + 1);
  offsets[0] = 0;
  for (let i = 0; i < lines.length; i += 1) {
    offsets[i + 1] = offsets[i] + countLineMatchesPlan(lines[i], plan);
  }
  return offsets;
}

export function responseMatchLine(offsets: number[], matchIndex: number) {
  if (offsets.length < 2 || matchIndex < 0 || matchIndex >= offsets[offsets.length - 1]) return -1;
  let low = 0;
  let high = offsets.length - 1;
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2);
    if (offsets[mid] <= matchIndex) low = mid;
    else high = mid;
  }
  return low;
}

export function renderResponseBodyLine(
  line: string,
  number: number,
  mode: ResponseRenderMode | boolean,
  query: string,
  counter: { value: number },
  currentIndex: number,
  options?: ResponseSearchOptions,
): ResponseLine {
  const before = counter.value;
  const renderMode = normalizeRenderMode(mode);
  const marks = lineSearchMarks(line, query, counter, currentIndex, options);
  const html = renderMode === 'json'
    ? renderJsonLine(line, marks)
    : renderMode === 'html'
      ? renderHtmlLine(line, marks)
      : (markSegment(line, 0, marks) || '&nbsp;');
  return {
    number,
    html,
    hasCurrentMatch: counter.value > before && currentIndex >= before && currentIndex < counter.value,
  };
}

export function renderResponseBodyLines(source: string, mode: ResponseRenderMode | boolean, query: string, currentIndex: number, options?: ResponseSearchOptions): ResponseLine[] {
  const lines = source.split(/\r\n|\r|\n/);
  const counter = { value: 0 };
  return (lines.length ? lines : ['']).map((line, idx) => (
    renderResponseBodyLine(line, idx + 1, mode, query, counter, currentIndex, options)
  ));
}
