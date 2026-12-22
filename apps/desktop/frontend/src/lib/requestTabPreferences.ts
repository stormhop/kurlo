import type { RequestTab, RequestType, SavedRequest } from './types/models';
import type { RequestSection } from './stores/requestFiles.svelte';
import { requestTabIds } from './requestEditorTabs';

const REQUEST_TYPES: RequestType[] = ['http', 'graphql', 'ws', 'socketio', 'kafka', 'mqtt', 'nats', 'amqp', 'grpc', 'mcp', 'ai'];

function formTabs(protocol: RequestType, method = 'GET', mcpStdio = false, consuming = false): RequestTab[] {
  return requestTabIds({ requestType: protocol, method, consuming, mcpStdio }).filter((tab): tab is RequestTab => tab !== 'file');
}

const sections = new Set<string>(['file', ...REQUEST_TYPES.flatMap(type => formTabs(type)), ...formTabs('mcp', 'POST', true)]);
const volatilePreferences = new Map<string, RequestSection>();

function isSection(value: unknown): value is RequestSection {
  return typeof value === 'string' && sections.has(value);
}

function preferenceKey(root: string, workspaceId: string, requestId: string) {
  return 'kurlo.request-section.v1.' + JSON.stringify([root, workspaceId, requestId]);
}

export function requestSectionPreference(root: string, workspaceId: string, requestId: string): RequestSection | undefined {
  const key = preferenceKey(root, workspaceId, requestId);
  const fallback = volatilePreferences.get(key);
  if (fallback) return fallback;
  try {
    const value = localStorage.getItem(key);
    return isSection(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

export function saveRequestSectionPreference(root: string, workspaceId: string, requestId: string, section: RequestSection) {
  if (!workspaceId || !requestId) return;
  const key = preferenceKey(root, workspaceId, requestId);
  try {
    localStorage.setItem(key, section);
    volatilePreferences.delete(key);
  } catch {
    volatilePreferences.set(key, section);
  }
}

export function migrateRequestSectionPreferences(
  root: string,
  activeWorkspaceId: string,
  collections: { id: string; workspaceId: string }[],
  requests: Pick<SavedRequest, 'id' | 'collectionId' | 'requestTab'>[],
) {
  const workspaces = new Map(collections.map(item => [item.id, item.workspaceId]));
  for (const request of requests) {
    if (!request || !isSection(request.requestTab)) continue;
    const workspaceId = workspaces.get(request.collectionId) ?? activeWorkspaceId;
    if (!requestSectionPreference(root, workspaceId, request.id)) {
      saveRequestSectionPreference(root, workspaceId, request.id, request.requestTab);
    }
  }
}

export function resolveFormRequestTab(
  protocol: RequestType,
  method: string | undefined,
  preferred?: RequestSection,
  legacy?: RequestTab,
  mcpStdio = false,
  consuming = false,
): RequestTab {
  const tabs = formTabs(protocol, method?.toUpperCase() === 'SSE' ? 'SSE' : 'GET', mcpStdio, consuming);
  if (preferred && preferred !== 'file' && tabs.includes(preferred)) return preferred;
  if (legacy && tabs.includes(legacy)) return legacy;
  return protocol === 'graphql' ? 'query' : protocol === 'http' ? 'params' : 'body';
}
