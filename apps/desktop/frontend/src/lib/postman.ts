import { kafkaConfig } from './kafka';
import { amqpConfig } from './amqp';
import { natsConfig } from './nats';
import { mqttConfig } from './mqtt';
import type { KVRow, SavedRequest, CollectionDefaults, Environment, FolderDefaults, AuthType, BodyType, JwtAlgorithm, OAuth1SignatureMethod, OAuth2ClientAuth, OAuth2GrantType, RawBodyType, Method, RequestExample, RequestSettings, RequestTab, RequestType, SavedRealtimeMessage, SIOArg } from './types/models';
import { DEFAULT_REQUEST_SETTINGS, JWT_ALGORITHMS } from './constants';
import { assertionsToPostmanScript, assertionsWithoutUiIds, normalizeAssertions, requestTypeSupportsAssertions, type AssertionRow } from './assertions';
import { isRecord, asArray, asText, newRequestId } from './utils';
import { mkRow } from './constants';
import { emptyAuthState, inheritAuthState } from './utils';
import { safeExportRow, safeExportSettings, safeExportUrl, safeExportValue, sanitizeExportExample } from './secretExport';
import { parseLosslessJson, stringifyLosslessJson } from './losslessJson';
import { parseGraphQLPayload, parseGraphQLVariables, serializeGraphQLPayload } from './graphql';
import { filterSocketIOTransportParams, graphQLBodyContentFromJsonText, isWebSocketUrl, socketIOImportDetails } from './importDetection';
import { filesystemNameFromName, normalizeMcpTransport } from './normalizers';
import { emptyCollectionDefaults, emptyFolderDefaults, folderDefaultsHaveContent } from './collectionDefaults';
import { mediaTypeOf, normalizeRequestExample } from './examples';
import { DEFAULT_GRPC_MESSAGE } from './requestBodyDefaults';
import { applyPathParams, pathParamsFromUrl } from './pathParams';
import { additionalQueryRows, appendQueryString, matchQueryRows, parseQuery, splitUrl, urlWithParams } from './queryParams';
import type { PostmanDiagnostics } from './postmanDiagnostics';

const KURLO_EXTENSION_KEY = 'x-kurlo';
const KURLO_REQUEST_TYPES = new Set<RequestType>(['http', 'graphql', 'ws', 'socketio', 'grpc', 'mcp', 'kafka', 'mqtt', 'nats', 'amqp']);
const KURLO_REQUEST_TABS = new Set<RequestTab>(['docs', 'params', 'query', 'auth', 'headers', 'metadata', 'body', 'schema', 'service', 'events', 'scripts', 'settings']);

function postmanDescription(value: unknown) {
  if (typeof value === 'string') return value;
  if (isRecord(value)) return asText(value.content || value.description);
  return '';
}

function importedRow(key: string, value: string, enabled = true, description = '', isFile = false, contentType = ''): KVRow {
  const fileName = isFile ? value.split('/').pop() ?? value : '';
  return { ...mkRow(), key, value, enabled, description, isFile, fileName, contentType };
}

function postmanKvRows(list: unknown): KVRow[] {
  return asArray(list)
    .map(item => {
      if (!isRecord(item)) return null;
      const key = asText(item.key || item.name);
      if (!key) return null;
      return importedRow(key, asText(item.value), item.disabled !== true, postmanDescription(item.description));
    })
    .filter((row): row is KVRow => Boolean(row));
}

export type PostmanScripts = { preRequestScriptJs: string; testScriptJs: string };

const NO_SCRIPTS: PostmanScripts = { preRequestScriptJs: '', testScriptJs: '' };

function postmanScriptSource(event: Record<string, unknown>): string {
  const script = isRecord(event.script) ? event.script : {};
  const exec = script.exec ?? event.exec;
  if (Array.isArray(exec)) return exec.map(asText).join('\n');
  return asText(exec);
}

function joinScripts(first: string, second: string): string {
  if (!first.trim()) return second;
  if (!second.trim()) return first;
  return `${first.replace(/\s+$/, '')}\n\n${second}`;
}

function withoutGeneratedAssertions(scripts: PostmanScripts, assertions: AssertionRow[]): PostmanScripts {
  const generated = assertionsToPostmanScript(assertions);
  if (!generated) return scripts;
  const test = scripts.testScriptJs.replace(/\s+$/, '');
  if (!test.endsWith(generated)) return scripts;
  return { ...scripts, testScriptJs: test.slice(0, test.length - generated.length).replace(/\s+$/, '') };
}

function requestVarsToPostmanScript(rows: KVRow[] | undefined, includeSecrets = false): string {
  return (rows ?? [])
    .filter(row => row.enabled && row.key.trim())
    .map(row => `pm.variables.set(${JSON.stringify(row.key.trim())}, pm.variables.replaceIn(${JSON.stringify(postmanKv(row, includeSecrets).value)}));`)
    .join('\n');
}

function withoutGeneratedRequestVars(scripts: PostmanScripts, vars: KVRow[]): PostmanScripts {
  const generated = requestVarsToPostmanScript(vars, true);
  if (!generated) return scripts;
  const pre = scripts.preRequestScriptJs.replace(/^\s+/, '');
  if (!pre.startsWith(generated)) return scripts;
  return { ...scripts, preRequestScriptJs: pre.slice(generated.length).replace(/^\s+/, '') };
}

function mergeScripts(outer: PostmanScripts, inner: PostmanScripts): PostmanScripts {
  return {
    preRequestScriptJs: joinScripts(outer.preRequestScriptJs, inner.preRequestScriptJs),
    testScriptJs: joinScripts(outer.testScriptJs, inner.testScriptJs),
  };
}

export function postmanScriptsFromEvents(...sources: unknown[]): PostmanScripts {
  const result = { preRequestScriptJs: '', testScriptJs: '' };
  for (const source of sources) {
    for (const event of asArray(source)) {
      if (!isRecord(event) || event.disabled === true) continue;
      const code = postmanScriptSource(event);
      if (!code.trim()) continue;
      const listen = asText(event.listen).toLowerCase();
      if (listen === 'prerequest') result.preRequestScriptJs = joinScripts(result.preRequestScriptJs, code);
      else if (listen === 'test') result.testScriptJs = joinScripts(result.testScriptJs, code);
    }
  }
  return result;
}

function kurloExtensionFromPostman(item: Record<string, unknown>, req: Record<string, unknown>): Record<string, unknown> {
  const fromItem = item[KURLO_EXTENSION_KEY] ?? item.kurlo;
  const fromRequest = req[KURLO_EXTENSION_KEY] ?? req.kurlo;
  return isRecord(fromItem) ? fromItem : isRecord(fromRequest) ? fromRequest : {};
}

function kurloRequestType(value: unknown): RequestType | '' {
  const type = asText(value).toLowerCase();
  return KURLO_REQUEST_TYPES.has(type as RequestType) ? type as RequestType : '';
}

function kurloRequestTab(value: unknown): RequestTab | '' {
  const tab = asText(value).toLowerCase();
  return KURLO_REQUEST_TABS.has(tab as RequestTab) ? tab as RequestTab : '';
}

function kurloSettings(value: unknown): Partial<RequestSettings> {
  return isRecord(value) ? value as Partial<RequestSettings> : {};
}

function kurloRows(value: unknown): KVRow[] {
  return postmanKvRows(value);
}

