import { describe, expect, it, vi } from 'vitest';
import { historyFeature } from '../lib/stores/features/history';
import { requestCrudFeature } from '../lib/stores/features/requestCrud';
import { requestPersistenceFeature } from '../lib/stores/features/requestPersistence';

type SaveDraft = { saving: boolean; dirty: boolean; save: () => Promise<boolean> };

function revealHost(overrides: Record<string, unknown> = {}) {
  const request = { id: 'deep', name: 'Deep', isDraft: false, collectionId: 'c1', folderPath: ['Orders', 'Refunds'] };
  return {
    requestsById: new Map([[request.id, request]]),
    collections: [{ id: 'c1', collapsed: true }, { id: 'c2', collapsed: true }],
    folderCollapseState: { 'c1:Orders': true, 'c1:Users': true } as Record<string, boolean>,
    folderCollapseKey: (collectionId: string, path: string[]) => `${collectionId}:${path.join('/')}`,
    scheduleRequestStorePersist: vi.fn(),
    sidebarReveal: { id: '' },
    ...overrides,
  };
}

describe('revealRequestInSidebar', () => {
  it('opens the collection and every folder above the request and leaves the rest closed', () => {
    const host = revealHost();
    requestCrudFeature.revealRequestInSidebar.call(host as never, 'deep');
    expect(host.collections).toEqual([{ id: 'c1', collapsed: false }, { id: 'c2', collapsed: true }]);
    expect(host.folderCollapseState).toEqual({ 'c1:Orders': false, 'c1:Orders/Refunds': false, 'c1:Users': true });
    expect(host.scheduleRequestStorePersist).toHaveBeenCalledOnce();
    expect(host.sidebarReveal).toEqual({ id: 'deep' });
  });

  it('writes nothing when the request is already visible', () => {
    const host = revealHost({
      collections: [{ id: 'c1', collapsed: false }],
      folderCollapseState: { 'c1:Orders/Refunds': false },
    });
    requestCrudFeature.revealRequestInSidebar.call(host as never, 'deep');
    expect(host.scheduleRequestStorePersist).not.toHaveBeenCalled();
    expect(host.sidebarReveal).toEqual({ id: 'deep' });
  });
});

describe('requestRuns', () => {
  it('lists only the runs of one request, newest first', () => {
    const now = Date.now();
    const host = {
      requestHistory: [
        { id: 'old', sourceRequestId: 'a', createdAt: now - 2000 },
        { id: 'other', sourceRequestId: 'b', createdAt: now - 1500 },
        { id: 'new', sourceRequestId: 'a', createdAt: now - 1000 },
        { id: 'expired', sourceRequestId: 'a', createdAt: now - 15 * 24 * 60 * 60 * 1000 },
        { id: 'unlinked', createdAt: now },
      ],
      pruneHistory: historyFeature.pruneHistory,
    };
    expect(historyFeature.requestRuns.call(host as never, 'a').map(entry => entry.id)).toEqual(['new', 'old']);
    expect(historyFeature.requestRuns.call(host as never, '')).toEqual([]);
  });

  it('keeps the five latest runs', () => {
    const now = Date.now();
    const host = {
      requestHistory: Array.from({ length: 8 }, (_, index) => ({ id: `run-${index}`, sourceRequestId: 'a', createdAt: now - index * 1000 })),
      pruneHistory: historyFeature.pruneHistory,
    };
    expect(historyFeature.requestRuns.call(host as never, 'a').map(entry => entry.id)).toEqual(['run-0', 'run-1', 'run-2', 'run-3', 'run-4']);
    expect(host.requestHistory).toHaveLength(8);
  });
});

describe('saveAllRequests', () => {
  function saveHost(overrides: Record<string, unknown> = {}) {
    return {
      autosave: false,
      collectionImportToast: '',
      dirtyRequestIds: new Set(['a', 'b']),
      requestFiles: { dirtyIds: [] as string[], entries: new Map<string, SaveDraft>() },
      guardWorkspaceWritable: () => true,
      persistActiveRequestNow: vi.fn(async () => {}),
      requestForEditing: (id: string) => ({ id, name: `Request ${id}`, method: 'GET', url: '' }),
      saveRequestById: vi.fn(async (_id: string) => true),
      openDraftRequests: () => [] as Array<{ id: string }>,
      draftWasEdited: () => true,
      draftTarget: (id: string) => id === 'placed' ? { collectionId: 'c1' } : undefined,
      saveDraftToCollection: vi.fn(async () => true),
      ...overrides,
    };
  }

  it('saves every changed request and keeps going after a failure', async () => {
    const host = saveHost({ saveRequestById: vi.fn(async (id: string) => id !== 'a') });
    expect(await requestPersistenceFeature.saveAllRequests.call(host as never)).toBe(false);
    expect(host.saveRequestById).toHaveBeenCalledTimes(2);
    expect(host.collectionImportToast).toBe('Saved 1 request. Could not save Request a');
  });

  it.each([
    [true, 'Saved 1 request'],
    [false, 'Could not save Request a'],
  ] as const)('reports an active autosave with disk result %s', async (ok, message) => {
    const current = { id: 'a', name: 'Request a' };
    const persistRequestStore = vi.fn(async () => ok);
    const host = saveHost({
      activeRequestId: current.id,
      autosave: true,
      requests: [current],
      snapshotActiveRequest: () => current,
      requestDiffersFromStored: () => true,
      persistActiveRequestNow: requestPersistenceFeature.persistActiveRequestNow,
      persistRequestStore,
      setSaveStatus: vi.fn(),
      removeDirtyRequest: vi.fn(),
      updateRequestDirtyState: vi.fn(),
    });
    const result = await requestPersistenceFeature.saveAllRequests.call(host as never);
    expect(persistRequestStore).toHaveBeenCalledOnce();
    expect({ result, message: host.collectionImportToast }).toEqual({ result: ok, message });
  });

  it('saves YAML edits while autosave is on', async () => {
    const file: SaveDraft = { saving: false, dirty: true, save: vi.fn(async () => { file.dirty = false; return true; }) };
    const host = saveHost({ autosave: true, dirtyRequestIds: new Set(), requestFiles: { dirtyIds: ['a'], entries: new Map([['a', file]]) } });
    expect(await requestPersistenceFeature.saveAllRequests.call(host as never)).toBe(true);
    expect(file.save).toHaveBeenCalledOnce();
    expect(host.collectionImportToast).toBe('Saved 1 request');
  });

  it('saves new requests that have a place and names the ones that do not', async () => {
    const host = saveHost({ dirtyRequestIds: new Set(), openDraftRequests: () => [{ id: 'placed' }, { id: 'loose' }] });
    await requestPersistenceFeature.saveAllRequests.call(host as never);
    expect(host.saveDraftToCollection).toHaveBeenCalledExactlyOnceWith('placed', 'Cancel');
    expect(host.collectionImportToast).toBe('Saved 1 request. 1 new request needs a collection: save it from the tab');
  });

  it('says so when nothing is unsaved', async () => {
    const host = saveHost({ dirtyRequestIds: new Set() });
    expect(await requestPersistenceFeature.saveAllRequests.call(host as never)).toBe(true);
    expect(host.collectionImportToast).toBe('No unsaved requests');
  });
});
