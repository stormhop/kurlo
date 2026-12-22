import type { ApiSpec, ApiSpecFollow, ApiSpecKind, ApiSpecSource, KVRow, WorkspaceApiSpecs } from './types/models';
import type { ApiSpecCandidate, ApiSpecLocation } from './backend';
import type { HttpRequest } from './wire';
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
  const protoPaths = url ? [] : apiSpecProtoPaths(input.protoPaths);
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
    ...(protoPaths.length ? { protoPaths } : {}),
  };
}

export function apiSpecProtoPaths(value: unknown): string[] {
  const paths = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/[\n,]/) : [];
  return [...new Set(paths.map(item => text(item).replace(/^\.\//, '').replace(/\/+$/, '')).filter(Boolean))];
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
  if (candidate.kind === 'shared') return 'other';
  if (candidate.error) return 'spec';
  return candidate.operations > 0 || (candidate.webhooks ?? 0) > 0 ? 'spec' : 'empty';
}

export const API_SPEC_OPERATION_METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'query'] as const;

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
  if (specRecord(spec) && spec.protobuf) return protoMethods(spec).length;
  if (specRecord(spec) && spec.asyncapi) return asyncOperationCount(spec);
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

function protoMethods(spec: Record<string, unknown>): unknown[] {
  return (Array.isArray(spec.services) ? spec.services : []).flatMap(service => specRecord(service) && Array.isArray(service.methods) ? service.methods : []);
}

function asyncOperationCount(spec: Record<string, unknown>): number {
  const operations = specRecord(spec.operations) ? Object.keys(spec.operations).length : 0;
  if (operations || !specRecord(spec.channels)) return operations;
  return Object.values(spec.channels).reduce<number>((count, raw) => {
    const channel = localRefTarget(spec, raw);
    if (!specRecord(channel)) return count;
    return count + (String(spec.asyncapi).startsWith('2') ? Number(Boolean(channel.publish)) + Number(Boolean(channel.subscribe)) : 1);
  }, 0);
}

export const API_SPEC_KIND_LABELS: Record<ApiSpecKind, string> = { openapi: 'REST', proto: 'gRPC', asyncapi: 'EVENT' };
const REQUEST_PROTOCOLS = new Set(['kafka', 'kafka-secure', 'mqtt', 'mqtt5', 'secure-mqtt', 'mqtts', 'ws', 'wss', 'nats', 'amqp', 'amqps']);
const PROTOCOL_LABELS: Record<string, string> = { kafka: 'Kafka', 'kafka-secure': 'Kafka', mqtt: 'MQTT', mqtt5: 'MQTT', 'secure-mqtt': 'MQTT', mqtts: 'MQTT', nats: 'NATS', amqp: 'RabbitMQ', amqps: 'RabbitMQ', ws: 'WebSocket', wss: 'WebSocket' };

export function apiSpecKindOf(kind: string | undefined): ApiSpecKind {
  return kind === 'proto' || kind === 'asyncapi' ? kind : 'openapi';
}

const COMMIT_LABEL = 7;

export function apiSpecVersionText(spec: Pick<ApiSpec, 'kind'> | undefined, version: string): string {
  return spec?.kind === 'proto' && /^[0-9a-f]{12}$/.test(version) ? version.slice(0, COMMIT_LABEL) : version;
}

export function apiSpecKindField(kind: string | undefined): Pick<ApiSpec, 'kind'> {
  return kind === 'proto' || kind === 'asyncapi' ? { kind } : {};
}

export function apiSpecProtocolLabels(protocols: string[] | undefined): string[] {
  return [...new Set((protocols ?? []).map(protocol => PROTOCOL_LABELS[protocol] ?? protocol))];
}

export function apiSpecProtocolsCallable(protocols: string[] | undefined): boolean {
  return !protocols?.length || protocols.some(protocol => REQUEST_PROTOCOLS.has(protocol));
}

export function apiSpecIsCallable(spec: unknown): boolean {
  if (!apiSpecHasOperations(spec)) return false;
  if (!specRecord(spec) || !spec.asyncapi || !specRecord(spec.servers)) return true;
  return apiSpecProtocolsCallable(Object.values(spec.servers).map(raw => localRefTarget(spec, raw)).filter(specRecord).map(server => String(server.protocol ?? '').toLowerCase()).filter(Boolean));
}

const SPEC_REFERENCE = 'spec:';

export type SpecWireSource = NonNullable<HttpRequest['specs']>[string];

export function specReference(specId: string): string {
  return SPEC_REFERENCE + specId;
}

export function specReferenceId(path: string | undefined): string {
  const value = path?.trim() ?? '';
  return value.startsWith(SPEC_REFERENCE) ? value.slice(SPEC_REFERENCE.length).trim() : '';
}

export function requestSpecPaths(request: { grpcProtoFilePath?: string; requestType?: string; kafka?: { schemaPath?: string; keySchemaPath?: string; topics?: { schemaPath?: string; keySchemaPath?: string }[] }; nats?: { schemaPath?: string } }): string[] {
  const paths = request.requestType === 'grpc' ? [request.grpcProtoFilePath]
    : request.requestType === 'kafka' ? [request.kafka?.schemaPath, request.kafka?.keySchemaPath, ...(request.kafka?.topics ?? []).flatMap(topic => [topic.schemaPath, topic.keySchemaPath])]
      : request.requestType === 'nats' ? [request.nats?.schemaPath] : [];
  return paths.filter((path): path is string => Boolean(path));
}

export function requestUsesSpec(request: Parameters<typeof requestSpecPaths>[0], specId: string): boolean {
  return requestSpecPaths(request).some(path => specReferenceId(path) === specId);
}

export function specWireSources(apiSpecs: WorkspaceApiSpecs | undefined, paths: string[], resolve: (value: string) => string): Record<string, SpecWireSource> | undefined {
  const found: Record<string, SpecWireSource> = {};
  for (const path of paths) {
    const id = specReferenceId(resolve(path));
    const spec = id ? apiSpecs?.specs.find(item => item.id === id) : undefined;
    const source = apiSpecSourceOf(apiSpecs, spec);
    if (!spec || !source) continue;
    found[id] = {
      name: spec.name,
      ...(spec.kind ? { kind: spec.kind } : {}),
      ...(source.git ? { git: source.git, follow: apiSpecFollow(source), branch: source.branch ?? '', path: spec.path ?? '', version: spec.version ?? '' } : {}),
      ...(source.url ? { url: resolve(source.url) } : {}),
      ...(source.file ? { file: resolve(source.file) } : {}),
      ...(source.protoPaths?.length ? { protoPaths: source.protoPaths } : {}),
      ...(source.headers?.length ? { headers: source.headers.filter(row => row.enabled !== false && row.key.trim()).map(row => ({ key: resolve(row.key), value: resolve(row.value), enabled: true, isFile: false, fileName: '', contentType: '' })) } : {}),
      ...(source.skipTlsVerification ? { skipTlsVerification: true } : {}),
    } as SpecWireSource;
  }
  return Object.keys(found).length ? found : undefined;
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
  const kind = input.kind === 'proto' || input.kind === 'asyncapi' ? input.kind : undefined;
  return {
    id,
    name: text(input.name) || (path ? apiSpecNameFromPath(path) : owner.name),
    ...(kind ? { kind } : {}),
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
  return tail.replace(/\.git$/i, '') || 'Specs';
}

export function apiSpecNameFromPath(path: string) {
  const parts = path.split('/').filter(Boolean);
  const file = (parts.pop() ?? path).replace(/\.(ya?ml|json|proto)$/i, '');
  if (/^(openapi|asyncapi|swagger|api|spec|index)$/i.test(file) && parts.length) return parts[parts.length - 1];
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

export function apiSpecFileEntries(apiSpecs: WorkspaceApiSpecs | undefined, files: { file: string; name: string; kind?: string }[]): { source: ApiSpecSource; specs: ApiSpec[] }[] {
  const taken = [...(apiSpecs?.sources ?? []).map(source => source.id), ...(apiSpecs?.specs ?? []).map(spec => spec.id)];
  return files.map(({ file, name, kind }) => {
    const sourceId = apiSpecId(name, taken);
    taken.push(sourceId);
    const specId = apiSpecId(name, taken);
    taken.push(specId);
    return { source: { id: sourceId, name, file }, specs: [{ id: specId, name, ...apiSpecKindField(kind), source: sourceId }] };
  });
}

export function apiSpecFollow(source: ApiSpecSource | undefined): ApiSpecFollow {
  return follow(source?.follow);
}

export function apiSpecLocation(source: ApiSpecSource, spec: ApiSpec, version = spec.version ?? ''): ApiSpecLocation {
  return { repo: source.git ?? '', follow: apiSpecFollow(source), branch: source.branch ?? '', path: spec.path ?? '', version, ...(source.protoPaths?.length ? { protoPaths: source.protoPaths } : {}) };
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

export function apiSpecNewerVersion(follow: ApiSpecFollow, pinned: string, head: string, kind: ApiSpecKind = 'openapi'): string {
  if (kind === 'proto' && follow === 'version') return pinned && head && head !== pinned ? head : '';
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

export type ApiSpecAttention = '' | 'warning' | 'error';

export function apiSpecAttention(status: { state: string; newer: string; silent: string }): ApiSpecAttention {
  if (status.state === 'error') return 'error';
  return status.newer || status.silent ? 'warning' : '';
}

export function apiSpecGroupAttention(kinds: ApiSpecAttention[]): ApiSpecAttention {
  return kinds.includes('error') ? 'error' : kinds.includes('warning') ? 'warning' : '';
}