function kurloSIOArgs(value: unknown): SIOArg[] {
  return asArray(value).map(item => {
    if (!isRecord(item)) return null;
    return {
      id: asText(item.id) || newRequestId(),
      content: asText(item.content),
      bodyType: (['text', 'json', 'html', 'xml', 'binary'].includes(asText(item.bodyType)) ? asText(item.bodyType) : 'text') as SIOArg['bodyType'],
      encoding: asText(item.encoding) === 'hex' ? 'hex' : 'base64',
    };
  }).filter((item): item is SIOArg => Boolean(item));
}

function postmanBehaviorSettings(value: unknown): Partial<RequestSettings> {
  if (!isRecord(value)) return {};
  const settings: Partial<RequestSettings> = {};
  if (typeof value.followRedirects === 'boolean') settings.followRedirects = value.followRedirects;
  if (typeof value.strictSSL === 'boolean') settings.enableSSLVerification = value.strictSSL;
  if (typeof value.followOriginalHttpMethod === 'boolean') settings.followOriginalMethod = value.followOriginalHttpMethod;
  if (typeof value.followAuthorizationHeader === 'boolean') settings.followAuthorizationHeader = value.followAuthorizationHeader;
  if (typeof value.removeRefererHeaderOnRedirect === 'boolean') settings.removeRefererHeader = value.removeRefererHeaderOnRedirect;
  if (typeof value.maxRedirects === 'number' && Number.isFinite(value.maxRedirects)) settings.maxRedirects = value.maxRedirects;
  return settings;
}

function postmanAuthEntry(auth: Record<string, unknown>, bucket: string, key: string): { value: unknown } | undefined {
  const params = auth[bucket];
  if (isRecord(params)) return key in params ? { value: params[key] } : undefined;
  const entry = asArray(params).find(item => isRecord(item) && item.key === key);
  return isRecord(entry) ? { value: entry.value } : undefined;
}

function postmanAuthParam(auth: Record<string, unknown>, bucket: string, key: string) {
  const entry = postmanAuthEntry(auth, bucket, key);
  return entry ? asText(entry.value) : '';
}

function postmanAuthBool(auth: Record<string, unknown>, bucket: string, key: string) {
  const entry = postmanAuthEntry(auth, bucket, key);
  if (!entry) return undefined;
  return entry.value === true || asText(entry.value).toLowerCase() === 'true';
}

function postmanJsonText(value: unknown) {
  const text = value && typeof value === 'object' ? JSON.stringify(value, null, 2) : asText(value);
  return text.trim() === '{}' ? '' : text;
}

const OAUTH1_SIGNATURE_METHODS = new Set<string>(['HMAC-SHA1', 'HMAC-SHA256', 'HMAC-SHA512', 'RSA-SHA1', 'RSA-SHA256', 'RSA-SHA512', 'PLAINTEXT']);

function postmanGrantType(value: string): { grant: OAuth2GrantType; pkce: boolean } | null {
  switch (value.toLowerCase()) {
    case 'authorization_code': return { grant: 'authorization_code', pkce: false };
    case 'authorization_code_with_pkce': return { grant: 'authorization_code', pkce: true };
    case 'client_credentials': return { grant: 'client_credentials', pkce: false };
    case 'password_credentials':
    case 'password': return { grant: 'password', pkce: false };
    case 'device_code': return { grant: 'device_code', pkce: false };
    default: return null;
  }
}

function postmanAuthConfig(authValue: unknown, inheritedAuth?: unknown): SavedRequest['auth'] {
  const auth = isRecord(authValue) ? authValue : isRecord(inheritedAuth) ? inheritedAuth : null;
  const config: SavedRequest['auth'] = emptyAuthState();
  if (!auth) return config;
  const type = asText(auth.type).toLowerCase();
  if (!type || type === 'noauth') return config;
  if (type === 'bearer') {
    config.type = 'bearer';
    config.bearerToken = postmanAuthParam(auth, 'bearer', 'token') || postmanAuthParam(auth, 'bearer', 'bearerToken');
  } else if (type === 'basic' || type === 'digest') {
    config.type = type as AuthType;
    config.basicUser = postmanAuthParam(auth, type, 'username');
    config.basicPass = postmanAuthParam(auth, type, 'password');
  } else if (type === 'apikey') {
    config.type = 'apikey';
    config.apiKeyName = postmanAuthParam(auth, 'apikey', 'key') || 'X-API-Key';
    config.apiKeyValue = postmanAuthParam(auth, 'apikey', 'value');
    config.apiKeyIn = postmanAuthParam(auth, 'apikey', 'in') === 'query' ? 'query' : 'header';
  } else if (type === 'oauth2') {
    config.type = 'oauth2';
    config.oauth2Token = postmanAuthParam(auth, 'oauth2', 'accessToken') || postmanAuthParam(auth, 'oauth2', 'token');
    config.bearerToken = config.oauth2Token;
    config.oauth2TokenURL = postmanAuthParam(auth, 'oauth2', 'accessTokenUrl') || postmanAuthParam(auth, 'oauth2', 'tokenUrl');
    config.oauth2AuthURL = postmanAuthParam(auth, 'oauth2', 'authUrl');
    config.oauth2ClientID = postmanAuthParam(auth, 'oauth2', 'clientId');
    config.oauth2Secret = postmanAuthParam(auth, 'oauth2', 'clientSecret');
    config.oauth2Scope = postmanAuthParam(auth, 'oauth2', 'scope');
    config.oauth2Audience = postmanAuthParam(auth, 'oauth2', 'audience');
    config.oauth2RefreshToken = postmanAuthParam(auth, 'oauth2', 'refreshToken');
    config.oauth2Username = postmanAuthParam(auth, 'oauth2', 'username');
    config.oauth2Password = postmanAuthParam(auth, 'oauth2', 'password');
    const clientAuth = postmanAuthParam(auth, 'oauth2', 'client_authentication').toLowerCase();
    if (clientAuth === 'body') config.oauth2ClientAuth = 'body' as OAuth2ClientAuth;
    const grant = postmanGrantType(postmanAuthParam(auth, 'oauth2', 'grant_type'));
    if (grant) {
      config.oauth2GrantType = grant.grant;
      config.oauth2UsePKCE = grant.pkce;
    }
  } else if (type === 'oauth1') {
    const param = (key: string) => postmanAuthParam(auth, 'oauth1', key);
    const method = param('signatureMethod').toUpperCase();
    config.type = 'oauth1';
    config.oauth1ConsumerKey = param('consumerKey');
    config.oauth1ConsumerSecret = param('consumerSecret');
    config.oauth1Token = param('token');
    config.oauth1TokenSecret = param('tokenSecret');
    config.oauth1SignatureMethod = (OAUTH1_SIGNATURE_METHODS.has(method) ? method : 'HMAC-SHA1') as OAuth1SignatureMethod;
    config.oauth1PrivateKey = param('privateKey');
    config.oauth1Realm = param('realm');
    config.oauth1Callback = param('callback');
    config.oauth1Verifier = param('verifier');
    config.oauth1Timestamp = param('timestamp');
    config.oauth1Nonce = param('nonce');
    config.oauth1Version = param('version') || '1.0';
    config.oauth1AddTo = postmanAuthBool(auth, 'oauth1', 'addParamsToHeader') === false ? 'query' : 'header';
    config.oauth1IncludeBodyHash = postmanAuthBool(auth, 'oauth1', 'includeBodyHash') ?? false;
    config.oauth1AddEmptyParams = postmanAuthBool(auth, 'oauth1', 'addEmptyParamsToSign') ?? false;
  } else if (type === 'jwt') {
    const param = (key: string) => postmanAuthParam(auth, 'jwt', key);
    const algorithm = param('algorithm').toUpperCase() as JwtAlgorithm;
    config.type = 'jwt';
    config.jwtAlgorithm = JWT_ALGORITHMS.includes(algorithm) ? algorithm : 'HS256';
    config.jwtSecret = param('secret');
    config.jwtSecretBase64 = postmanAuthBool(auth, 'jwt', 'isSecretBase64Encoded') ?? false;
    config.jwtPrivateKey = param('privateKey');
    config.jwtPayload = postmanJsonText(postmanAuthEntry(auth, 'jwt', 'payload')?.value);
    config.jwtHeaders = postmanJsonText(postmanAuthEntry(auth, 'jwt', 'header')?.value);
    config.jwtAddTo = param('addTokenTo') === 'queryParam' ? 'query' : 'header';
    config.jwtHeaderPrefix = param('headerPrefix') || 'Bearer';
    config.jwtQueryParam = param('queryParamKey') || 'token';
  } else if (type === 'awsv4') {
    config.type = 'aws';
    config.awsAccessKey = postmanAuthParam(auth, 'awsv4', 'accessKey');
    config.awsSecretKey = postmanAuthParam(auth, 'awsv4', 'secretKey');
    config.awsSessionToken = postmanAuthParam(auth, 'awsv4', 'sessionToken');
    config.awsRegion = postmanAuthParam(auth, 'awsv4', 'region') || config.awsRegion;
    config.awsService = postmanAuthParam(auth, 'awsv4', 'service') || config.awsService;
  }
  return config;
}

