import type { KVRow, SecretRef, BodyType, AuthType, JwtAddTo, JwtAlgorithm, OAuth1AddTo, OAuth1SignatureMethod, RawBodyType, RequestType, SavedRequest } from './types/models';
import { JWT_ALGORITHMS, mkRow, reserveRowIds } from './constants';
import { clipboardSet } from './backend';
import { isLinkedSecretMarker, normalizeSecretRef } from './linkedSecrets';
import { formatJsonText } from './jsonEditing';

export function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(value, max));
}

export function finiteNumber(value: unknown, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function asText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value == null) return '';
  try { return JSON.stringify(value); } catch { return String(value); }
}

export function newRequestId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const suffix = Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2, '0')).join('');
  return `req-${Date.now()}-${suffix}`;
}

export function newEntityId(prefix: string) {
  return `${prefix}-${newRequestId()}`;
}

export function activeCount(rows: KVRow[]) {
  return rows.filter(r => r.enabled && r.key).length;
}

export function rowHasContent(row: KVRow) {
  return Boolean(row.key || row.value || row.description || row.isFile);
}

function valueKind(value: unknown): string {
  return Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
}

export function sanitizeLike<T extends object>(value: unknown, template: T): Partial<T> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const clean: Record<string, unknown> = { ...(value as Record<string, unknown>) };
  for (const [key, expected] of Object.entries(template)) {
    if (!(key in clean) || expected === undefined || expected === null) continue;
    const actual = clean[key];
    if (valueKind(actual) === valueKind(expected)) continue;
    if (typeof expected === 'string' && (typeof actual === 'number' || typeof actual === 'boolean')) clean[key] = String(actual);
    else if (typeof expected === 'number' && typeof actual === 'string' && actual.trim() !== '' && Number.isFinite(Number(actual))) clean[key] = Number(actual);
    else delete clean[key];
  }
  return clean as Partial<T>;
}

function rowText(value: unknown): string {
  if (typeof value === 'string') return value;
  return typeof value === 'number' || typeof value === 'boolean' ? String(value) : '';
}

export function sanitizeRows(rows: unknown): KVRow[] {
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === 'object' && !Array.isArray(row))
    .map(row => {
      const clean: Record<string, unknown> = {
        ...row,
        enabled: typeof row.enabled === 'boolean' ? row.enabled : true,
        key: rowText(row.key),
        value: rowText(row.value),
        description: rowText(row.description),
        fileName: rowText(row.fileName),
        contentType: rowText(row.contentType),
        isFile: row.isFile === true,
        secret: row.secret === true,
      };
      if (typeof row.id !== 'number' || !Number.isFinite(row.id)) delete clean.id;
      return clean as unknown as KVRow;
    });
}

export function cloneRowsForStore(rows: KVRow[]) {
  return sanitizeRows(rows)
    .filter(rowHasContent)
    .map(row => ({
      id: row.id,
      enabled: row.enabled,
      key: row.key,
      value: row.value,
      description: row.description,
      ...(row.isFile ? { isFile: true } : {}),
      ...(row.isFile && row.fileName ? { fileName: row.fileName } : {}),
      ...(row.contentType ? { contentType: row.contentType } : {}),
      ...(row.secret || normalizeSecretRef(row.secretRef) ? { secret: true } : {}),
      ...withSecretRef(row),
    }));
}

function withSecretRef(row: KVRow): { secretRef?: SecretRef } {
  const secretRef = normalizeSecretRef(row.secretRef);
  return secretRef ? { secretRef } : {};
}

export function restoreRows(rows: KVRow[] | undefined): KVRow[] {
  const source = sanitizeRows(rows).filter(rowHasContent);
  const secretIds = new Set(source.filter(row => row.secret && Number.isSafeInteger(row.id)).map(row => row.id));
  reserveRowIds(secretIds);
  const restored = source.map(row => ({
    id: row.secret && secretIds.delete(row.id) ? row.id : mkRow().id,
    enabled: row.enabled ?? true,
    key: row.key ?? '',
    value: normalizeSecretRef(row.secretRef) && isLinkedSecretMarker(row.value) ? '' : row.value ?? '',
    description: row.description ?? '',
    isFile: row.isFile ?? false,
    fileName: row.fileName ?? '',
    contentType: row.contentType ?? '',
    secret: (row.secret ?? false) || Boolean(normalizeSecretRef(row.secretRef)),
    ...withSecretRef(row),
  }));
  return [...restored, mkRow()];
}

