import type { SavedRequest } from './types/models';
import { assertionsWithoutUiIds } from './assertions';
import { queryForEditor } from './queryParams';
import { cloneRowsForStore } from './utils';
import { parseGraphQLPayload, serializeGraphQLPayload } from './graphql';

export type ManualRequestSnapshotState = {
  dirtyRequestIds: Set<string>;
  unsavedRequestSnapshots: Map<string, SavedRequest>;
};

function rowsWithoutUiIds(rows: SavedRequest['params'] | undefined) {
  return (rows ?? []).map(({ id, ...row }) => row);
}

function socketIoArgsWithoutUiIds(args: SavedRequest['sioArgs'] | undefined) {
  return (args ?? []).map(({ id, ...arg }) => arg);
}

function comparableBodyContent(req: SavedRequest) {
  const body = req.bodyContent ?? '';
  if (req.requestType !== 'graphql') return body;
  return serializeGraphQLPayload(parseGraphQLPayload(body));
}

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`).join(',')}}`;
}

export function requestDirtyFingerprint(req: SavedRequest) {
  const {
    requestTab,
    collection,
    params,
    pathParams,
    vars,
    postResponseVars,
    headers,
    formRows,
    bodyVariants,
    sioEvents,
    sioArgs,
    savedMessages,
    assertions,
    isDraft,
    examples,
    exampleCount,
    mcpTransport,
    mcpCommand,
    mcpEnv,
    ...stable
  } = req;
  const editorQuery = req.requestType === 'grpc'
    ? { url: req.url ?? '', params: req.params ?? [] }
    : queryForEditor(req.url ?? '', req.params ?? []);
  return stableStringify({
    ...stable,
    bodyContent: comparableBodyContent(req),
    url: editorQuery.url,
    examples: examples?.length ? examples : undefined,
    isDraft: Boolean(isDraft),
    params: rowsWithoutUiIds(cloneRowsForStore(editorQuery.params)),
    pathParams: pathParams?.length ? rowsWithoutUiIds(pathParams) : undefined,
    vars: vars?.length ? rowsWithoutUiIds(vars) : undefined,
    postResponseVars: postResponseVars?.length ? rowsWithoutUiIds(postResponseVars) : undefined,
    headers: rowsWithoutUiIds(headers),
    formRows: rowsWithoutUiIds(formRows),
    bodyVariants: bodyVariants?.length ? bodyVariants.map(body => ({ ...body, formRows: rowsWithoutUiIds(body.formRows) })).sort((a, b) => a.name.localeCompare(b.name)) : undefined,
    sioEvents: rowsWithoutUiIds(sioEvents),
    sioArgs: socketIoArgsWithoutUiIds(sioArgs),
    savedMessages: savedMessages?.length ? savedMessages : undefined,
    assertions: assertionsWithoutUiIds(assertions).length ? assertionsWithoutUiIds(assertions) : undefined,
    mcpTransport: mcpTransport || undefined,
    mcpCommand: mcpCommand || undefined,
    mcpEnv: cloneRowsForStore(mcpEnv ?? []).length ? rowsWithoutUiIds(cloneRowsForStore(mcpEnv ?? [])) : undefined,
  });
}

export function cloneSavedRequestSnapshot(req: SavedRequest): SavedRequest {
  return JSON.parse(JSON.stringify(req)) as SavedRequest;
}

export function requestDiffersFromSavedSnapshot(req: SavedRequest, saved: SavedRequest | undefined) {
  if (!saved) return true;
  if (req === saved) return false;
  if (req.method !== saved.method) return true;
  if (req.bodyType !== saved.bodyType) return true;
  if (req.bodyContent !== saved.bodyContent && (req.requestType !== saved.requestType || comparableBodyContent(req) !== comparableBodyContent(saved))) return true;
  if (req.bodyFilePath !== saved.bodyFilePath) return true;
  if (req.name !== saved.name) return true;
  if ((req.headers?.length ?? 0) !== (saved.headers?.length ?? 0)) return true;
  if ((req.formRows?.length ?? 0) !== (saved.formRows?.length ?? 0)) return true;
  return requestDirtyFingerprint(req) !== requestDirtyFingerprint(saved);
}

export function requestForEditingSnapshot(
  id: string,
  requests: SavedRequest[],
  unsavedRequestSnapshots: Map<string, SavedRequest>,
) {
  return unsavedRequestSnapshots.get(id) ?? requests.find(request => request.id === id);
}

export function updateManualRequestSnapshot(
  id: string,
  current: SavedRequest | undefined,
  savedRequestSnapshots: Map<string, SavedRequest>,
  dirtyRequestIds: Set<string>,
  unsavedRequestSnapshots: Map<string, SavedRequest>,
  clear = false,
): ManualRequestSnapshotState {
  const nextDirty = new Set(dirtyRequestIds);
  const nextUnsaved = new Map(unsavedRequestSnapshots);
  if (clear || !current || current.isDraft) {
    nextDirty.delete(id);
    nextUnsaved.delete(id);
    return { dirtyRequestIds: nextDirty, unsavedRequestSnapshots: nextUnsaved };
  }
  if (requestDiffersFromSavedSnapshot(current, savedRequestSnapshots.get(id))) {
    nextDirty.add(id);
    nextUnsaved.set(id, cloneSavedRequestSnapshot(current));
  } else {
    nextDirty.delete(id);
    nextUnsaved.delete(id);
  }
  return { dirtyRequestIds: nextDirty, unsavedRequestSnapshots: nextUnsaved };
}