function postmanUrlToKurlo(urlValue: unknown) {
  if (typeof urlValue === 'string') {
    const params = queryParamsFromUrl(urlValue);
    return { url: urlWithParams(urlValue, params), params, pathParams: [] as KVRow[] };
  }
  if (!isRecord(urlValue)) return { url: '', params: [] as KVRow[], pathParams: [] as KVRow[] };
  const declaredParams = postmanKvRows(urlValue.query);
  const pathParams = postmanKvRows(urlValue.variable);
  const raw = asText(urlValue.raw);
  if (raw) {
    const params = declaredParams.length ? declaredParams : queryParamsFromUrl(raw);
    return { url: urlWithParams(raw, params), params, pathParams };
  }
  const protocol = asText(urlValue.protocol);
  const host = Array.isArray(urlValue.host) ? urlValue.host.map(asText).join('.') : asText(urlValue.host);
  const port = asText(urlValue.port);
  const path = Array.isArray(urlValue.path) ? urlValue.path.map(asText).join('/') : asText(urlValue.path);
  const prefix = protocol ? `${protocol}://` : '';
  const hostWithPort = port ? `${host}:${port}` : host;
  return {
    url: `${prefix}${hostWithPort}${path ? `/${path}` : ''}`,
    params: declaredParams,
    pathParams,
  };
}

function queryParamsFromUrl(raw: string): KVRow[] {
  const qIdx = raw.indexOf('?');
  if (qIdx < 0) return [];
  const query = raw.slice(qIdx + 1).split('#')[0] ?? '';
  if (!query) return [];
  return query.split('&').filter(Boolean).map(pair => {
    const eq = pair.indexOf('=');
    const key = eq >= 0 ? pair.slice(0, eq) : pair;
    const value = eq >= 0 ? pair.slice(eq + 1) : '';
    return importedRow(safeDecodeURIComponent(key), safeDecodeURIComponent(value), true, '', false);
  });
}

function safeDecodeURIComponent(value: string): string {
  try { return decodeURIComponent(value.replace(/\+/g, ' ')); } catch { return value; }
}

function postmanRawUrlForDetection(urlValue: unknown): string {
  if (typeof urlValue === 'string') return urlValue;
  if (isRecord(urlValue)) return asText(urlValue.raw);
  return '';
}

function rawTypeFromPostman(language: string): RawBodyType {
  const normalized = language.toLowerCase();
  if (normalized.includes('json')) return 'json';
  if (normalized.includes('xml')) return 'xml';
  if (normalized.includes('html')) return 'html';
  if (normalized.includes('javascript') || normalized.includes('js')) return 'text';
  return 'text';
}

function postmanGraphQLVariables(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === undefined || value === null) return '';
  return JSON.stringify(value, null, 2);
}

function postmanBodyToKurlo(bodyValue: unknown) {
  const result = { bodyType: 'none' as BodyType, rawBodyType: 'json' as RawBodyType, bodyContent: '', bodyFilePath: '', bodyFileName: '', formRows: [] as KVRow[] };
  if (!isRecord(bodyValue)) return result;
  const mode = asText(bodyValue.mode).toLowerCase();
  if (mode === 'raw') {
    const options = isRecord(bodyValue.options) ? bodyValue.options : {};
    const rawOptions = isRecord(options.raw) ? options.raw : {};
    const language = asText(rawOptions.language);
    if (language.toLowerCase().includes('graphql')) {
      result.bodyType = 'graphql'; result.rawBodyType = 'json';
      result.bodyContent = serializeGraphQLPayload({ query: asText(bodyValue.raw), variables: '{}', operationName: '' });
      return result;
    }
    const graphqlJson = graphQLBodyContentFromJsonText(asText(bodyValue.raw));
    if (graphqlJson) {
      result.bodyType = 'graphql';
      result.rawBodyType = 'json';
      result.bodyContent = graphqlJson;
      return result;
    }
    const rawType = rawTypeFromPostman(asText(rawOptions.language));
    result.rawBodyType = rawType; result.bodyType = rawType; result.bodyContent = asText(bodyValue.raw);
  } else if (mode === 'urlencoded') {
    result.bodyType = 'urlencoded'; result.formRows = postmanKvRows(bodyValue.urlencoded);
  } else if (mode === 'formdata') {
    result.bodyType = 'form';
    result.formRows = asArray(bodyValue.formdata).map(item => {
      if (!isRecord(item)) return null;
      const key = asText(item.key);
      if (!key) return null;
      const isFile = asText(item.type) === 'file';
      const source = isFile && Array.isArray(item.src) ? asText(item.src[0]) : asText(item.src || item.value);
      return importedRow(key, source, item.disabled !== true, postmanDescription(item.description), isFile, asText(item.contentType));
    }).filter((row): row is KVRow => Boolean(row));
  } else if (mode === 'file') {
    const file = isRecord(bodyValue.file) ? bodyValue.file : {};
    result.bodyType = 'binary'; result.bodyFilePath = asText(file.src);
    result.bodyFileName = result.bodyFilePath.split('/').pop() ?? '';
  } else if (mode === 'graphql') {
    const graphql = isRecord(bodyValue.graphql) ? bodyValue.graphql : {};
    result.bodyType = 'graphql'; result.rawBodyType = 'json';
    result.bodyContent = serializeGraphQLPayload({
      query: asText(graphql.query),
      variables: postmanGraphQLVariables(graphql.variables),
      operationName: asText(graphql.operationName),
    });
  }
  return result;
}

