import { collectionIcons } from '../../collectionIcons.svelte';
import { examplesOnDisk, markExamplesOnDisk } from '../../examplesOnDisk';
import { noteSavedWorkspacePaths } from './git';
import { loadRequestStore, saveRequestStore, saveRequestStoreDelta, saveRequestStoreView } from '../../backend';
import { normalizeSavedRequest } from '../../normalizers';
import type {
  Collection,
  Environment,
  KVRow,
  OAuth2ProfileTokens,
  PersistRequestStore,
  RequestHistoryEntry,
  RequestStore,
  SavedRequest,
  Workspace,
} from '../../types/models';
import { cloneRowsForStore, requestTabLabel } from '../../utils';
import type { CookieJarEntry } from '../../backend';
import type { SaveRequestStoreResult } from '../../wire';
import { keptOAuth2Tokens } from '../../oauth2Profiles';
import type { CollectionRunRecord } from '../../collectionRuns';

const saveFailures = new WeakMap<object, number>();
type StoreSnapshot = { epoch: number; top: string; view: string; requests: SavedRequest[] };
type QueuedStorePayload = StoreSnapshot & { result: Promise<boolean> };
type ConfirmedStore = { epoch: number; revision: number; structure: string; order: string; byId: Map<string, SavedRequest> };
const queuedStorePayloads = new WeakMap<object, QueuedStorePayload>();
const confirmedStores = new WeakMap<object, ConfirmedStore>();

function requestContentKey(req: SavedRequest, saved: Map<string, SavedRequest>) {
  return JSON.stringify(withoutSavedExamples([req], saved)[0]);
}

function withoutSavedExamples(requests: SavedRequest[], saved: Map<string, SavedRequest>) {
  return requests.map(req => {
    const { exampleCount: _count, ...counted } = req;
    if (!('examples' in counted)) return counted;
    const snapshot = saved.get(req.id);
    if (!snapshot || !('examples' in snapshot)) return counted;
    if (snapshot.examples !== counted.examples && JSON.stringify(snapshot.examples) !== JSON.stringify(counted.examples)) return counted;
    const { examples: _examples, ...rest } = counted;
    return rest;
  });
}

function withoutExamplesOnDisk(requests: SavedRequest[]) {
  return requests.map(req => {
    if (!req.examples || !examplesOnDisk(req.examples)) return req;
    const { examples, ...rest } = req;
    return { ...rest, exampleCount: examples.length };
  });
}

function storeSnapshot(payload: RequestStore, epoch: number): StoreSnapshot {
  const { activeId, openIds, requests, ...content } = payload;
  return { epoch, top: JSON.stringify(content), view: JSON.stringify([activeId, openIds]), requests };
}

function sameStoreContent(left: StoreSnapshot, right: StoreSnapshot, saved: Map<string, SavedRequest>) {
  if (left.epoch !== right.epoch || left.top !== right.top || left.requests.length !== right.requests.length) return false;
  return left.requests.every((req, index) => {
    const other = right.requests[index];
    return req === other || (req.id === other.id && requestContentKey(req, saved) === requestContentKey(other, saved));
  });
}

function storeStructure(payload: RequestStore) {
  return JSON.stringify([payload.workspaces, payload.collections, (payload.environments ?? []).map(environment => environment.id)]);
}

function requestOrder(requests: SavedRequest[]) {
  return requests.map(req => req.id).join('\n');
}

function confirmStore(host: object, epoch: number, revision: number | undefined, payload: RequestStore) {
  if (!revision) {
    confirmedStores.delete(host);
    return;
  }
  confirmedStores.set(host, {
    epoch,
    revision,
    structure: storeStructure(payload),
    order: requestOrder(payload.requests),
    byId: new Map(payload.requests.map(req => [req.id, req])),
  });
}

function storeDeltaPayload(confirmed: ConfirmedStore, payload: RequestStore, saved: Map<string, SavedRequest>) {
  if (confirmed.order !== requestOrder(payload.requests) || confirmed.structure !== storeStructure(payload)) return null;
  const changed = payload.requests.filter(req => {
    const previous = confirmed.byId.get(req.id);
    return previous !== req && (!previous || requestContentKey(previous, saved) !== requestContentKey(req, saved));
  });
  const { requests, ...store } = payload;
  return JSON.stringify({ base: confirmed.revision, store, requestIds: requests.map(req => req.id), requests: withoutExamplesOnDisk(changed) });
}