export function guardTrailing(rows: KVRow[], idx: number) {
  if (idx === rows.length - 1 && (rows[idx].key || rows[idx].value)) rows.push(mkRow());
}

export function removeRow(rows: KVRow[], idx: number) {
  if (rows.length === 1) rows[0] = mkRow();
  else rows.splice(idx, 1);
}

export function scriptLineCount(src: string) {
  return src.trim() ? src.trim().split('\n').length : 0;
}

export function byteLength(text: string) {
  return new TextEncoder().encode(text).length;
}

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function prettyJson(raw: string) {
  return formatJsonText(raw) ?? raw;
}

function printableJsonChar(code: number) {
  return code >= 0x20 && code !== 0x22 && code !== 0x5c && (code < 0x7f || code > 0x9f) && code !== 0x2028 && code !== 0x2029;
}

export function unescapeJsonUnicode(raw: string) {
  if (!raw.includes('\\u')) return raw;
  return raw.replace(/\\(?:\\|u([dD][89abAB][0-9a-fA-F]{2})\\u([dD][c-fC-F][0-9a-fA-F]{2})|u([0-9a-fA-F]{4}))/g, (match, high?: string, low?: string, single?: string) => {
    if (high && low) return String.fromCharCode(parseInt(high, 16), parseInt(low, 16));
    if (!single) return match;
    const code = parseInt(single, 16);
    if (code >= 0xd800 && code <= 0xdfff) return match;
    return printableJsonChar(code) ? String.fromCharCode(code) : match;
  });
}

const MARKUP_VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta',
  'param', 'source', 'track', 'wbr',
]);

export function prettyMarkup(raw: string) {
  const source = raw.trim();
  if (!source) return raw;

  const tokens = source
    .replace(/>\s+</g, '><')
    .replace(/(<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>)/g, '\n$1\n')
    .replace(/(>)(<)(\/?)/g, '$1\n$2$3')
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean);

  let depth = 0;
  const formatted = tokens.map(line => {
    const lower = line.toLowerCase();
    const closingTag = /^<\//.test(line);
    const specialTag = /^<(!|\?)/.test(line);
    const tagName = line.match(/^<\/?\s*([a-zA-Z0-9:-]+)/)?.[1]?.toLowerCase() ?? '';
    const selfClosing = /\/>$/.test(line) || MARKUP_VOID_TAGS.has(tagName);
    const inlineClose = /^<([a-zA-Z0-9:-]+)(?:\s[^>]*)?>[\s\S]*<\/\1>$/.test(line);
    const preserveLine = lower.startsWith('<script') || lower.startsWith('<style') || line.startsWith('<!--') || line.startsWith('<![CDATA[');

    if (closingTag) depth = Math.max(depth - 1, 0);
    const out = `${'  '.repeat(depth)}${line}`;
    if (!closingTag && !specialTag && !selfClosing && !inlineClose && !preserveLine) depth += 1;
    return out;
  }).join('\n');

  return formatted || raw;
}