function postmanExamplesFromItem(item: Record<string, unknown>, requestId: string): RequestExample[] {
  return asArray(item.response)
    .map((entry, index) => {
      if (!isRecord(entry)) return null;
      const original = isRecord(entry.originalRequest) ? entry.originalRequest : {};
      const originalUrl = postmanUrlToKurlo(original.url);
      const originalBody = postmanBodyToKurlo(original.body);
      const headers = postmanKvRows(entry.header);
      const code = Number(entry.code) || 0;
      const statusText = asText(entry.status);
      return normalizeRequestExample({
        name: asText(entry.name) || (code ? `${code} ${statusText}`.trim() : `Example ${index + 1}`),
        source: 'postman',
        snapshot: {
          method: (asText(original.method).toUpperCase() || 'GET') as Method,
          url: applyPathParams(originalUrl.url, originalUrl.pathParams),
          params: originalUrl.params,
          headers: postmanKvRows(original.header),
          bodyType: originalBody.bodyType,
          bodyContent: originalBody.bodyContent,
        },
        response: {
          statusCode: code,
          status: code ? `${code} ${statusText}`.trim() : statusText,
          headers,
          body: asText(entry.body),
          bodyMediaType: mediaTypeOf(headers.find(row => row.key.toLowerCase() === 'content-type')?.value ?? '')
            || postmanPreviewMediaType(asText(entry._postman_previewlanguage)),
        },
      }, requestId);
    })
    .filter((example): example is RequestExample => Boolean(example));
}

function postmanPreviewMediaType(language: string): string {
  switch (language.toLowerCase()) {
    case 'json': return 'application/json';
    case 'xml': return 'application/xml';
    case 'html': return 'text/html';
    case 'javascript': return 'application/javascript';
    case 'text': return 'text/plain';
    default: return '';
  }
}

export function postmanRequestsFromItems(
  items: unknown, collectionId: string, collectionName: string,
  inheritedAuth: unknown, path: string[] = [], inheritedScripts: PostmanScripts = NO_SCRIPTS, diagnostics?: PostmanDiagnostics, sourcePath = 'item'
): SavedRequest[] {
  return asArray(items).flatMap((item, itemIndex) => {
    const position = `${sourcePath}[${itemIndex}]`;
    if (!isRecord(item)) {
      diagnostics?.addSkipped(position, 'Invalid collection entry');
      return [];
    }
    const name = asText(item.name) || 'Imported Request';
    const childAuth = inheritedAuth;
    if (Array.isArray(item.item)) {
      const folderPath = [...path, asText(item.name) || 'Folder'];
      diagnostics?.record(item, { kind: 'folder', id: collectionId, folderPath }, folderPath.at(-1)!, path, position, item, postmanAuthConfig(item.auth).type);
      return postmanRequestsFromItems(item.item, collectionId, collectionName, inheritedAuth, folderPath, inheritedScripts, diagnostics, `${position}.item`);
    }
    const requestValue = item.request;
    if (!requestValue) {
      diagnostics?.addSkipped(position, 'Item does not contain a request', name, path);
      return [];
    }
    const req = isRecord(requestValue) ? requestValue : { url: requestValue };
    const urlData = postmanUrlToKurlo(req.url);
    if (!urlData.url.trim()) {
      diagnostics?.addSkipped(position, 'Request has no URL', name, path);
      return [];
    }
    const body = postmanBodyToKurlo(req.body);
    const socketIO = socketIOImportDetails(postmanRawUrlForDetection(req.url) || urlData.url);
    const kurlo = kurloExtensionFromPostman(item, req);
    const requestType = kurloRequestType(kurlo.requestType) || (body.bodyType === 'graphql' ? 'graphql' : socketIO ? 'socketio' : isWebSocketUrl(urlData.url) ? 'ws' : 'http');
    const params = requestType === 'socketio' ? filterSocketIOTransportParams(urlData.params) : urlData.params;
    const sioArgs = requestType === 'socketio' && kurloSIOArgs(kurlo.sioArgs).length
      ? kurloSIOArgs(kurlo.sioArgs)
      : requestType === 'socketio' && body.bodyContent.trim()
      ? [{ id: newRequestId(), content: body.bodyContent, bodyType: body.rawBodyType, encoding: 'base64' as const }]
      : undefined;
    const grpcMethod = asText(kurlo.grpcMethod ?? kurlo.fullMethod);
    const grpcMetadata = kurloRows(kurlo.grpcMetadata ?? kurlo.metadata);
    const kurloTab = kurloRequestTab(kurlo.requestTab);
    const assertions = requestTypeSupportsAssertions(requestType) ? normalizeAssertions(kurlo.assertions) : [];
    const vars = kurloRows(kurlo.vars);
    const postResponseVars = requestTypeSupportsAssertions(requestType) ? kurloRows(kurlo.postResponseVars) : [];
    const scripts = withoutGeneratedRequestVars(withoutGeneratedAssertions(mergeScripts(inheritedScripts, postmanScriptsFromEvents(item.event, req.event)), assertions), vars);
    const id = newRequestId();
    const examples = postmanExamplesFromItem(item, id);
    const url = asText(kurlo.url) || socketIO?.url || urlData.url;
    const pathParams = requestType === 'http' || requestType === 'graphql' ? pathParamsFromUrl(url, urlData.pathParams) : [];
    const importedRequest: SavedRequest = {
      id, name, filesystemName: filesystemNameFromName(name, id), collectionId, collection: collectionName, folderPath: path,
      requestType,
      method: (requestType === 'graphql' || requestType === 'grpc' ? 'POST' : asText(req.method).toUpperCase() || 'GET') as Method,
      url,
      requestTab: kurloTab || (requestType === 'grpc' ? 'body' : requestType === 'socketio' ? 'events' : requestType === 'ws' ? 'body' : requestType === 'graphql' ? 'query' : 'params'),
      params, ...(pathParams.length ? { pathParams } : {}), headers: postmanKvRows(req.header),
      ...(vars.length ? { vars } : {}),
      ...(postResponseVars.length ? { postResponseVars } : {}),
      auth: req.auth === undefined && childAuth === undefined ? inheritAuthState() : postmanAuthConfig(req.auth, childAuth),
      bodyType: requestType === 'grpc' && body.bodyType === 'none' ? 'json' : body.bodyType,
      rawBodyType: body.rawBodyType,
      bodyContent: requestType === 'grpc' ? asText(kurlo.message) || body.bodyContent : body.bodyContent || asText(kurlo.message),
      bodyFilePath: body.bodyFilePath, bodyFileName: body.bodyFileName, formRows: body.formRows,
      ...(sioArgs ? { sioArgs } : {}),
      ...(Array.isArray(kurlo.sioEvents) ? { sioEvents: kurloRows(kurlo.sioEvents) } : {}),
      ...(typeof kurlo.sioAck === 'boolean' ? { sioAck: kurlo.sioAck } : {}),
      ...(asText(kurlo.sioEventName) ? { sioEventName: asText(kurlo.sioEventName) } : {}),
      ...(Array.isArray(kurlo.savedMessages) ? { savedMessages: kurlo.savedMessages as SavedRealtimeMessage[] } : {}),
      ...(requestType === 'mcp' ? {
        mcpMethod: asText(kurlo.mcpMethod),
        mcpName: asText(kurlo.mcpName),
        mcpArguments: asText(kurlo.mcpArguments),
        mcpProtocolVersion: asText(kurlo.mcpProtocolVersion),
        ...(normalizeMcpTransport(kurlo.mcpTransport) === 'stdio' ? {
          url: '',
          mcpTransport: 'stdio',
          mcpCommand: asText(kurlo.mcpCommand),
          mcpEnv: kurloRows(kurlo.mcpEnv),
        } : {}),
      } : {}),
      ...(requestType === 'kafka' ? { kafka: kafkaConfig(isRecord(kurlo.kafka) ? kurlo.kafka : undefined) } : {}),
      ...(requestType === 'nats' ? { nats: natsConfig(isRecord(kurlo.nats) ? kurlo.nats : undefined) } : {}),
      ...(requestType === 'amqp' ? { amqp: amqpConfig(isRecord(kurlo.amqp) ? kurlo.amqp : undefined) } : {}),
      ...(requestType === 'mqtt' ? { mqtt: mqttConfig(isRecord(kurlo.mqtt) ? kurlo.mqtt : undefined) } : {}),
      ...(requestType === 'grpc' ? {
        grpcMethod,
        grpcMetadata,
        grpcUseReflection: typeof kurlo.grpcUseReflection === 'boolean' ? kurlo.grpcUseReflection : undefined,
        grpcProtoFilePath: asText(kurlo.grpcProtoFilePath),
        grpcProtoFileName: asText(kurlo.grpcProtoFileName),
        grpcProtoImportPaths: asArray(kurlo.grpcProtoImportPaths).map(asText).filter(Boolean),
      } : {}),
      preRequestScriptJs: scripts.preRequestScriptJs,
      testScriptJs: scripts.testScriptJs,
      ...(assertions.length ? { assertions } : {}),
      requestNotes: postmanDescription(req.description) || postmanDescription(item.description),
      settings: {
        ...DEFAULT_REQUEST_SETTINGS,
        ...(socketIO?.settings ?? {}),
        ...postmanBehaviorSettings(item.protocolProfileBehavior ?? req.protocolProfileBehavior),
        ...kurloSettings(kurlo.settings),
      },
      ...(examples.length ? { examples } : {}),
    };
    diagnostics?.record(item, { kind: 'request', id }, name, path, position, req, importedRequest.auth.type);
    return [importedRequest];
  });
}