export function rememberSavedRequestFile(host: object, request: SavedRequest) {
  const previous = queuedStorePayloads.get(host);
  if (previous) {
    queuedStorePayloads.set(host, {
      ...previous,
      requests: previous.requests.map(saved => saved.id === request.id ? request : saved),
    });
  }
  confirmedStores.delete(host);
}

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

type OnRequestWrite = (request: SavedRequest, ok: boolean) => void;

type RequestPersistenceHost = {
  requestFiles: import('../requestFiles.svelte').RequestFiles;
  starredRequestIds: Set<string>;
  activeEnvironmentId: string;
  workspaceEnvironments?: Record<string, string>;
  activeRequestId: string;
  activeWorkspaceId: string;
  applyingSavedRequest: boolean;
  autosave: boolean;
  collectionImportToast: string;
  collections: Collection[];
  cookies: CookieJarEntry[];
  dirtyRecomputeTimer: ReturnType<typeof setTimeout> | null;
  dirtyRequestIds: Set<string>;
  draftRequestIds: Set<string>;
  environments: Environment[];
  globalVariables: KVRow[];
  externalWorkspaceChangePending: boolean;
  folderCollapseState: Record<string, boolean>;
  openRequestIds: string[];
  previewRequestId: string;
  keepRequestTab: (id: string) => void;
  persistTimer: ReturnType<typeof setTimeout> | null;
  autosaveDelayMs: number;
  requestHistory: RequestHistoryEntry[];
  requestStoreLoaded: boolean;
  requestStorePersistEpoch: number;
  requestStorePersistQueue: Promise<unknown>;
  requestStorePersistTimer: ReturnType<typeof setTimeout> | null;
  requests: SavedRequest[];
  saveStatus: SaveStatus;
  saveStatusTimer: ReturnType<typeof setTimeout> | null;
  savedRequestSnapshots: Map<string, SavedRequest>;
  workspaceBlocked: boolean;
  workspaceCookies: Record<string, CookieJarEntry[]>;
  collectionLastRuns: Record<string, CollectionRunRecord>;
  oauth2ProfileTokens: OAuth2ProfileTokens;
  workspacePersistTimer: ReturnType<typeof setTimeout> | null;
  workspaces: Workspace[];
  applySavedRequest: (request: SavedRequest) => void;
  captureActiveWorkspaceCookies: (workspaceId?: string) => Promise<void>;
  guardWorkspaceWritable: (action?: string) => boolean;
  persistActiveRequestNow: (forceDisk?: boolean, onWrite?: OnRequestWrite) => Promise<void>;
  persistRequestStore: PersistRequestStore;
  persistRequestStoreView: (activeId?: string, openIds?: string[], workspaceId?: string) => Promise<boolean>;
  writeRequestStoreView: (activeId?: string, openIds?: string[], workspaceId?: string) => Promise<SaveRequestStoreResult | null | false>;
  persistWorkspaceNow: () => Promise<boolean>;
  pruneHistory: (history: RequestHistoryEntry[]) => RequestHistoryEntry[];
  recordSavedRequestSnapshots: (requestsForStore: SavedRequest[]) => void;
  refreshPendingExternalWorkspaceChangeIfClean: () => Promise<boolean>;
  removeDirtyRequest: (id: string) => void;
  requestStorePayload: (
    nextRequests?: SavedRequest[],
    activeId?: string,
    nextOpenIds?: string[],
    nextWorkspaces?: Workspace[],
    nextCollections?: Collection[],
    workspaceId?: string,
    nextHistory?: RequestHistoryEntry[],
    nextEnvironments?: Environment[],
    nextActiveEnvId?: string,
  ) => RequestStore;
  requestDiffersFromStored: (req: SavedRequest) => boolean;
  requestForEditing: (id: string) => SavedRequest | undefined;
  requestsForStore: (nextRequests: SavedRequest[]) => SavedRequest[];
  environmentsForStore: (environments: Environment[]) => Environment[];
  globalsForStore: () => KVRow[];
  savedRequestSnapshot: (req: SavedRequest) => SavedRequest;
  savedRequestSnapshotFromStore: (id: string) => Promise<SavedRequest | null>;
  discardRequestChanges: (id: string) => Promise<boolean>;
  saveDraftToCollection: (draftId: string, cancelLabel?: string) => Promise<string | false | null | boolean>;
  saveRequestById: (id: string) => Promise<boolean>;
  openDraftRequests: () => SavedRequest[];
  draftWasEdited: (draft: SavedRequest) => boolean;
  draftTarget: (draftId: string) => unknown;
  scheduleGitStatusRefreshAfterPersist: () => void;
  setSaveStatus: (status: SaveStatus) => void;
  showExternalWorkspacePendingToast: (action?: string) => void;
  showWorkspaceBlockedToast: (action?: string, workspaceId?: string) => void;
  snapshotActiveRequest: (options?: { forPersistence?: boolean }) => SavedRequest;
  updateRequestDirtyState: (id: string, req?: SavedRequest) => void;
};

