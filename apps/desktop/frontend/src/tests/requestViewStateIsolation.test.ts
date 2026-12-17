import { afterEach, describe, expect, it, vi } from 'vitest';
import { vm } from '../lib/stores/app.svelte';
import { makeCollection, normalizeSavedRequest } from '../lib/normalizers';
import { defaultHttpResponseViewState } from '../lib/requestViewState';

function seedTwoRequests() {
  vm.activeWorkspaceId = 'w-iso';
  vm.workspaces = [{ id: 'w-iso', name: 'Main' } as never];
  vm.collections = [{ ...makeCollection('w-iso', 'API'), id: 'c-iso' }];
  const reqA = normalizeSavedRequest({ id: 'req-a', name: 'A', collectionId: 'c-iso', method: 'GET', url: 'https://example.test/a' }, vm.collections, 'w-iso');
  const reqB = normalizeSavedRequest({ id: 'req-b', name: 'B', collectionId: 'c-iso', method: 'GET', url: 'https://example.test/b' }, vm.collections, 'w-iso');
  vm.requests = [reqA, reqB];
  vm.httpResponseViewStates.clear();
  vm.aiPanelStates.clear();
  vm.grpcPanelStates.clear();
  vm.kafkaPanelStates.clear();
  vm.mcpPanelStates.clear();
  vm.streamPanelStates.clear();
  vm.requestTabScrollTops.clear();
  return { reqA, reqB };
}

afterEach(() => vi.restoreAllMocks());

describe('per-request view state isolation', () => {
  it('saves and restores response search, filter and page per request without leaking', () => {
    const { reqA, reqB } = seedTwoRequests();
    vm.fillRequestEditor(reqA);
    vm.responseSearchOpen = true;
    vm.responseSearch = 'needle';
    vm.responseFilterOpen = true;
    vm.responseFilter = '$.items[0]';
    vm.responseFilterQuery = '$.items[0]';
    vm.responseBodyPage = 3;

    vm.fillRequestEditor(reqB);
    expect(vm.responseSearchOpen).toBe(false);
    expect(vm.responseSearch).toBe('');
    expect(vm.responseFilterOpen).toBe(false);
    expect(vm.responseFilter).toBe('');
    expect(vm.responseFilterQuery).toBe('');
    expect(vm.responseBodyPage).toBe(0);

    vm.fillRequestEditor(reqA);
    expect(vm.responseSearchOpen).toBe(true);
    expect(vm.responseSearch).toBe('needle');
    expect(vm.responseFilterOpen).toBe(true);
    expect(vm.responseFilter).toBe('$.items[0]');
    expect(vm.responseBodyPage).toBe(3);
  });

  it('resets gRPC service discovery and MCP catalog state when switching requests', () => {
    const { reqA, reqB } = seedTwoRequests();
    vm.fillRequestEditor(reqA);
    vm.grpcServiceDefinition = { source: 'reflection', services: ['svc'], methods: [] };
    vm.grpcServiceStatus = 'Loaded 4 methods';
    vm.grpcServiceError = 'old grpc error';
    vm.mcpCatalog = { tools: [], resources: [], prompts: [], content: [], notifications: [], warnings: [] } as never;
    vm.mcpCatalogLoading = true;
    vm.mcpCatalogError = 'old mcp error';

    vm.fillRequestEditor(reqB);
    expect(vm.grpcServiceDefinition.source).toBe('');
    expect(vm.grpcServiceDefinition.services).toEqual([]);
    expect(vm.grpcServiceStatus).toBe('');
    expect(vm.grpcServiceError).toBe('');
    expect(vm.mcpCatalog).toBeNull();
    expect(vm.mcpCatalogLoading).toBe(false);
    expect(vm.mcpCatalogError).toBe('');
  });

  it('drops all per-request view states when forgetting deleted requests', () => {
    const { reqA, reqB } = seedTwoRequests();
    vm.httpResponseViewStates.set(reqA.id, defaultHttpResponseViewState());
    vm.httpResponseViewStates.set(reqB.id, defaultHttpResponseViewState());
    vm.aiPanelStates.set(reqA.id, { tab: 'chat', reply: 'draft', composerError: '', stickToBottom: true, chatScrollTop: 0, rawScrollTop: 0, testsScrollTop: 0, openThinking: [], rawOpen: [], rawExpanded: [] });
    vm.requestTabScrollTops.set(`${reqA.id}:headers`, 120);
    vm.requestTabScrollTops.set(`${reqB.id}:headers`, 80);

    vm.forgetRequestResponses([reqA.id]);
    expect(vm.httpResponseViewStates.has(reqA.id)).toBe(false);
    expect(vm.httpResponseViewStates.has(reqB.id)).toBe(true);
    expect(vm.aiPanelStates.has(reqA.id)).toBe(false);
    expect(vm.requestTabScrollTops.has(`${reqA.id}:headers`)).toBe(false);
    expect(vm.requestTabScrollTops.has(`${reqB.id}:headers`)).toBe(true);
  });
});
