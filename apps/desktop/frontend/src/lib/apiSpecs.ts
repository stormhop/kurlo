import type { ApiSpec, ApiSpecFollow, ApiSpecSource, KVRow, WorkspaceApiSpecs } from './types/models';
import type { ApiSpecCandidate, ApiSpecLocation } from './backend';
import { cloneRowsForStore } from './utils';

export const API_SPEC_FOLLOWS: ApiSpecFollow[] = ['version', 'tag', 'branch'];
export const API_SPEC_FOLLOW_LABELS: Record<ApiSpecFollow, string> = { version: 'Version', tag: 'Tag', branch: 'Branch' };
export const API_SPEC_CHECK_MINUTES = 30;
export const API_SPEC_NO_VERSION = '(no version)';

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function follow(value: unknown): ApiSpecFollow {
  return value === 'tag' || value === 'branch' ? value : 'version';
}

export function normalizeApiSpecSource(raw: unknown): ApiSpecSource | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const input = raw as Record<string, unknown>;
  const id = text(input.id);
  if (!id) return null;
  const git = text(input.git);
  const url = git ? '' : text(input.url);
  const file = git || url ? '' : text(input.file);
  if (!git && !url && !file) return null;
  const headers = url && Array.isArray(input.headers) ? cloneRowsForStore(input.headers as KVRow[]) : [];
  const ignore = git ? apiSpecIgnoreList(input.ignore) : [];
  return {
    id,
    name: text(input.name) || apiSpecSourceLabel({ id, name: '', git, url, file }),
    ...(git ? { git, follow: follow(input.follow) } : {}),
    ...(git && text(input.branch) ? { branch: text(input.branch) } : {}),
    ...(url ? { url } : {}),
    ...(file ? { file } : {}),
    ...(headers.length ? { headers } : {}),
    ...(url && input.skipTlsVerification === true ? { skipTlsVerification: true } : {}),
    ...(ignore.length ? { ignore } : {}),
  };
}

export function apiSpecIgnoreList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const paths = value.map(item => text(item).replace(/^\.\//, '')).filter(Boolean);
  return [...new Set(paths)].sort();
}

export function withApiSpecIgnore(source: ApiSpecSource, ignore: Iterable<string>): ApiSpecSource {
  const { ignore: _ignore, ...rest } = source;
  const list = apiSpecIgnoreList([...ignore]);
  return list.length ? { ...rest, ignore: list } : rest;
}

export type ApiSpecCandidateGroup = 'spec' | 'empty' | 'other';

export function apiSpecCandidateGroup(candidate: ApiSpecCandidate): ApiSpecCandidateGroup {
  if (candidate.kind !== 'openapi' && candidate.kind !== 'swagger') return 'other';
  if (candidate.error) return 'spec';
  return candidate.operations > 0 || (candidate.webhooks ?? 0) > 0 ? 'spec' : 'empty';
}

export const API_SPEC_OPERATION_METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch'] as const;

function specRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function localRefTarget(root: unknown, value: unknown): unknown {
  const seen = new Set<string>();
  let current = value;
  while (specRecord(current) && typeof current.$ref === 'string' && current.$ref.startsWith('#/') && !seen.has(current.$ref)) {
    seen.add(current.$ref);
    const next = current.$ref.slice(2).split('/').reduce((node: unknown, part) => specRecord(node) ? node[part.replace(/~1/g, '/').replace(/~0/g, '~')] : undefined, root);
    if (next === undefined) return current;
    current = next;
  }
  return current;
}

export function apiSpecOperationCount(spec: unknown): number {
  const paths = specRecord(spec) ? spec.paths : undefined;
  if (!specRecord(paths)) return 0;
  let count = 0;
  for (const raw of Object.values(paths)) {
    const item = localRefTarget(spec, raw);
    if (!specRecord(item)) continue;
    for (const method of API_SPEC_OPERATION_METHODS) if (specRecord(localRefTarget(spec, item[method]))) count++;
  }
  return count;
}

export function apiSpecHasOperations(spec: unknown): boolean {
  return apiSpecOperationCount(spec) > 0;
}

export function apiSpecNameHints(specs: ApiSpec[]): Record<string, string> {
  const groups = new Map<string, ApiSpec[]>();
  for (const spec of specs) {
    const key = spec.name.trim().toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), spec]);
  }
  const hints: Record<string, string> = {};
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const paths = group.map(spec => (spec.path ?? '').split('/').filter(Boolean));
    const dirs = paths.map(parts => parts.slice(0, -1));
    const shortest = Math.min(...dirs.map(parts => parts.length));
    let head = 0;
    while (head < shortest && dirs.every(parts => parts[head] === dirs[0][head])) head++;
    let tail = 0;
    while (tail < shortest - head && dirs.every(parts => parts[parts.length - 1 - tail] === dirs[0][dirs[0].length - 1 - tail])) tail++;
    group.forEach((spec, index) => {
      const middle = dirs[index].slice(head, dirs[index].length - tail).join('/');
      hints[spec.id] = middle || paths[index].join('/');
    });
  }
  return hints;
}

