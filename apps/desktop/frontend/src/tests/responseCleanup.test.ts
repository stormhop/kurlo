import { afterEach, describe, expect, it, vi } from 'vitest';
import { vm } from '../lib/stores/app.svelte';
import { makeCollection, normalizeSavedRequest } from '../lib/normalizers';
import { emptyHttpResponse } from '../lib/wire';

function seed() {
  vm.activeWorkspaceId = 'w-clean';
  vm.workspaces = [{ id: 'w-clean', name: 'Main' } as never];
  vm.collections = [{ ...makeCollection('w-clean', 'API'), id: 'c-clean' }, { ...makeCollection('w-clean', 'Other'), id: 'c-other' }];
  const make = (id: string, collectionId: string, folderPath: string[] = []) =>
    normalizeSavedRequest({ id, name: id, collectionId, folderPath, method: 'GET', url: `https://example.test/${id}` }, vm.collections, 'w-clean');
  vm.requests = [make('keep', 'c-clean'), make('gone', 'c-clean'), make('in-folder', 'c-clean', ['Old']), make('other-1', 'c-other')];
  vm.activeRequestId = 'keep';
  vm.openRequestIds = ['keep'];
  const body = { ...emptyHttpResponse(), body: 'x'.repeat(3_000_000) };
  const all = new Map(vm.requests.map(req => [req.id, body]));
  vm.responses = new Map(all);
  vm.previousResponses = new Map(all);
  vm.scriptResultsFilters = new Map(vm.requests.map(req => [req.id, `filter-${req.id}`]));
  vm.scriptResultsScrollTops = new Map(vm.requests.map((req, index) => [req.id, (index + 1) * 100]));
  vi.spyOn(vm, 'openConfirmDialog').mockResolvedValue(true);
  vi.spyOn(vm, 'persistRequestStore').mockResolvedValue(true);
  vi.spyOn(vm, 'guardWorkspaceWritable').mockReturnValue(true);
}

afterEach(() => vi.restoreAllMocks());

describe('responses of removed requests', () => {
  it('are dropped with the request, including the previous response', async () => {
    seed();
    await vm.deleteRequest('gone');
    expect([...vm.responses.keys()]).not.toContain('gone');
    expect([...vm.previousResponses.keys()]).not.toContain('gone');
    expect([...vm.previousResponses.keys()]).toContain('keep');
    expect([...vm.scriptResultsFilters.keys()]).not.toContain('gone');
    expect([...vm.scriptResultsScrollTops.keys()]).not.toContain('gone');
    expect(vm.scriptResultsFilter('keep')).toBe('filter-keep');
    expect(vm.scriptResultsScrollTop('keep')).toBe(100);
  });

  it('are dropped with a folder or a collection', async () => {
    seed();
    await vm.deleteFolder('c-clean', ['Old']);
    expect([...vm.previousResponses.keys()]).not.toContain('in-folder');
    expect([...vm.scriptResultsFilters.keys()]).not.toContain('in-folder');
    expect([...vm.scriptResultsScrollTops.keys()]).not.toContain('in-folder');
    await vm.deleteCollection('c-other');
    expect([...vm.responses.keys()].sort()).toEqual(['gone', 'keep']);
    expect([...vm.previousResponses.keys()].sort()).toEqual(['gone', 'keep']);
    expect([...vm.scriptResultsFilters.keys()].sort()).toEqual(['gone', 'keep']);
    expect([...vm.scriptResultsScrollTops.keys()].sort()).toEqual(['gone', 'keep']);
  });

  it('evicts oldest responses when exceeding cache memory budget and drops large bodies on tab close', async () => {
    seed();
    vm.responses = new Map();
    vm.previousResponses = new Map();
    const bigChunk = 'a'.repeat(12 * 1024 * 1024);
    for (let i = 0; i < 6; i += 1) {
      const id = `r-${i}`;
      vm.activeRequestId = id;
      vm.setActiveResponse({ ...emptyHttpResponse(), body: bigChunk, size: bigChunk.length }, id);
    }
    expect(vm.responses.size).toBeLessThanOrEqual(4);
    expect(vm.responses.has('r-5')).toBe(true);
    expect(vm.responses.has('r-0')).toBe(false);

    vm.activeRequestId = 'keep';
    vm.openRequestIds = ['keep', 'gone'];
    const large = { ...emptyHttpResponse(), body: 'x'.repeat(2 * 1024 * 1024), size: 2 * 1024 * 1024 };
    const small = { ...emptyHttpResponse(), body: 'ok', size: 2 };
    vm.responses = new Map([['keep', small], ['gone', large]]);
    vm.previousResponses = new Map([['keep', small], ['gone', small]]);
    vi.spyOn(vm, 'persistRequestStoreView').mockResolvedValue(true);
    await vm.closeRequestTab('gone', true);
    expect(vm.responses.has('gone')).toBe(false);
    expect(vm.previousResponses.has('gone')).toBe(false);
    expect(vm.responses.has('keep')).toBe(true);
  });
});