function cloneCookies(cookies: CookieJarEntry[]) {
  return cookies.map(cookie => ({ ...cookie }));
}

export const requestPersistenceFeature = {
  get hasUnsavedRequestWork(): boolean {
    const host = this as unknown as RequestPersistenceHost;
    return !host.autosave || host.requestFiles.dirtyIds.length > 0 || host.openDraftRequests().some(draft => host.draftWasEdited(draft));
  },


  setSaveStatus(this: RequestPersistenceHost, status: SaveStatus) {
    this.saveStatus = status;
    if (this.saveStatusTimer) {
      clearTimeout(this.saveStatusTimer);
      this.saveStatusTimer = null;
    }
    if (status === 'saved' || status === 'error') {
      const hold = status === 'error' ? 4000 : 1500;
      this.saveStatusTimer = setTimeout(() => {
        this.saveStatus = 'idle';
        this.saveStatusTimer = null;
      }, hold);
    }
  },

  flushPendingPersist(this: RequestPersistenceHost) {
    if (this.dirtyRecomputeTimer) {
      clearTimeout(this.dirtyRecomputeTimer);
      this.dirtyRecomputeTimer = null;
      if (!this.autosave && this.activeRequestId && !this.applyingSavedRequest) {
        this.updateRequestDirtyState(this.activeRequestId, this.snapshotActiveRequest({ forPersistence: true }));
      }
    }
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
      void this.persistActiveRequestNow(true);
    }
  },

  requestStorePayload(
    this: RequestPersistenceHost,
    nextRequests = this.requests,
    activeId = this.activeRequestId,
    nextOpenIds = this.openRequestIds,
    nextWorkspaces = this.workspaces,
    nextCollections = this.collections,
    workspaceId = this.activeWorkspaceId,
    nextHistory = this.requestHistory,
    nextEnvironments = this.environments,
    nextActiveEnvId = this.activeEnvironmentId,
  ): RequestStore {
    const storeWorkspaces = nextWorkspaces.filter(workspace => !workspace.isInvalid);
    const storeWorkspaceIds = new Set(storeWorkspaces.map(workspace => workspace.id));
    const storeCollections = nextCollections.filter(collection => !collection.isInvalid && storeWorkspaceIds.has(collection.workspaceId));
    const storeCollectionIds = new Set(storeCollections.map(collection => collection.id));
    const storeRequests = nextRequests.filter(request => !request.isInvalid && storeCollectionIds.has(request.collectionId));
    const storeRequestIds = new Set(storeRequests.map(request => request.id));
    const storeEnvironments = this.environmentsForStore(nextEnvironments).filter(environment => storeWorkspaceIds.has(environment.workspaceId));
    const storeWorkspaceId = storeWorkspaceIds.has(workspaceId) ? workspaceId : storeWorkspaces[0]?.id ?? '';
    const storeActiveId = storeRequestIds.has(activeId) ? activeId : '';
    const storeOpenIds = nextOpenIds.filter(id => storeRequestIds.has(id));
    const storeActiveEnvId = storeEnvironments.some(environment => environment.id === nextActiveEnvId && environment.workspaceId === storeWorkspaceId) ? nextActiveEnvId : '';
    const workspaceCookies = {
      ...this.workspaceCookies,
      ...(storeWorkspaceId ? { [storeWorkspaceId]: cloneCookies(this.cookies) } : {}),
    };
    const storeWorkspaceCookies = Object.fromEntries(
      Object.entries(workspaceCookies)
        .filter(([workspaceId]) => storeWorkspaceIds.has(workspaceId))
        .map(([workspaceId, cookies]) => [workspaceId, cloneCookies(cookies)]),
    );
    return {
      version: 2,
      activeId: storeActiveId,
      activeWorkspaceId: storeWorkspaceId,
      activeEnvironmentId: storeActiveEnvId,
      workspaceEnvironments: Object.fromEntries(
        Object.entries({ ...this.workspaceEnvironments, [storeWorkspaceId]: storeActiveEnvId })
          .filter(([id, environmentId]) => storeEnvironments.some(environment => environment.id === environmentId && environment.workspaceId === id)),
      ),
      openIds: storeOpenIds,
      folderCollapsed: this.folderCollapseState,
      starredRequestIds: [...this.starredRequestIds].filter(id => nextRequests.some(request => request.id === id && !request.isDraft)),
      workspaces: storeWorkspaces,
      collections: storeCollections,
      environments: storeEnvironments.map(e => ({ ...e, values: cloneRowsForStore(e.values) })),
      requests: storeRequests,
      history: this.pruneHistory(nextHistory),
      globals: cloneRowsForStore(this.globalsForStore()),
      workspaceCookies: storeWorkspaceCookies,
      oauth2Tokens: keptOAuth2Tokens(this.oauth2ProfileTokens, new Set(storeWorkspaces.flatMap(workspace => (workspace.oauth2Profiles ?? []).map(profile => profile.id))), new Set(storeEnvironments.map(environment => environment.id))),
      collectionRuns: Object.fromEntries(
        Object.entries(this.collectionLastRuns).filter(([collectionId]) => storeCollections.some(collection => collection.id === collectionId)),
      ),
    };
  },

  async persistRequestStore(
    this: RequestPersistenceHost,
    nextRequests = this.requests,
    activeId = this.activeRequestId,
    nextOpenIds = this.openRequestIds,
    nextWorkspaces = this.workspaces,
    nextCollections = this.collections,
    workspaceId = this.activeWorkspaceId,
    nextHistory = this.requestHistory,
    nextEnvironments = this.environments,
    nextActiveEnvId = this.activeEnvironmentId,
  ) {
    if (this.requestFiles?.pendingWrite) {
      const epoch = this.requestStorePersistEpoch;
      nextRequests = await this.requestFiles.afterWrites(nextRequests);
      if (epoch !== this.requestStorePersistEpoch) return false;
    }
    if (!this.requestStoreLoaded) return false;
    if (this.externalWorkspaceChangePending) {
      if (await this.refreshPendingExternalWorkspaceChangeIfClean()) return true;
      this.showExternalWorkspacePendingToast('Saving');
      return false;
    }
    if (this.workspaceBlocked) {
      this.showWorkspaceBlockedToast('Saving');
      return false;
    }
    const storeRequests = this.requestsForStore(nextRequests);
    const payload = this.requestStorePayload(storeRequests, activeId, nextOpenIds, nextWorkspaces, nextCollections, workspaceId, nextHistory, nextEnvironments, nextActiveEnvId);
    const persistEpoch = this.requestStorePersistEpoch;
    const snapshot = storeSnapshot(payload, persistEpoch);
    const saveFolderIcons = collectionIcons.pendingFolderWrite();
    const queued = queuedStorePayloads.get(this);
    if (queued && sameStoreContent(queued, snapshot, this.savedRequestSnapshots)) {
      const queuedSaved = await queued.result;
      if (persistEpoch !== this.requestStorePersistEpoch) return false;
      const current = queuedStorePayloads.get(this);
      if (queuedSaved && current !== queued) return current ? await current.result : false;
      if (queuedSaved && current === queued) {
        let viewSaved = queued.view === snapshot.view;
        if (!viewSaved) {
          const written = await this.writeRequestStoreView(activeId, nextOpenIds, workspaceId);
          if (written === false) return false;
          viewSaved = Boolean(written?.ok);
          if (viewSaved) queued.view = snapshot.view;
        }
        if (viewSaved) {
          saveFolderIcons?.();
          this.recordSavedRequestSnapshots(storeRequests);
          return true;
        }
      }
    }
    const frozen: RequestStore = JSON.parse(JSON.stringify({ ...payload, requests: [] }));
    frozen.requests = payload.requests;
    const persistJob = this.requestStorePersistQueue.then(async () => {
      if (persistEpoch !== this.requestStorePersistEpoch) return false;
      const confirmed = confirmedStores.get(this);
      const delta = confirmed && confirmed.epoch === persistEpoch ? storeDeltaPayload(confirmed, frozen, this.savedRequestSnapshots) : null;
      if (delta) {
        const result = await saveRequestStoreDelta(delta);
        if (result.ok) {
          noteSavedWorkspacePaths(this, result.delta ? result.written ?? [] : null);
          confirmStore(this, persistEpoch, result.revision, frozen);
          return true;
        }
        if (!result.needFull) {
          confirmedStores.delete(this);
          throw new Error(result.error || 'request store save failed');
        }
      }
      confirmedStores.delete(this);
      const saved = await saveRequestStore(JSON.stringify({ ...frozen, requests: withoutExamplesOnDisk(frozen.requests) }));
      if (!saved.ok) throw new Error(saved.error || 'request store save failed');
      noteSavedWorkspacePaths(this, null);
      confirmStore(this, persistEpoch, saved.revision, frozen);
      return saved.ok;
    });
    const entry: QueuedStorePayload = { ...snapshot, result: persistJob.then(saved => saved, () => false) };
    queuedStorePayloads.set(this, entry);
    void entry.result.then(saved => {
      if (!saved && queuedStorePayloads.get(this) === entry) queuedStorePayloads.delete(this);
    });
    this.requestStorePersistQueue = persistJob.catch(() => {
      this.collectionImportToast = 'Warning: changes could not be saved';
      setTimeout(() => (this.collectionImportToast = ''), 5000);
    });
    try {
      const saved = await persistJob;
      if (saved && persistEpoch === this.requestStorePersistEpoch) {
        saveFolderIcons?.();
        saveFailures.delete(this);
        for (const request of payload.requests) markExamplesOnDisk(request.examples);
        this.recordSavedRequestSnapshots(storeRequests);
        this.scheduleGitStatusRefreshAfterPersist();
        return true;
      }
      return false;
    } catch (err) {
      saveFailures.set(this, Math.min(6, (saveFailures.get(this) ?? 0) + 1));
      const message = err instanceof Error ? err.message.trim() : String(err || '').trim();
      const detail = message && message !== 'request store save failed' ? ` — ${message.slice(0, 180)}` : ' — check disk space or permissions';
      this.collectionImportToast = `Warning: changes could not be saved${detail}`;
      setTimeout(() => (this.collectionImportToast = ''), 5000);
      return false;
    }
  },

  rememberLoadedRequestStore(this: RequestPersistenceHost, revision?: number) {
    const payload = this.requestStorePayload(this.requestsForStore(this.requests));
    queuedStorePayloads.set(this, { ...storeSnapshot(payload, this.requestStorePersistEpoch), result: Promise.resolve(true) });
    confirmStore(this, this.requestStorePersistEpoch, revision, payload);
  },

  async writeRequestStoreView(
    this: RequestPersistenceHost,
    activeId = this.activeRequestId,
    nextOpenIds = this.openRequestIds,
    workspaceId = this.activeWorkspaceId,
  ) {
    const storeWorkspaceIds = new Set(this.workspaces.filter(workspace => !workspace.isInvalid).map(workspace => workspace.id));
    const storeCollectionIds = new Set(this.collections.filter(collection => !collection.isInvalid && storeWorkspaceIds.has(collection.workspaceId)).map(collection => collection.id));
    const storeRequestIds = new Set(this.requests.filter(request => !request.isInvalid && storeCollectionIds.has(request.collectionId)).map(request => request.id));
    const view = {
      activeId: storeRequestIds.has(activeId) ? activeId : '',
      activeWorkspaceId: storeWorkspaceIds.has(workspaceId) ? workspaceId : this.workspaces.find(workspace => storeWorkspaceIds.has(workspace.id))?.id ?? '',
      openIds: nextOpenIds.filter(id => storeRequestIds.has(id)),
    };
    const persistEpoch = this.requestStorePersistEpoch;
    const viewJob = this.requestStorePersistQueue.then(async () => {
      if (persistEpoch !== this.requestStorePersistEpoch) return false;
      return await saveRequestStoreView(view);
    });
    this.requestStorePersistQueue = viewJob.catch(() => undefined);
    try {
      return await viewJob;
    } catch {
      return { ok: false, error: '' };
    }
  },

  async persistRequestStoreView(
    this: RequestPersistenceHost,
    activeId = this.activeRequestId,
    nextOpenIds = this.openRequestIds,
    workspaceId = this.activeWorkspaceId,
  ) {
    const saved = await this.writeRequestStoreView(activeId, nextOpenIds, workspaceId);
    if (saved === null) return await this.persistRequestStore(this.requests, activeId, nextOpenIds);
    if (saved === false) return false;
    return saved.ok || await this.persistRequestStore(this.requests, activeId, nextOpenIds);
  },

  scheduleRequestStorePersist(this: RequestPersistenceHost, delay = 160) {
    if (this.workspaceBlocked) return;
    if (this.requestStorePersistTimer) clearTimeout(this.requestStorePersistTimer);
    this.requestStorePersistTimer = setTimeout(() => {
      this.requestStorePersistTimer = null;
      void this.persistRequestStore();
    }, delay);
  },

  async persistActiveRequestNow(this: RequestPersistenceHost, forceDisk = false, onWrite?: OnRequestWrite) {
    if (this.workspaceBlocked) return;
    if (forceDisk && this.workspacePersistTimer) await this.persistWorkspaceNow();
    if (forceDisk) await this.captureActiveWorkspaceCookies();
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    if (!this.activeRequestId) {
      if (forceDisk) await this.persistRequestStore();
      return;
    }
    const id = this.activeRequestId;
    const current = this.snapshotActiveRequest({ forPersistence: true });
    if (this.previewRequestId === id && this.requestDiffersFromStored(current)) this.keepRequestTab(id);
    const idx = this.requests.findIndex(r => r.id === id);
    if (!this.autosave && !forceDisk) {
      if (current.isDraft || this.draftRequestIds.has(id)) {
        this.requests = idx >= 0 ? this.requests.map(r => r.id === id ? current : r) : [...this.requests, current];
        return;
      }
      this.updateRequestDirtyState(id, current);
      return;
    }
    if (this.autosave || forceDisk) {
      if (!this.requestDiffersFromStored(current)) {
        if (forceDisk) {
          const ok = await this.persistRequestStore(this.requests, id);
          if (ok) this.removeDirtyRequest(id);
        }
        return;
      }
      const next = idx >= 0 ? this.requests.map(r => r.id === id ? current : r) : [...this.requests, current];
      this.requests = next;
      const showStatus = this.autosave && !forceDisk;
      if (showStatus) this.setSaveStatus('saving');
      const ok = await this.persistRequestStore(next, id);
      if (ok) this.removeDirtyRequest(id);
      else this.updateRequestDirtyState(id, current);
      if (showStatus) this.setSaveStatus(ok ? 'saved' : 'error');
      if (!current.isDraft) onWrite?.(current, ok);
    }
  },

  async saveActiveRequest(this: RequestPersistenceHost): Promise<boolean> {
    if (!this.guardWorkspaceWritable('Saving')) return false;
    const id = this.activeRequestId;
    if (!id) return false;
    const req = this.requestForEditing(id);
    if (req?.isDraft || this.draftRequestIds.has(id)) {
      await this.persistActiveRequestNow();
      await this.saveDraftToCollection(id, 'Cancel');
      return !this.draftRequestIds.has(id);
    }
    return await this.saveRequestById(id);
  },

  async saveRequestById(this: RequestPersistenceHost, id: string) {
    if (!this.guardWorkspaceWritable('Saving')) return false;
    if (id === this.activeRequestId && this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    const current = id === this.activeRequestId ? this.snapshotActiveRequest() : this.requestForEditing(id);
    if (!current || current.isDraft) return false;
    if (this.previewRequestId === id && this.requestDiffersFromStored(current)) this.keepRequestTab(id);
    const updatedRequests = this.requests.map(r => r.id === id ? current : r);
    this.requests = updatedRequests;
    this.removeDirtyRequest(id);
    const ok = await this.persistRequestStore(updatedRequests, this.activeRequestId);
    if (ok) {
      this.savedRequestSnapshots.set(id, this.savedRequestSnapshot(current));
    } else {
      this.updateRequestDirtyState(id, current);
    }
    return ok;
  },

  async saveAllRequests(this: RequestPersistenceHost) {
    if (!this.guardWorkspaceWritable('Saving')) return false;
    let saved = 0;
    const failed: string[] = [];
    const settle = (request: SavedRequest | undefined, ok: boolean) => {
      if (ok) saved += 1;
      else if (request) failed.push(requestTabLabel(request));
    };
    await this.persistActiveRequestNow(false, settle);
    if (!this.autosave) {
      for (const id of [...this.dirtyRequestIds]) settle(this.requestForEditing(id), await this.saveRequestById(id));
    }
    for (const id of this.requestFiles.dirtyIds) {
      const draft = this.requestFiles.entries.get(id);
      if (!draft) continue;
      if (draft.saving) await draft.save();
      if (draft.dirty) await draft.save();
      settle(this.requestForEditing(id), !draft.dirty);
    }
    let unplaced = 0;
    for (const draft of this.openDraftRequests()) {
      if (!this.draftWasEdited(draft)) continue;
      if (!this.draftTarget(draft.id)) unplaced += 1;
      else settle(draft, await this.saveDraftToCollection(draft.id, 'Cancel') === true);
    }
    const parts = saved ? [`Saved ${saved} ${saved === 1 ? 'request' : 'requests'}`] : [];
    if (failed.length) parts.push(`Could not save ${failed.join(', ')}`);
    if (unplaced) parts.push(`${unplaced} new ${unplaced === 1 ? 'request needs' : 'requests need'} a collection: save ${unplaced === 1 ? 'it' : 'them'} from the tab`);
    const toast = parts.join('. ') || 'No unsaved requests';
    this.collectionImportToast = toast;
    setTimeout(() => { if (this.collectionImportToast === toast) this.collectionImportToast = ''; }, failed.length || unplaced ? 5000 : 2200);
    return !failed.length && !unplaced;
  },

  async saveDirtyRequestsToDisk(this: RequestPersistenceHost) {
    if (this.activeRequestId) await this.persistActiveRequestNow(true);
    for (const dirtyId of [...this.dirtyRequestIds]) {
      await this.saveRequestById(dirtyId);
    }
  },

  async savedRequestSnapshotFromStore(this: RequestPersistenceHost, id: string): Promise<SavedRequest | null> {
    try {
      const raw = await loadRequestStore();
      if (!raw.trim()) return null;
      const parsed = JSON.parse(raw) as Partial<RequestStore>;
      const req = (parsed.requests ?? []).find(candidate => candidate?.id === id);
      return req ? normalizeSavedRequest(req, this.collections, this.activeWorkspaceId) : null;
    } catch {
      return null;
    }
  },

  async discardRequestChanges(this: RequestPersistenceHost, id: string) {
    const snapshot = this.savedRequestSnapshots.get(id) ?? await this.savedRequestSnapshotFromStore(id);
    if (!snapshot) {
      this.removeDirtyRequest(id);
      return false;
    }
    const restored = this.savedRequestSnapshot(snapshot);
    this.requests = this.requests.map(r => r.id === id ? restored : r);
    this.savedRequestSnapshots.set(id, this.savedRequestSnapshot(restored));
    this.removeDirtyRequest(id);
    if (id === this.activeRequestId) this.applySavedRequest(restored);
    return true;
  },

  async revertActiveRequestChanges(this: RequestPersistenceHost) {
    if (!this.activeRequestId || this.autosave) return;
    if (await this.discardRequestChanges(this.activeRequestId)) {
      await this.persistRequestStore(this.requests, this.activeRequestId, this.openRequestIds);
    }
  },

  scheduleActiveRequestPersist(this: RequestPersistenceHost) {
    if (this.workspaceBlocked) return;
    if (!this.requestStoreLoaded || this.applyingSavedRequest || !this.activeRequestId) return;
    if (this.previewRequestId === this.activeRequestId && this.requestDiffersFromStored(this.snapshotActiveRequest({ forPersistence: true }))) {
      this.keepRequestTab(this.activeRequestId);
    }
    if (!this.autosave) {
      const id = this.activeRequestId;
      const isDraft = this.draftRequestIds.has(id) || (this.requestForEditing(id)?.isDraft ?? false);
      if (isDraft) {
        const current = this.snapshotActiveRequest({ forPersistence: true });
        const idx = this.requests.findIndex(r => r.id === id);
        this.requests = idx >= 0 ? this.requests.map(r => r.id === id ? current : r) : [...this.requests, current];
        return;
      }
      if (this.dirtyRecomputeTimer) clearTimeout(this.dirtyRecomputeTimer);
      this.dirtyRecomputeTimer = setTimeout(() => {
        this.dirtyRecomputeTimer = null;
        if (this.autosave || this.activeRequestId !== id) return;
        this.updateRequestDirtyState(id, this.snapshotActiveRequest({ forPersistence: true }));
      }, 250);
      return;
    }
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      void this.persistActiveRequestNow();
    }, Math.min(60000, this.autosaveDelayMs * 2 ** (saveFailures.get(this) ?? 0)));
  },
};