export function normalizeApiSpec(raw: unknown, sources: ApiSpecSource[]): ApiSpec | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const input = raw as Record<string, unknown>;
  const id = text(input.id);
  const source = text(input.source);
  const owner = sources.find(candidate => candidate.id === source);
  if (!id || !owner) return null;
  const path = owner.git ? text(input.path).replace(/^\.\//, '') : '';
  if (owner.git && !path) return null;
  const version = text(input.version);
  return {
    id,
    name: text(input.name) || (path ? apiSpecNameFromPath(path) : owner.name),
    source,
    ...(path ? { path } : {}),
    ...(version ? { version } : {}),
  };
}

export function normalizeWorkspaceApiSpecs(raw: unknown): WorkspaceApiSpecs | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const input = raw as Record<string, unknown>;
  const sources: ApiSpecSource[] = [];
  for (const item of Array.isArray(input.sources) ? input.sources : []) {
    const source = normalizeApiSpecSource(item);
    if (source && !sources.some(existing => existing.id === source.id)) sources.push(source);
  }
  const specs: ApiSpec[] = [];
  for (const item of Array.isArray(input.specs) ? input.specs : []) {
    const spec = normalizeApiSpec(item, sources);
    if (spec && !specs.some(existing => existing.id === spec.id)) specs.push(spec);
  }
  if (!sources.length && !specs.length) return undefined;
  return { sources, specs };
}

export function apiSpecSourceKind(source: ApiSpecSource): 'git' | 'url' | 'file' {
  return source.git ? 'git' : source.url ? 'url' : 'file';
}

export function apiSpecSourceAddress(source: ApiSpecSource) {
  return source.git || source.url || source.file || '';
}

export function apiSpecSourceLabel(source: ApiSpecSource) {
  if (source.name) return source.name;
  const address = apiSpecSourceAddress(source).replace(/[\\/]+$/, '');
  const tail = address.split(/[/:\\]/).filter(Boolean).pop() ?? address;
  return tail.replace(/\.git$/i, '') || 'API specs';
}

export function apiSpecNameFromPath(path: string) {
  const parts = path.split('/').filter(Boolean);
  const file = (parts.pop() ?? path).replace(/\.(ya?ml|json)$/i, '');
  if (/^(openapi|swagger|api|spec|index)$/i.test(file) && parts.length) return parts[parts.length - 1];
  return file;
}

export function apiSpecId(name: string, taken: Iterable<string>) {
  const used = new Set(taken);
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'spec';
  let candidate = base;
  for (let i = 2; used.has(candidate); i++) candidate = `${base}-${i}`;
  return candidate;
}

export function apiSpecForFile(apiSpecs: WorkspaceApiSpecs | undefined, file: string, absolute = ''): ApiSpec | undefined {
  const source = apiSpecs?.sources.find(item => item.file && (item.file === file || (absolute && item.file === absolute)));
  return source ? apiSpecs?.specs.find(spec => spec.source === source.id) : undefined;
}

export function apiSpecFileEntries(apiSpecs: WorkspaceApiSpecs | undefined, files: { file: string; name: string }[]): { source: ApiSpecSource; specs: ApiSpec[] }[] {
  const taken = [...(apiSpecs?.sources ?? []).map(source => source.id), ...(apiSpecs?.specs ?? []).map(spec => spec.id)];
  return files.map(({ file, name }) => {
    const sourceId = apiSpecId(name, taken);
    taken.push(sourceId);
    const specId = apiSpecId(name, taken);
    taken.push(specId);
    return { source: { id: sourceId, name, file }, specs: [{ id: specId, name, source: sourceId }] };
  });
}

export function apiSpecFollow(source: ApiSpecSource | undefined): ApiSpecFollow {
  return follow(source?.follow);
}

export function apiSpecLocation(source: ApiSpecSource, spec: ApiSpec, version = spec.version ?? ''): ApiSpecLocation {
  return { repo: source.git ?? '', follow: apiSpecFollow(source), branch: source.branch ?? '', path: spec.path ?? '', version };
}

export function apiSpecSourceOf(apiSpecs: WorkspaceApiSpecs | undefined, spec: ApiSpec | undefined) {
  return spec ? apiSpecs?.sources.find(source => source.id === spec.source) : undefined;
}

export function apiSpecVersionLabel(source: ApiSpecSource | undefined, spec: ApiSpec, head = '') {
  if (!source?.git) return '';
  const pinned = spec.version || head;
  if (apiSpecFollow(source) === 'branch') return source.branch || head || 'default branch';
  return pinned;
}

type Semver = { parts: [number, number, number]; pre: string };

function parseSemver(value: string): Semver | null {
  let input = value.trim();
  const slash = input.lastIndexOf('/');
  if (slash >= 0) input = input.slice(slash + 1);
  input = input.replace(/^v/i, '').split('+')[0];
  const dash = input.indexOf('-');
  const core = dash >= 0 ? input.slice(0, dash) : input;
  const pre = dash >= 0 ? input.slice(dash + 1) : '';
  const fields = core.split('.');
  if (!fields.length || fields.length > 3 || fields.some(field => !/^\d+$/.test(field))) return null;
  const parts: [number, number, number] = [0, 0, 0];
  fields.forEach((field, index) => { parts[index] = Number(field); });
  return { parts, pre };
}