function postmanVariableRows(list: unknown): KVRow[] {
  return asArray(list)
    .map(item => {
      if (!isRecord(item)) return null;
      const key = asText(item.key || item.name);
      if (!key) return null;
      const enabled = item.enabled === false ? false : item.disabled !== true;
      const row = importedRow(key, asText(item.value), enabled, postmanDescription(item.description));
      return asText(item.type).toLowerCase() === 'secret' ? { ...row, secret: true } : row;
    })
    .filter((row): row is KVRow => Boolean(row));
}

function postmanFolderDefaults(items: unknown, path: string[] = []): FolderDefaults[] {
  const folders: FolderDefaults[] = [];
  for (const item of asArray(items)) {
    if (!isRecord(item) || !Array.isArray(item.item)) continue;
    const next = [...path, asText(item.name) || 'Folder'];
    const scripts = postmanScriptsFromEvents(item.event);
    const folder = {
      ...emptyFolderDefaults(next),
      ...(item.auth !== undefined ? { auth: postmanAuthConfig(item.auth) } : {}),
      preRequestScriptJs: scripts.preRequestScriptJs,
      testScriptJs: scripts.testScriptJs,
    };
    if (folderDefaultsHaveContent(folder)) folders.push(folder);
    folders.push(...postmanFolderDefaults(item.item, next));
  }
  return folders;
}

function postmanFolderPaths(items: unknown, path: string[] = []): string[][] {
  const paths: string[][] = [];
  for (const item of asArray(items)) {
    if (!isRecord(item) || !Array.isArray(item.item)) continue;
    const next = [...path, asText(item.name) || 'Folder'];
    paths.push(next);
    paths.push(...postmanFolderPaths(item.item, next));
  }
  return paths;
}

export type PostmanCollectionBundle = {
  name: string;
  description: string;
  defaults: CollectionDefaults;
  folderPaths: string[][];
  folderDefaults: FolderDefaults[];
  requests: SavedRequest[];
};

export function postmanCollectionBundle(payload: unknown, collectionId: string, fallbackName: string, diagnostics?: PostmanDiagnostics): PostmanCollectionBundle {
  if (!isRecord(payload) || !Array.isArray(payload.item)) throw new Error('Expected a Postman collection JSON file');
  const info = isRecord(payload.info) ? payload.info : {};
  const name = asText(info.name) || fallbackName;
  const scripts = postmanScriptsFromEvents(payload.event);
  const auth = postmanAuthConfig(payload.auth);
  diagnostics?.record(payload, { kind: 'collection', id: collectionId }, name, [], '', payload, auth.type);
  return {
    name,
    description: postmanDescription(info.description),
    defaults: {
      ...emptyCollectionDefaults(),
      variables: postmanVariableRows(payload.variable),
      auth,
      preRequestScriptJs: scripts.preRequestScriptJs,
      testScriptJs: scripts.testScriptJs,
    },
    folderPaths: postmanFolderPaths(payload.item),
    folderDefaults: postmanFolderDefaults(payload.item),
    requests: postmanRequestsFromItems(payload.item, collectionId, name, undefined, [], NO_SCRIPTS, diagnostics),
  };
}

export type PostmanVariableBundle = {
  scope: 'environment' | 'globals';
  name: string;
  values: KVRow[];
  sourcePath?: string;
  skippedRows?: number[];
};

export function postmanVariableBundle(payload: unknown, fallbackName: string): PostmanVariableBundle | null {
  if (!isRecord(payload) || !Array.isArray(payload.values) || Array.isArray(payload.item)) return null;
  const scope = asText(payload._postman_variable_scope).toLowerCase() === 'globals' ? 'globals' : 'environment';
  return {
    scope,
    name: asText(payload.name) || fallbackName,
    values: postmanVariableRows(payload.values),
    skippedRows: asArray(payload.values).flatMap((item, index) => isRecord(item) && !asText(item.key || item.name).trim() ? [index + 1] : []),
  };
}

function postmanKv(row: KVRow, includeSecrets = false) {
  const safeRow = safeExportRow(row, includeSecrets);
  return { key: safeRow.key, value: safeRow.value, ...(safeRow.description ? { description: safeRow.description } : {}), ...(!safeRow.enabled ? { disabled: true } : {}) };
}

function secretAdjustedRows(rows: KVRow[]) {
  const secrets = new Set(rows.filter(row => row.secret).map(row => JSON.stringify([row.key, row.value])));
  return rows.map(row => secrets.has(JSON.stringify([row.key, row.value])) && !row.secret ? { ...row, secret: true } : row);
}

function requestUrlWithParams(req: SavedRequest, includeSecrets = false, rows = secretAdjustedRows(req.params)) {
  const activeParams = additionalQueryRows(req.url, rows).filter(r => r.enabled && r.key);
  const rawUrl = req.url.trim() || 'https://example.com';
  const cleanUrl = safeExportUrl(maskExplicitSecretQuery(rawUrl, rows, includeSecrets), includeSecrets);
  if (!activeParams.length) return cleanUrl;
  const qs = activeParams
    .map(r => `${encodeURIComponent(r.key)}=${encodeURIComponent(safeExportValue(r.key, r.value, includeSecrets, r.secret === true))}`)
    .join('&');
  return appendQueryString(cleanUrl, qs);
}

function decodedQueryPart(value: string) {
  try { return decodeURIComponent(value.replace(/\+/g, ' ')); }
  catch { return value; }
}

