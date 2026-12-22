import type { AuthState, Environment, FolderDefaults, KVRow, OAuth2GrantType, SIOArg, SavedRequest } from './types/models';
import type { ImportedCollectionBundle } from './stores/features/importExport';
import { emptyCollectionDefaults, emptyFolderDefaults, folderDefaultsHaveContent } from './collectionDefaults';
import { mkRow } from './constants';
import { insomniaAuthState, insomniaRequestsFromResources, insomniaRows } from './insomnia';
import { filesystemNameFromName } from './normalizers';
import { asArray, asText, isRecord, newEntityId, newRequestId } from './utils';

type Doc = Record<string, unknown>;

const V5_TYPE = /^([a-z]+)\.insomnia(?:\.rest)?\/5\.\d+$/i;
const GRANTS: Record<string, OAuth2GrantType> = {
  authorization_code: 'authorization_code',
  client_credentials: 'client_credentials',
  password: 'password',
  device_code: 'device_code',
};

export function insomniaV5Kind(document: unknown): string {
  return isRecord(document) && typeof document.type === 'string' ? V5_TYPE.exec(document.type)?.[1].toLowerCase() ?? '' : '';
}

function convertTag(source: string, tag: string, args: string): string {
  const quoted = [...args.matchAll(/'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)"/g)].map(match => match[1] ?? match[2] ?? '');
  if (tag === 'uuid') return '{{$guid}}';
  if (tag === 'now' || tag === 'timestamp') return !quoted[0] || /^iso/i.test(quoted[0]) ? '{{$isoTimestamp}}' : /^unix/i.test(quoted[0]) ? '{{$timestamp}}' : source;
  if (tag === 'prompt') {
    const label = (quoted[1] || quoted[0] || '').replace(/[{}]/g, '').trim();
    const fallback = /[{}]/.test(quoted[2] ?? '') ? '' : (quoted[2] ?? '').trim();
    return label ? `{{?${label}${fallback && `=${fallback}`}}}` : source;
  }
  return source;
}

export function convertInsomniaTemplates(source: string): string {
  return source
    .replace(/\{\{\s*_\s*((?:\.[^\s{}|[\]]+|\[\s*(?:'[^']*'|"[^"]*")\s*\])+)\s*\}\}/g, (_match, path: string) => {
      const key = [...path.matchAll(/\.([^.[\]]+)|\[\s*(?:'([^']*)'|"([^"]*)")\s*\]/g)].map(part => part[1] ?? part[2] ?? part[3]).join('.');
      return `{{${key}}}`;
    })
    .replace(/\{%-?\s*(\w+)\s*(.*?)\s*-?%\}/g, convertTag);
}

export function convertInsomniaScript(source: string): string {
  return source.replace(/\binsomnia\.baseEnvironment\b/g, 'pm.environment').replace(/\binsomnia\./g, 'pm.');
}

function convertDeep(value: unknown): unknown {
  if (typeof value === 'string') return convertInsomniaTemplates(value);
  if (Array.isArray(value)) return value.map(convertDeep);
  if (isRecord(value)) return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, convertDeep(child)]));
  return value;
}

function flattenData(data: unknown, prefix = ''): Array<[string, string]> {
  if (!isRecord(data)) return [];
  return Object.entries(data).flatMap(([name, value]): Array<[string, string]> => {
    const key = `${prefix}${name}`;
    if (isRecord(value)) return flattenData(value, `${key}.`);
    return [[key, typeof value === 'string' ? value : value === null || value === undefined ? '' : JSON.stringify(value)]];
  });
}

function dataRows(source: Doc): KVRow[] {
  const confidential = new Set(asArray(source.confidentialKeys).map(asText));
  return flattenData(source.data).map(([key, value]) => ({ ...mkRow(), key, value, enabled: true, ...(confidential.has(key.split('.')[0]) ? { secret: true } : {}) }));
}

function sortedChildren(items: unknown): Doc[] {
  const list = asArray(items).filter(isRecord);
  const order = (item: Doc) => isRecord(item.meta) && typeof item.meta.sortKey === 'number' ? item.meta.sortKey : null;
  return list.every(item => order(item) !== null) ? [...list].sort((a, b) => order(a)! - order(b)!) : list;
}

function authFor(raw: unknown): AuthState {
  const auth = isRecord(raw) ? raw : {};
  const type = asText(auth.type).toLowerCase();
  if (!type) return { ...insomniaAuthState({}), type: 'inherit' };
  if (auth.disabled === true) return insomniaAuthState({});
  const state = insomniaAuthState({ authentication: auth });
  if (type === 'oauth2') {
    state.oauth2GrantType = GRANTS[asText(auth.grantType)] ?? 'authorization_code';
    state.oauth2AuthURL = asText(auth.authorizationUrl);
    state.oauth2UsePKCE = auth.usePkce === true;
    state.oauth2Audience = asText(auth.audience);
    state.oauth2Username = asText(auth.username);
    state.oauth2Password = asText(auth.password);
    state.oauth2RefreshToken = asText(auth.refreshToken);
    state.oauth2ClientAuth = auth.credentialsInBody === true ? 'body' : 'basic';
  } else if (type === 'ntlm') {
    state.type = 'ntlm';
    state.basicUser = asText(auth.username);
    state.basicPass = asText(auth.password);
  } else if (type === 'iam') {
    state.awsSessionToken = asText(auth.sessionToken);
  }
  return state;
}

function scriptsOf(item: Doc) {
  const scripts = isRecord(item.scripts) ? item.scripts : {};
  return {
    preRequestScriptJs: convertInsomniaScript(asText(scripts.preRequest)),
    testScriptJs: convertInsomniaScript(asText(scripts.afterResponse)),
  };
}

function requestKind(item: Doc): string {
  const id = isRecord(item.meta) ? asText(item.meta.id) : '';
  if (id.startsWith('greq') || item.protoMethodName !== undefined || item.protoFileId !== undefined || item.reflectionApi !== undefined) return 'grpc_request';
  if (id.startsWith('ws-req')) return 'websocket_request';
  if (id.startsWith('socketio-req') || item.eventListeners !== undefined) return 'socketio_request';
  return item.method === undefined && /^\s*wss?:/i.test(asText(item.url)) ? 'websocket_request' : 'request';
}

function requestBody(item: Doc, kind: string): unknown {
  const body = isRecord(item.body) ? item.body : {};
  if (kind === 'websocket_request') return { mimeType: asText(body.mode), text: asText(body.value) };
  if (kind === 'grpc_request') return { mimeType: 'application/json', text: asText(body.text) };
  if (kind === 'socketio_request') return {};
  if (asText(body.mimeType).toLowerCase().includes('graphql')) {
    try {
      const parsed: unknown = JSON.parse(asText(body.text));
      if (isRecord(parsed)) return { mimeType: 'application/graphql', text: asText(parsed.query), variables: parsed.variables, operationName: asText(parsed.operationName) };
    } catch {
      return body;
    }
  }
  return body;
}

function socketIOFields(item: Doc): Partial<SavedRequest> {
  const body = isRecord(item.body) ? item.body : {};
  const args = asArray(body.args).filter(isRecord).map((arg): SIOArg => ({
    id: newRequestId(),
    content: asText(arg.value),
    bodyType: asText(arg.mode).includes('json') ? 'json' : 'text',
    encoding: 'base64',
  }));
  const events = asArray(item.eventListeners).filter(isRecord).filter(event => asText(event.eventName));
  return {
    sioEventName: asText(body.eventName),
    sioAck: body.ack === true,
    ...(args.length ? { sioArgs: args } : {}),
    ...(events.length ? { sioEvents: events.map(event => ({ ...mkRow(), key: asText(event.eventName), description: asText(event.desc), enabled: event.isOpen !== false })) } : {}),
  };
}

export function insomniaV5Environments(document: unknown, workspaceId: string, name: string): Environment[] {
  const base = isRecord(document) && isRecord(document.environments) ? convertDeep(document.environments) as Doc : null;
  if (!base) return [];
  const build = (source: Doc, label: string, parentId?: string): Environment => {
    const id = newEntityId('environment');
    return { id, workspaceId, name: label, filesystemName: filesystemNameFromName(label, id), values: dataRows(source), ...(parentId ? { parentId } : {}) };
  };
  const children = sortedChildren(base.subEnvironments);
  const baseRows = dataRows(base);
  if (!baseRows.length && !children.length) return [];
  if (!baseRows.length) return children.map(child => build(child, asText(child.name) || name));
  const baseName = asText(base.name);
  const parent = build(base, !baseName || /^base environment$/i.test(baseName) ? name : baseName);
  return [parent, ...children.map(child => build(child, asText(child.name) || name, parent.id))];
}

export function insomniaV5Name(document: unknown, fileName: string): string {
  return (isRecord(document) && asText(document.name).trim()) || fileName.replace(/\.(json|ya?ml)$/i, '') || 'Insomnia Import';
}

export function insomniaV5Bundle(document: unknown, workspaceId: string, fileName: string): ImportedCollectionBundle {
  if (!isRecord(document)) throw new Error('Expected an Insomnia export file');
  const source = convertDeep(document) as Doc;
  const name = insomniaV5Name(source, fileName);
  const resources: Doc[] = [{ _id: 'root', _type: 'workspace', name }];
  const originals: Array<{ item: Doc; kind: string }> = [];
  const folderPaths: string[][] = [];
  const folderDefaults: FolderDefaults[] = [];

  const visit = (items: unknown, parentId: string, path: string[]) => {
    for (const item of sortedChildren(items)) {
      const id = `item_${resources.length}`;
      const label = asText(item.name);
      if (Array.isArray(item.children) || (item.url === undefined && item.method === undefined)) {
        const next = [...path, label || 'Folder'];
        folderPaths.push(next);
        const defaults: FolderDefaults = { ...emptyFolderDefaults(next), headers: insomniaRows(item.headers), auth: authFor(item.authentication), ...scriptsOf(item) };
        if (folderDefaultsHaveContent(defaults)) folderDefaults.push(defaults);
        resources.push({ _id: id, _type: 'request_group', parentId, name: next.at(-1), environment: Object.fromEntries(flattenData(item.environment)) });
        visit(item.children, id, next);
        continue;
      }
      const kind = requestKind(item);
      const scripts = scriptsOf(item);
      originals.push({ item, kind });
      resources.push({
        ...item,
        _id: id,
        _type: kind,
        parentId,
        description: isRecord(item.meta) ? asText(item.meta.description) : '',
        body: requestBody(item, kind),
        preRequestScript: scripts.preRequestScriptJs,
        afterResponseScript: scripts.testScriptJs,
      });
    }
  };
  visit(source.collection, 'root', []);

  const collectionId = newEntityId('collection');
  const requests = insomniaRequestsFromResources({ resources }, collectionId, name).map((request, index): SavedRequest => {
    const { item, kind } = originals[index];
    const settings = isRecord(item.settings) ? item.settings : {};
    const cookies = isRecord(settings.cookies) ? settings.cookies : {};
    return {
      ...request,
      auth: authFor(item.authentication),
      settings: {
        ...request.settings,
        ...(settings.followRedirects === 'off' ? { followRedirects: false } : {}),
        ...(settings.encodeUrl === false ? { encodeUrlAutomatically: false } : {}),
        ...(cookies.send === false ? { disableCookieJar: true } : {}),
      },
      ...(kind === 'socketio_request' ? socketIOFields(item) : {}),
      ...(kind === 'grpc_request' ? { grpcMethod: request.grpcMethod?.replace(/^\//, '') } : {}),
    };
  });

  const auth = authFor(source.authentication);
  return {
    id: collectionId,
    name,
    description: isRecord(source.meta) ? asText(source.meta.description) : '',
    defaults: {
      ...emptyCollectionDefaults(),
      headers: insomniaRows(source.headers),
      auth: auth.type === 'inherit' ? { ...auth, type: 'none' } : auth,
      ...scriptsOf(source),
    },
    folderPaths,
    folderDefaults,
    requests,
    environments: insomniaV5Environments(document, workspaceId, name),
  };
}