export function compareApiSpecVersions(a: string, b: string): number {
  const left = parseSemver(a);
  const right = parseSemver(b);
  if (left && !right) return 1;
  if (!left && right) return -1;
  if (!left || !right) return 0;
  for (let i = 0; i < 3; i++) {
    if (left.parts[i] !== right.parts[i]) return left.parts[i] > right.parts[i] ? 1 : -1;
  }
  if (left.pre === right.pre) return 0;
  if (!left.pre) return 1;
  if (!right.pre) return -1;
  const fa = left.pre.split('.');
  const fb = right.pre.split('.');
  for (let i = 0; i < Math.min(fa.length, fb.length); i++) {
    const na = /^\d+$/.test(fa[i]) ? Number(fa[i]) : NaN;
    const nb = /^\d+$/.test(fb[i]) ? Number(fb[i]) : NaN;
    if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na > nb ? 1 : -1;
    if (!Number.isNaN(na) && Number.isNaN(nb)) return -1;
    if (Number.isNaN(na) && !Number.isNaN(nb)) return 1;
    if (fa[i] !== fb[i]) return fa[i] > fb[i] ? 1 : -1;
  }
  return Math.sign(fa.length - fb.length);
}

export function apiSpecNewerVersion(follow: ApiSpecFollow, pinned: string, head: string): string {
  if (follow === 'branch' || !pinned || !head || head === pinned) return '';
  return compareApiSpecVersions(head, pinned) >= 0 ? head : '';
}

export type ApiSpecSeen = { hash: string; version: string };

export function apiSpecSilentChange(seen: ApiSpecSeen | undefined, head: ApiSpecSeen): { seen: ApiSpecSeen; changed: boolean } {
  if (!seen || seen.version !== head.version) return { seen: head, changed: false };
  return { seen, changed: seen.hash !== head.hash };
}

export function withApiSpecSource(apiSpecs: WorkspaceApiSpecs | undefined, source: ApiSpecSource, specs: ApiSpec[]): WorkspaceApiSpecs {
  const current = apiSpecs ?? { sources: [], specs: [] };
  const sources = current.sources.some(item => item.id === source.id)
    ? current.sources.map(item => item.id === source.id ? source : item)
    : [...current.sources, source];
  const kept = current.specs.filter(item => !specs.some(next => next.id === item.id));
  return { sources, specs: [...kept, ...specs] };
}

export function withoutApiSpecSource(apiSpecs: WorkspaceApiSpecs | undefined, sourceId: string): WorkspaceApiSpecs | undefined {
  if (!apiSpecs) return undefined;
  const next = { sources: apiSpecs.sources.filter(item => item.id !== sourceId), specs: apiSpecs.specs.filter(item => item.source !== sourceId) };
  return next.sources.length || next.specs.length ? next : undefined;
}

export function withoutApiSpec(apiSpecs: WorkspaceApiSpecs | undefined, specId: string): WorkspaceApiSpecs | undefined {
  if (!apiSpecs) return undefined;
  const next = { sources: apiSpecs.sources, specs: apiSpecs.specs.filter(item => item.id !== specId) };
  return next.sources.length || next.specs.length ? next : undefined;
}

export function withApiSpecVersion(apiSpecs: WorkspaceApiSpecs, specId: string, version: string): WorkspaceApiSpecs {
  return {
    sources: apiSpecs.sources,
    specs: apiSpecs.specs.map(spec => {
      if (spec.id !== specId) return spec;
      const { version: _old, ...rest } = spec;
      return version ? { ...rest, version } : rest;
    }),
  };
}

export function withApiSpecFollow(apiSpecs: WorkspaceApiSpecs, sourceId: string, mode: ApiSpecFollow, branch: string): WorkspaceApiSpecs {
  return {
    sources: apiSpecs.sources.map(source => {
      if (source.id !== sourceId || !source.git) return source;
      const { branch: _branch, ...rest } = source;
      return { ...rest, follow: mode, ...(branch ? { branch } : {}) };
    }),
    specs: apiSpecs.specs.map(spec => {
      if (spec.source !== sourceId) return spec;
      const { version: _version, ...rest } = spec;
      return rest;
    }),
  };
}

export function filterApiSpecs(apiSpecs: WorkspaceApiSpecs | undefined, query: string): WorkspaceApiSpecs | undefined {
  const needle = query.trim().toLowerCase();
  if (!apiSpecs || !needle) return apiSpecs;
  const matches = (...values: Array<string | undefined>) => values.some(value => value?.toLowerCase().includes(needle));
  const sourceHits = new Set(apiSpecs.sources.filter(source => matches(source.name, apiSpecSourceLabel(source), apiSpecSourceAddress(source))).map(source => source.id));
  const specs = apiSpecs.specs.filter(spec => sourceHits.has(spec.source) || matches(spec.name, spec.path, spec.version));
  const kept = new Set(specs.map(spec => spec.source));
  return { sources: apiSpecs.sources.filter(source => kept.has(source.id) || sourceHits.has(source.id)), specs };
}