function maskExplicitSecretQuery(url: string, rows: KVRow[], includeSecrets: boolean) {
  if (includeSecrets) return url;
  const { head, query, hash } = splitUrl(url);
  if (!query) return url;
  const pairs = parseQuery(query);
  const { matches } = matchQueryRows(pairs, rows);
  const secretPairs = new Set(rows.filter(row => row.enabled && row.secret).map(row => JSON.stringify([row.key, row.value])));
  const redacted = pairs.map(pair => pair.bare ? pair.key : `${pair.key}=${pair.value}`);
  pairs.forEach((pair, index) => {
    const row = rows[matches[index]];
    const signature = JSON.stringify([decodedQueryPart(pair.key), decodedQueryPart(pair.value)]);
    const secret = row?.secret === true || secretPairs.has(signature);
    if (secret && !pair.bare && pair.value) redacted[index] = `${pair.key}=`;
  });
  return `${head}?${redacted.join('&')}${hash}`;
}

function postmanUrlFromKurlo(req: SavedRequest, includeSecrets = false) {
  const params = secretAdjustedRows(req.params);
  const raw = requestUrlWithParams(req, includeSecrets, params);
  const query = params.filter(r => r.key).map(row => postmanKv(row, includeSecrets));
  const variable = (req.pathParams ?? []).filter(r => r.key).map(row => postmanKv(row, includeSecrets));
  try {
    const parsed = new URL(raw);
    return {
      raw, protocol: parsed.protocol.replace(':', ''),
      host: parsed.hostname.split('.').filter(Boolean),
      ...(parsed.port ? { port: parsed.port } : {}),
      path: parsed.pathname.split('/').filter(Boolean),
      ...(query.length ? { query } : {}),
      ...(variable.length ? { variable } : {}),
    };
  } catch { return { raw, ...(query.length ? { query } : {}), ...(variable.length ? { variable } : {}) }; }
}

function postmanAuthPair(key: string, value: string, type = 'string', includeSecrets = false, redactionKey = key) {
  return { key, value: safeExportValue(redactionKey, value, includeSecrets), type };
}

function postmanGrantTypeFromKurlo(grant: OAuth2GrantType | undefined, pkce: boolean): string {
  switch (grant ?? 'client_credentials') {
    case 'authorization_code': return pkce ? 'authorization_code_with_pkce' : 'authorization_code';
    case 'password': return 'password_credentials';
    case 'device_code': return 'device_code';
    default: return 'client_credentials';
  }
}

export function postmanAuthFromKurlo(auth: SavedRequest['auth'], includeSecrets = false) {
  if (auth.type === 'bearer') return { type: 'bearer', bearer: [postmanAuthPair('token', auth.bearerToken, 'string', includeSecrets)] };
  if (auth.type === 'basic' || auth.type === 'digest') {
    return { type: auth.type, [auth.type]: [postmanAuthPair('username', auth.basicUser, 'string', includeSecrets), postmanAuthPair('password', auth.basicPass, 'string', includeSecrets)] };
  }
  if (auth.type === 'apikey') {
    return { type: 'apikey', apikey: [postmanAuthPair('key', auth.apiKeyName, 'string', includeSecrets), postmanAuthPair('value', auth.apiKeyValue, 'string', includeSecrets, 'apiKey'), postmanAuthPair('in', auth.apiKeyIn, 'string', true)] };
  }
  if (auth.type === 'none') return { type: 'noauth' };
  if (auth.type === 'oauth2') {
    const clientAuth = auth.oauth2ClientAuth === 'body' ? 'body' : !auth.oauth2ClientAuth || auth.oauth2ClientAuth === 'basic' ? 'header' : '';
    return { type: 'oauth2', oauth2: [
      postmanAuthPair('grant_type', postmanGrantTypeFromKurlo(auth.oauth2GrantType, auth.oauth2UsePKCE === true), 'string', true),
      postmanAuthPair('accessToken', auth.oauth2Token || auth.bearerToken, 'string', includeSecrets),
      postmanAuthPair('refreshToken', auth.oauth2RefreshToken ?? '', 'string', includeSecrets),
      postmanAuthPair('clientId', auth.oauth2ClientID, 'string', includeSecrets),
      postmanAuthPair('clientSecret', auth.oauth2Secret, 'string', includeSecrets),
      postmanAuthPair('scope', auth.oauth2Scope, 'string', true),
      postmanAuthPair('audience', auth.oauth2Audience ?? '', 'string', true),
      postmanAuthPair('authUrl', auth.oauth2AuthURL ?? '', 'string', true),
      postmanAuthPair('accessTokenUrl', auth.oauth2TokenURL, 'string', true),
      postmanAuthPair('username', auth.oauth2Username ?? '', 'string', true),
      postmanAuthPair('password', auth.oauth2Password ?? '', 'string', includeSecrets),
      postmanAuthPair('client_authentication', clientAuth, 'string', true),
    ].filter(i => i.value) };
  }
  if (auth.type === 'oauth1') {
    const secret = (key: string, value: string | undefined) => postmanAuthPair(key, value ?? '', 'string', includeSecrets);
    const plain = (key: string, value: string | undefined) => postmanAuthPair(key, value ?? '', 'string', true);
    const pairs: Array<{ key: string; value: string | boolean; type: string }> = [
      plain('consumerKey', auth.oauth1ConsumerKey), secret('consumerSecret', auth.oauth1ConsumerSecret),
      secret('token', auth.oauth1Token), secret('tokenSecret', auth.oauth1TokenSecret),
      plain('signatureMethod', auth.oauth1SignatureMethod || 'HMAC-SHA1'), secret('privateKey', auth.oauth1PrivateKey),
      plain('realm', auth.oauth1Realm), plain('callback', auth.oauth1Callback), plain('verifier', auth.oauth1Verifier),
      plain('timestamp', auth.oauth1Timestamp), plain('nonce', auth.oauth1Nonce), plain('version', auth.oauth1Version || '1.0'),
    ].filter(pair => pair.value);
    pairs.push(
      { key: 'addParamsToHeader', value: (auth.oauth1AddTo ?? 'header') === 'header', type: 'boolean' },
      { key: 'includeBodyHash', value: auth.oauth1IncludeBodyHash ?? false, type: 'boolean' },
      { key: 'addEmptyParamsToSign', value: auth.oauth1AddEmptyParams ?? false, type: 'boolean' },
    );
    return { type: 'oauth1', oauth1: pairs };
  }
  if (auth.type === 'jwt') {
    const pairs: Array<{ key: string; value: string | boolean; type: string }> = [
      postmanAuthPair('algorithm', auth.jwtAlgorithm || 'HS256', 'string', true),
      postmanAuthPair('secret', auth.jwtSecret ?? '', 'string', includeSecrets, 'clientSecret'),
      { key: 'isSecretBase64Encoded', value: auth.jwtSecretBase64 ?? false, type: 'boolean' },
      postmanAuthPair('privateKey', auth.jwtPrivateKey ?? '', 'string', includeSecrets, 'privateKey'),
      postmanAuthPair('payload', auth.jwtPayload || '{}', 'string', true),
      postmanAuthPair('header', auth.jwtHeaders || '{}', 'string', true),
      postmanAuthPair('addTokenTo', auth.jwtAddTo === 'query' ? 'queryParam' : 'header', 'string', true),
      postmanAuthPair('headerPrefix', auth.jwtHeaderPrefix || 'Bearer', 'string', true),
      postmanAuthPair('queryParamKey', auth.jwtQueryParam || 'token', 'string', true),
    ];
    return { type: 'jwt', jwt: pairs.filter(pair => pair.value !== '') };
  }
  if (auth.type === 'aws') {
    return { type: 'awsv4', awsv4: [postmanAuthPair('accessKey', auth.awsAccessKey, 'string', includeSecrets), postmanAuthPair('secretKey', auth.awsSecretKey, 'string', includeSecrets), postmanAuthPair('region', auth.awsRegion, 'string', true), postmanAuthPair('service', auth.awsService, 'string', true)] };
  }
  return undefined;
}