export function escapeHtml(raw: string) {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function methodColor(m: string) {
  const map: Record<string, string> = {
    GET: 'method-get', POST: 'method-post', PUT: 'method-put',
    PATCH: 'method-patch', DELETE: 'method-delete',
    HEAD: 'method-head', OPTIONS: 'method-options', QUERY: 'method-query',
    SSE: 'method-sse', GRAPHQL: 'method-graphql', GQL: 'method-graphql',
    WS: 'method-ws', WEBSOCKET: 'method-ws', SIO: 'method-sio', 'SOCKET.IO': 'method-sio', GRPC: 'method-grpc', MCP: 'method-mcp', AI: 'method-ai', KAFKA: 'method-kafka', MQTT: 'method-mqtt', NATS: 'method-nats', RABBITMQ: 'method-amqp', AMQP: 'method-amqp',
  };
  return map[m.toUpperCase()] ?? '';
}

export type RequestKind = 'kafka' | 'mqtt' | 'nats' | 'amqp' | 'http' | 'graphql' | 'sse' | 'ws' | 'socketio' | 'grpc' | 'mcp' | 'ai';
export type RequestKindInput = {
  requestType?: RequestType;
  method?: string;
  url?: string;
};

export function requestKindFor(input: RequestKindInput): RequestKind {
  if (input.requestType === 'kafka') return 'kafka';
  if (input.requestType === 'mqtt') return 'mqtt';
  if (input.requestType === 'nats') return 'nats';
  if (input.requestType === 'amqp') return 'amqp';
  if (input.requestType === 'socketio') return 'socketio';
  if (input.requestType === 'mcp') return 'mcp';
  if (input.requestType === 'ai') return 'ai';
  if (input.requestType === 'grpc') return 'grpc';
  if (input.requestType === 'graphql') return 'graphql';
  if (input.requestType === 'ws' || /^wss?:\/\//i.test(input.url ?? '')) return 'ws';
  if ((input.method ?? '').toUpperCase() === 'SSE') return 'sse';
  return 'http';
}

export function requestBadgeLabel(input: RequestKindInput): string {
  const kind = requestKindFor(input);
  if (kind === 'kafka') return 'Kafka';
  if (kind === 'mqtt') return 'MQTT';
  if (kind === 'nats') return 'NATS';
  if (kind === 'amqp') return 'RabbitMQ';
  if (kind === 'socketio') return 'Socket.IO';
  if (kind === 'mcp') return 'MCP';
  if (kind === 'ai') return 'AI';
  if (kind === 'grpc') return 'gRPC';
  if (kind === 'ws') return 'WebSocket';
  if (kind === 'graphql') return 'GraphQL';
  if (kind === 'sse') return 'SSE';
  return (input.method ?? '').toUpperCase();
}

export function requestSupportsCurl(input: RequestKindInput): boolean {
  const kind = requestKindFor(input);
  return kind === 'http' || kind === 'sse';
}

export function statusClass(code: number) {
  if (code >= 500) return 'status-5xx';
  if (code >= 400) return 'status-4xx';
  if (code >= 300) return 'status-3xx';
  return 'status-2xx';
}

export function normalizeColor(input: unknown, fallback: string) {
  const value = typeof input === 'string' ? input.trim() : '';
  const hex = value.match(/^#?([0-9a-f]{6})$/i);
  if (hex) return `#${hex[1].toLowerCase()}`;
  const rgb = value.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i);
  if (rgb) {
    const parts = rgb.slice(1, 4).map(part => clamp(Number(part), 0, 255).toString(16).padStart(2, '0'));
    return `#${parts.join('')}`;
  }
  return fallback;
}

export function hexRgb(hex: string, fallback: string) {
  const normalized = normalizeColor(hex, fallback).slice(1);
  return {
    r: parseInt(normalized.slice(0, 2), 16),
    g: parseInt(normalized.slice(2, 4), 16),
    b: parseInt(normalized.slice(4, 6), 16),
  };
}

export function normalizeBodyTypeForUi(value: unknown): BodyType {
  const normalized = typeof value === 'string' ? value : 'none';
  if (normalized === 'javascript') return 'text';
  if (['none', 'json', 'text', 'xml', 'html', 'form', 'urlencoded', 'binary', 'graphql'].includes(normalized)) {
    return normalized as BodyType;
  }
  return 'none';
}

export function normalizeRawBodyTypeForUi(value: unknown): RawBodyType {
  const normalized = typeof value === 'string' ? value : 'json';
  if (normalized === 'javascript') return 'text';
  if (['text', 'json', 'html', 'xml'].includes(normalized)) return normalized as RawBodyType;
  return 'json';
}

export function requestTitleFrom(methodValue: string, urlValue: string) {
  const cleanUrl = urlValue.trim();
  if (!cleanUrl) return 'New Request';
  if (['grpc', 'kafka', 'nats', 'rabbitmq'].includes(methodValue.toLowerCase()) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(cleanUrl)) {
    return `${methodValue} ${cleanUrl.split('/')[0].slice(0, 42)}`;
  }
  try {
    const parsed = new URL(cleanUrl);
    const pathName = parsed.pathname.split('/').filter(Boolean).pop();
    return pathName ? `${methodValue} ${pathName}` : `${methodValue} ${parsed.host}`;
  } catch {
    return `${methodValue} ${cleanUrl.replace(/^(https?|wss?):\/\//, '').slice(0, 42)}`;
  }
}

export function requestTransportLabel(req: { requestType?: string; method: string; url?: string }) {
  if (req.requestType === 'kafka') return 'Kafka';
  if (req.requestType === 'mqtt') return 'MQTT';
  if (req.requestType === 'nats') return 'NATS';
  if (req.requestType === 'amqp') return 'RabbitMQ';
  if (req.requestType === 'socketio') return 'Socket.IO';
  if (req.requestType === 'mcp') return 'MCP';
  if (req.requestType === 'ai') return 'AI';
  if (req.requestType === 'grpc') return 'gRPC';
  if (req.requestType === 'graphql') return 'GraphQL';
  return req.requestType === 'ws' || /^wss?:\/\//i.test(req.url ?? '') ? 'WS' : req.method;
}

export function requestKindFromTransportLabel(label: string): RequestKind {
  const kinds: Record<string, RequestKind> = { Kafka: 'kafka', MQTT: 'mqtt', NATS: 'nats', RabbitMQ: 'amqp', 'Socket.IO': 'socketio', SIO: 'socketio', MCP: 'mcp', AI: 'ai', gRPC: 'grpc', GraphQL: 'graphql', GQL: 'graphql', WS: 'ws', WebSocket: 'ws', SSE: 'sse' };
  return kinds[label] ?? 'http';
}

export function requestKindShortLabel(label: string) {
  const short: Record<string, string> = { GraphQL: 'GQL', WebSocket: 'WS', 'Socket.IO': 'SIO' };
  return short[label] ?? label;
}

export function requestTabLabel(req: { name: string; method: string; url: string; requestType?: string }) {
  return req.name || requestTitleFrom(requestTransportLabel(req), req.url);
}

export function numberDuplicateTabLabels(previous: ReadonlyMap<string, number>, tabs: ReadonlyArray<{ id: string; label: string }>, label = 'New Request') {
  const ids = tabs.filter(tab => tab.label === label).map(tab => tab.id);
  const next = new Map<string, number>();
  const taken = new Set<number>();
  for (const id of ids) {
    const kept = previous.get(id);
    if (kept && !taken.has(kept)) {
      next.set(id, kept);
      taken.add(kept);
    }
  }
  let candidate = 1;
  for (const id of ids) {
    if (next.has(id)) continue;
    while (taken.has(candidate)) candidate += 1;
    next.set(id, candidate);
    taken.add(candidate);
  }
  return next;
}

export function numberedTabLabel(label: string, number: number | undefined) {
  return number && number > 1 ? `${label} ${number}` : label;
}

export function emptyAuthState() {
  return {
    type: 'none' as AuthType,
    bearerToken: '', basicUser: '', basicPass: '',
    apiKeyName: 'X-API-Key', apiKeyValue: '', apiKeyIn: 'header' as 'header' | 'query',
    oauth2TokenURL: '', oauth2ClientID: '', oauth2Secret: '', oauth2Scope: '', oauth2Token: '',
    oauth2ProfileId: '',
    oauth2GrantType: 'client_credentials' as const, oauth2AuthURL: '', oauth2DeviceAuthURL: '',
    oauth2RefreshToken: '', oauth2TokenExpiry: 0, oauth2UsePKCE: true, oauth2Audience: '',
    oauth2Username: '', oauth2Password: '', oauth2ClientAuth: 'basic' as const,
    oauth2AssertionAlgorithm: '', oauth2AssertionPrivateKey: '', oauth2AssertionKeyID: '', oauth2AssertionAudience: '',
    awsAccessKey: '', awsSecretKey: '', awsSessionToken: '', awsRegion: 'us-east-1', awsService: 'execute-api',
    ...oauth1AuthFields(oauth1FieldsFromAuth({})),
    ...jwtAuthFields(jwtFieldsFromAuth({})),
    natsSeed: '', natsCredentials: '',
  };
}

export type OAuth1Fields = {
  consumerKey: string; consumerSecret: string; token: string; tokenSecret: string;
  signatureMethod: OAuth1SignatureMethod; privateKey: string;
  realm: string; callback: string; verifier: string;
  timestamp: string; nonce: string; version: string;
  addTo: OAuth1AddTo; includeBodyHash: boolean; addEmptyParams: boolean;
};

export function oauth1FieldsFromAuth(auth: Partial<SavedRequest['auth']>): OAuth1Fields {
  return {
    consumerKey: auth.oauth1ConsumerKey ?? '', consumerSecret: auth.oauth1ConsumerSecret ?? '',
    token: auth.oauth1Token ?? '', tokenSecret: auth.oauth1TokenSecret ?? '',
    signatureMethod: auth.oauth1SignatureMethod ?? 'HMAC-SHA1', privateKey: auth.oauth1PrivateKey ?? '',
    realm: auth.oauth1Realm ?? '', callback: auth.oauth1Callback ?? '', verifier: auth.oauth1Verifier ?? '',
    timestamp: auth.oauth1Timestamp ?? '', nonce: auth.oauth1Nonce ?? '', version: auth.oauth1Version ?? '1.0',
    addTo: auth.oauth1AddTo ?? 'header', includeBodyHash: auth.oauth1IncludeBodyHash ?? false, addEmptyParams: auth.oauth1AddEmptyParams ?? false,
  };
}

export function oauth1AuthFields(fields: OAuth1Fields): Partial<SavedRequest['auth']> {
  return {
    oauth1ConsumerKey: fields.consumerKey, oauth1ConsumerSecret: fields.consumerSecret,
    oauth1Token: fields.token, oauth1TokenSecret: fields.tokenSecret,
    oauth1SignatureMethod: fields.signatureMethod, oauth1PrivateKey: fields.privateKey,
    oauth1Realm: fields.realm, oauth1Callback: fields.callback, oauth1Verifier: fields.verifier,
    oauth1Timestamp: fields.timestamp, oauth1Nonce: fields.nonce, oauth1Version: fields.version,
    oauth1AddTo: fields.addTo, oauth1IncludeBodyHash: fields.includeBodyHash, oauth1AddEmptyParams: fields.addEmptyParams,
  };
}

export function oauth1ConfigFields(auth: SavedRequest['auth'], resolve: (value: string) => string) {
  const fields = oauth1FieldsFromAuth(auth);
  return {
    oauth1ConsumerKey: resolve(fields.consumerKey), oauth1ConsumerSecret: resolve(fields.consumerSecret),
    oauth1Token: resolve(fields.token), oauth1TokenSecret: resolve(fields.tokenSecret),
    oauth1SignatureMethod: fields.signatureMethod, oauth1PrivateKey: resolve(fields.privateKey),
    oauth1Realm: resolve(fields.realm), oauth1Callback: resolve(fields.callback), oauth1Verifier: resolve(fields.verifier),
    oauth1Timestamp: resolve(fields.timestamp), oauth1Nonce: resolve(fields.nonce), oauth1Version: resolve(fields.version),
    oauth1AddTo: fields.addTo, oauth1IncludeBodyHash: fields.includeBodyHash, oauth1AddEmptyParams: fields.addEmptyParams,
  };
}

export type JwtFields = {
  algorithm: JwtAlgorithm; secret: string; secretBase64: boolean; privateKey: string;
  payload: string; headers: string; expiresIn: string;
  addTo: JwtAddTo; headerPrefix: string; queryParam: string;
};

export function jwtAlgorithmUsesSecret(algorithm: string | undefined) {
  return !algorithm || algorithm.toUpperCase().startsWith('HS');
}

export function jwtFieldsFromAuth(auth: Partial<SavedRequest['auth']>): JwtFields {
  const algorithm = (auth.jwtAlgorithm ?? '').toUpperCase() as JwtAlgorithm;
  return {
    algorithm: JWT_ALGORITHMS.includes(algorithm) ? algorithm : 'HS256',
    secret: auth.jwtSecret ?? '', secretBase64: auth.jwtSecretBase64 ?? false, privateKey: auth.jwtPrivateKey ?? '',
    payload: auth.jwtPayload ?? '', headers: auth.jwtHeaders ?? '', expiresIn: auth.jwtExpiresIn ?? '',
    addTo: auth.jwtAddTo === 'query' ? 'query' : 'header',
    headerPrefix: auth.jwtHeaderPrefix || 'Bearer', queryParam: auth.jwtQueryParam || 'token',
  };
}

export function jwtAuthFields(fields: JwtFields): Partial<SavedRequest['auth']> {
  return {
    jwtAlgorithm: fields.algorithm, jwtSecret: fields.secret, jwtSecretBase64: fields.secretBase64, jwtPrivateKey: fields.privateKey,
    jwtPayload: fields.payload, jwtHeaders: fields.headers, jwtExpiresIn: fields.expiresIn,
    jwtAddTo: fields.addTo, jwtHeaderPrefix: fields.headerPrefix, jwtQueryParam: fields.queryParam,
  };
}

export function jwtConfigFields(auth: SavedRequest['auth'], resolve: (value: string) => string) {
  const fields = jwtFieldsFromAuth(auth);
  return {
    jwtAlgorithm: fields.algorithm, jwtSecret: resolve(fields.secret), jwtSecretBase64: fields.secretBase64, jwtPrivateKey: resolve(fields.privateKey),
    jwtPayload: resolve(fields.payload), jwtHeaders: resolve(fields.headers), jwtExpiresIn: resolve(fields.expiresIn),
    jwtAddTo: fields.addTo, jwtHeaderPrefix: resolve(fields.headerPrefix), jwtQueryParam: resolve(fields.queryParam),
  };
}

export function inheritAuthState() {
  return { ...emptyAuthState(), type: 'inherit' as AuthType };
}

export function authStateHasData(auth: SavedRequest['auth'], type: AuthType = auth.type) {
  const has = (...values: string[]) => values.some(value => Boolean(value.trim()));
  if (type === 'bearer') return has(auth.bearerToken);
  if (type === 'basic' || type === 'digest' || type === 'ntlm') return has(auth.basicUser, auth.basicPass);
  if (type === 'apikey') return has(auth.apiKeyValue) || auth.apiKeyName.trim() !== 'X-API-Key' || auth.apiKeyIn !== 'header';
  if (type === 'oauth2') {
    return has(
      auth.oauth2ProfileId ?? '',
      auth.oauth2TokenURL, auth.oauth2AuthURL ?? '', auth.oauth2DeviceAuthURL ?? '',
      auth.oauth2ClientID, auth.oauth2Secret, auth.oauth2Scope, auth.oauth2Token,
      auth.oauth2RefreshToken ?? '', auth.oauth2Audience ?? '',
      auth.oauth2Username ?? '', auth.oauth2Password ?? '', auth.oauth2AssertionPrivateKey ?? '',
    );
  }
  if (type === 'oauth1') {
    const fields = oauth1FieldsFromAuth(auth);
    return has(fields.consumerKey, fields.consumerSecret, fields.token, fields.tokenSecret, fields.privateKey, fields.realm, fields.callback, fields.verifier);
  }
  if (type === 'jwt') {
    const fields = jwtFieldsFromAuth(auth);
    return has(fields.secret, fields.privateKey, fields.payload, fields.headers, fields.expiresIn)
      || fields.algorithm !== 'HS256' || fields.addTo !== 'header' || fields.headerPrefix !== 'Bearer' || fields.queryParam !== 'token' || fields.secretBase64;
  }
  if (type === 'clientcert') return true;
  if (type === 'nkey') return has(auth.natsSeed ?? '');
  if (type === 'natscreds') return has(auth.natsCredentials ?? '');
  if (type === 'aws') {
    return has(auth.awsAccessKey, auth.awsSecretKey, auth.awsSessionToken ?? '') || auth.awsRegion.trim() !== 'us-east-1' || auth.awsService.trim() !== 'execute-api';
  }
  return false;
}

export function authForPersistence(auth: SavedRequest['auth'], stored?: SavedRequest['auth']) {
  if (auth.type === 'inherit' || auth.type === 'none') return { ...auth };
  if (auth.type === stored?.type || authStateHasData(auth, auth.type)) return { ...auth };
  return stored ? { ...stored } : { ...emptyAuthState() };
}

export function localDateKey(timestamp: number) {
  const d = new Date(timestamp);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function historyDayLabel(key: string) {
  const today = localDateKey(Date.now());
  const yesterday = localDateKey(Date.now() - 24 * 60 * 60 * 1000);
  if (key === today) return 'Today';
  if (key === yesterday) return 'Yesterday';
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, (month || 1) - 1, day || 1).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
}

export function safeFileName(name: string) {
  return name.trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ') || 'collection';
}

export function downloadTextFile(name: string, content: string) {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(href);
}

export async function clipboardCopy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    await clipboardSet(text);
  }
}

export function fileManagerLabel(platform = typeof document === 'undefined' ? '' : document.documentElement.dataset.platform ?? '') {
  if (platform === 'darwin') return 'Show in Finder';
  if (platform === 'windows') return 'Show in Explorer';
  if (platform === 'linux') return 'Show in file manager';
  return '';
}

export function base64Encode(text: string): string {
  let binary = '';
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}