export function postmanBodyFromKurlo(req: SavedRequest, stripFn: (s: string, t: string) => string, includeSecrets = false) {
  if (['json', 'text', 'xml', 'html'].includes(req.bodyType)) {
    const raw = stripFn(req.bodyContent, req.bodyType);
    if (req.bodyType === 'json') {
      try {
        return { mode: 'raw', raw: stringifyLosslessJson(sanitizeExportExample(parseLosslessJson(raw), includeSecrets), 2), options: { raw: { language: req.rawBodyType } } };
      } catch {}
    }
    return { mode: 'raw', raw, options: { raw: { language: req.rawBodyType } } };
  }
  if (req.bodyType === 'graphql') {
    try {
      const parsed = parseGraphQLPayload(stripFn(req.bodyContent, req.bodyType));
      let parsedVariables: unknown;
      try {
        parsedVariables = parseGraphQLVariables(parsed.variables);
      } catch {
        parsedVariables = parsed.variables;
      }
      const variables = sanitizeExportExample(parsedVariables, includeSecrets);
      return {
        mode: 'graphql',
        graphql: {
          query: parsed.query,
          variables: typeof variables === 'string' ? variables : stringifyLosslessJson(variables ?? {}, 2),
          ...(parsed.operationName ? { operationName: parsed.operationName } : {}),
        },
      };
    } catch {}
    return { mode: 'graphql', graphql: { query: stripFn(req.bodyContent, req.bodyType), variables: '' } };
  }
  if (req.bodyType === 'urlencoded') return { mode: 'urlencoded', urlencoded: req.formRows.filter(r => r.key).map(row => postmanKv(row, includeSecrets)) };
  if (req.bodyType === 'form') {
    return { mode: 'formdata', formdata: req.formRows.filter(r => r.key).map(r => ({ key: r.key, type: r.isFile ? 'file' : 'text', ...(r.isFile ? { src: r.value } : { value: safeExportValue(r.key, r.value, includeSecrets, r.secret === true) }), ...(r.description ? { description: r.description } : {}), ...(r.contentType ? { contentType: r.contentType } : {}), ...(!r.enabled ? { disabled: true } : {}) })) };
  }
  if (req.bodyType === 'binary' && req.bodyFilePath) return { mode: 'file', file: { src: req.bodyFilePath } };
  return undefined;
}

export function exportBodyLikeValue(source: string, bodyType: string, stripFn: (s: string, t: string) => string, includeSecrets = false) {
  const stripped = stripFn(source, bodyType);
  if (includeSecrets) return stripped;
  if (bodyType === 'json') {
    try {
      return stringifyLosslessJson(sanitizeExportExample(parseLosslessJson(stripped), includeSecrets), 2);
    } catch {}
  }
  return safeExportValue('body', stripped, includeSecrets);
}

function kurloExtensionFromRequest(req: SavedRequest, stripFn: (s: string, t: string) => string, includeSecrets = false) {
  const requestType = req.requestType ?? 'http';
  const extension: Record<string, unknown> = {
    requestType,
    requestTab: req.requestTab,
    settings: safeExportSettings(req.settings, includeSecrets),
  };
  if ((req.vars ?? []).some(row => row.key || row.value)) extension.vars = (req.vars ?? []).filter(row => row.key || row.value).map(row => postmanKv(row, includeSecrets));
  if ((req.postResponseVars ?? []).some(row => row.key || row.value)) extension.postResponseVars = (req.postResponseVars ?? []).filter(row => row.key || row.value).map(row => postmanKv(row, includeSecrets));
  if (requestType === 'socketio') {
    extension.sioEvents = (req.sioEvents ?? []).filter(row => row.key || row.value).map(row => postmanKv(row, includeSecrets));
    extension.sioArgs = (req.sioArgs ?? []).map(arg => ({
      id: arg.id,
      content: exportBodyLikeValue(arg.content, arg.bodyType, stripFn, includeSecrets),
      bodyType: arg.bodyType,
      encoding: arg.encoding,
    }));
    extension.sioAck = req.sioAck ?? false;
  }
  if (requestType === 'mqtt') {
    extension.mqtt = req.mqtt;
    extension.message = exportBodyLikeValue(req.bodyContent, req.mqtt?.format === 'json' ? 'json' : 'text', stripFn, includeSecrets);
  }
  if (requestType === 'nats') {
    extension.nats = req.nats;
    extension.message = exportBodyLikeValue(req.bodyContent, req.nats?.format || 'json', stripFn, includeSecrets);
  }
  if (requestType === 'amqp') {
    extension.amqp = req.amqp;
    extension.message = exportBodyLikeValue(req.bodyContent, req.amqp?.format || 'json', stripFn, includeSecrets);
  }
  if (requestType === 'kafka') {
    extension.kafka = req.kafka;
    extension.message = exportBodyLikeValue(req.bodyContent, req.kafka?.format || 'json', stripFn, includeSecrets);
  }
  if (requestType === 'grpc') {
    extension.grpcMethod = req.grpcMethod ?? '';
    extension.grpcMetadata = (req.grpcMetadata ?? []).filter(row => row.key || row.value).map(row => postmanKv(row, includeSecrets));
    extension.message = exportBodyLikeValue(req.bodyContent || DEFAULT_GRPC_MESSAGE, req.bodyType || 'json', stripFn, includeSecrets);
    extension.grpcUseReflection = req.settings.grpcUseReflection ?? req.grpcUseReflection ?? true;
    extension.grpcProtoFilePath = req.grpcProtoFilePath ?? '';
    extension.grpcProtoFileName = req.grpcProtoFileName ?? '';
    extension.grpcProtoImportPaths = req.grpcProtoImportPaths ?? [];
  }
  if (requestType === 'mcp') {
    extension.mcpMethod = req.mcpMethod ?? '';
    extension.mcpName = req.mcpName ?? '';
    extension.mcpArguments = exportBodyLikeValue(req.mcpArguments ?? '', 'json', stripFn, includeSecrets);
    extension.mcpProtocolVersion = req.mcpProtocolVersion ?? '';
    if (normalizeMcpTransport(req.mcpTransport) === 'stdio') {
      extension.mcpTransport = 'stdio';
      extension.mcpCommand = req.mcpCommand ?? '';
      extension.mcpEnv = (req.mcpEnv ?? []).filter(row => row.key || row.value).map(row => postmanKv(row, includeSecrets));
    }
  }
  const assertions = assertionsWithoutUiIds(req.assertions);
  if (assertions.length) extension.assertions = assertions;
  return extension;
}

function postmanResponsesFromExamples(req: SavedRequest, includeSecrets = false) {
  const examples = req.examples ?? [];
  if (!examples.length) return undefined;
  return examples.map(example => ({
    name: example.name,
    originalRequest: {
      method: example.snapshot.method,
      url: safeExportUrl(example.snapshot.url, includeSecrets),
      header: example.snapshot.headers.filter(row => row.key).map(row => postmanKv(row, includeSecrets)),
      ...(example.snapshot.bodyContent
        ? { body: { mode: 'raw', raw: exportBodyLikeValue(example.snapshot.bodyContent, example.snapshot.bodyType, (value: string) => value, includeSecrets) } }
        : {}),
    },
    status: example.response.status.replace(/^\d+\s*/, ''),
    code: example.response.statusCode,
    header: example.response.headers.filter(row => row.key).map(row => postmanKv(row, includeSecrets)),
    body: exportBodyLikeValue(example.response.body, 'json', (value: string) => value, includeSecrets),
    ...(example.response.bodyMediaType ? { _postman_previewlanguage: postmanPreviewLanguage(example.response.bodyMediaType) } : {}),
  }));
}

function postmanPreviewLanguage(mediaType: string): string {
  if (mediaType.includes('json')) return 'json';
  if (mediaType.includes('xml')) return 'xml';
  if (mediaType.includes('html')) return 'html';
  if (mediaType.includes('javascript')) return 'javascript';
  return 'text';
}

export function postmanRequestScriptSources(req: SavedRequest, includeSecrets: boolean) {
  return {
    before: joinScripts(requestVarsToPostmanScript(req.vars, includeSecrets), req.preRequestScriptJs ?? ''),
    after: joinScripts(req.testScriptJs ?? '', assertionsToPostmanScript(req.assertions)),
  };
}

function postmanItemFromRequest(req: SavedRequest, stripFn: (s: string, t: string) => string, includeSecrets = false) {
  const auth = postmanAuthFromKurlo(req.auth, includeSecrets);
  const body = postmanBodyFromKurlo(req, stripFn, includeSecrets);
  const name = req.name || req.url;
  const scripts = postmanRequestScriptSources(req, includeSecrets);
  const event = postmanEventsFromScripts(scripts.before, scripts.after);
  const response = postmanResponsesFromExamples(req, includeSecrets);
  return {
    name,
    [KURLO_EXTENSION_KEY]: kurloExtensionFromRequest(req, stripFn, includeSecrets),
    ...(event ? { event } : {}),
    ...(response ? { response } : {}),
    request: {
      method: req.requestType === 'graphql' || req.bodyType === 'graphql' || req.requestType === 'grpc' ? 'POST' : req.method, header: req.headers.filter(r => r.key).map(row => postmanKv(row, includeSecrets)),
      url: postmanUrlFromKurlo(req, includeSecrets),
      ...(req.requestNotes ? { description: req.requestNotes } : {}),
      ...(auth ? { auth } : {}),
      ...(body ? { body } : {}),
    },
  };
}

function postmanEventsFromScripts(preRequestScript: string, testScript: string) {
  const events = [
    ...(preRequestScript ? [{ listen: 'prerequest', script: { type: 'text/javascript', exec: preRequestScript.split(/\r\n|\r|\n/) } }] : []),
    ...(testScript ? [{ listen: 'test', script: { type: 'text/javascript', exec: testScript.split(/\r\n|\r|\n/) } }] : []),
  ];
  return events.length ? events : undefined;
}

function postmanFolderNode(items: Record<string, unknown>[], path: string[]): Record<string, unknown> | undefined {
  let level = items;
  let folder: Record<string, unknown> | undefined;
  for (const folderName of path) {
    folder = level.find(c => c.name === folderName && Array.isArray(c.item)) as Record<string, unknown> | undefined;
    if (!folder) { folder = { name: folderName, item: [] }; level.push(folder); }
    level = folder.item as Record<string, unknown>[];
  }
  return folder;
}

function addPostmanItemToTree(items: Record<string, unknown>[], path: string[], item: Record<string, unknown>) {
  const folder = postmanFolderNode(items, path);
  (folder ? folder.item as Record<string, unknown>[] : items).push(item);
}

export function buildPostmanCollection(
  collectionName: string,
  collectionDescription: string,
  requests: SavedRequest[],
  stripFn: (s: string, t: string) => string,
  includeSecrets = false,
  defaults?: CollectionDefaults,
  folderDefaults: FolderDefaults[] = [],
) {
  const items: Record<string, unknown>[] = [];
  for (const req of requests) {
    addPostmanItemToTree(items, req.folderPath ?? [], postmanItemFromRequest(req, stripFn, includeSecrets));
  }
  for (const folderDefault of folderDefaults) {
    const folder = postmanFolderNode(items, folderDefault.path);
    if (!folder) continue;
    const folderEvent = postmanEventsFromScripts(folderDefault.preRequestScriptJs, folderDefault.testScriptJs);
    if (folderEvent) folder.event = folderEvent;
    if (folderDefault.auth.type === 'none') folder.auth = { type: 'noauth' };
    else if (folderDefault.auth.type !== 'inherit') folder.auth = postmanAuthFromKurlo(folderDefault.auth, includeSecrets);
  }
  const event = postmanEventsFromScripts(defaults?.preRequestScriptJs ?? '', defaults?.testScriptJs ?? '');
  const auth = defaults && defaults.auth.type !== 'none' && defaults.auth.type !== 'inherit'
    ? postmanAuthFromKurlo(defaults.auth, includeSecrets)
    : undefined;
  const variable = (defaults?.variables ?? [])
    .filter(row => row.key)
    .map(row => ({ ...postmanKv(row, includeSecrets), ...(row.secret ? { type: 'secret' } : {}) }));
  return {
    info: {
      _postman_id: crypto.randomUUID?.() ?? `kurlo-${Date.now()}`,
      name: collectionName,
      ...(collectionDescription ? { description: collectionDescription } : {}),
      schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
    },
    item: items,
    ...(auth ? { auth } : {}),
    ...(event ? { event } : {}),
    ...(variable.length ? { variable } : {}),
  };
}

const postmanVaultPattern = /\{\{\s*vault:([^{}]+?)\s*\}\}/g;

export function postmanVaultReferences(payload: unknown): string[] {
  const names = new Set<string>();
  const visit = (value: unknown, depth: number) => {
    if (depth > 64) return;
    if (typeof value === 'string') {
      if (!value.includes('vault:')) return;
      for (const match of value.matchAll(postmanVaultPattern)) names.add(match[1].trim());
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1);
      return;
    }
    if (value && typeof value === 'object') {
      for (const item of Object.values(value)) visit(item, depth + 1);
    }
  };
  visit(payload, 0);
  return [...names].filter(Boolean).sort();
}

export function postmanVaultNotice(names: string[]) {
  const shown = names.slice(0, 8).map(name => `{{vault:${name}}}`).join(', ');
  const more = names.length > 8 ? ` and ${names.length - 8} more` : '';
  return `This import uses Postman Vault: ${shown}${more}. They work as written: {{vault:name}} takes the value of the variable name. Add these variables to an environment and link each one to a secret provider.`;
}

export function buildPostmanEnvironment(env: Environment, includeSecrets = false) {
  return {
    id: env.id,
    name: env.name,
    values: env.values
      .filter(v => v.key)
      .map(v => ({ key: v.key, value: v.secretRef || (v.secret && !includeSecrets) ? '' : v.value, enabled: v.enabled, type: v.secret || v.secretRef ? 'secret' : 'default' })),
    _postman_variable_scope: 'environment',
    _postman_exported_at: new Date().toISOString(),
    _postman_exported_using: 'Kurlo',
  };
}
