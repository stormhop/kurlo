import { sidebarSections } from '../../sidebarSections.svelte';
import { clampName, MAX_FOLDER_REQUESTS } from '../../constants';
import type { WorkspaceDiagnostic } from '../../backend';
import { collectionDefaultsHaveContent, collectionSettingsFingerprint, emptyCollectionDefaults, folderDefaultsFingerprint, folderDefaultsFor, folderDefaultsHaveContent, normalizeCollectionDefaults, normalizeFolderDefaults, withFolderDefaults } from '../../collectionDefaults';
import {
  folderCollapsedByDefault,
  folderPathKey,
  addCollectionFolderPath,
  copyName,
  normalizeCollectionFolderPaths,
  reorderWorkspaceCollections,
  reorderCollectionRequests,
  movableRequest,
  placeRequests,
  type DropPlacement,
  type RequestDropTarget,
} from '../../collections';
import { normalizeCollectionEnvironmentPins } from '../../collectionEnvironments';
import { makeCollection } from '../../normalizers';
import type { Collection, CollectionGroup, FolderDefaults, FolderGroup, PersistRequestStore, RequestSortMode, RequestType, SavedRequest, SidebarView } from '../../types/models';
import { collectionIcons } from '../../collectionIcons.svelte';
import { newEntityId, requestKindFor, requestTabLabel } from '../../utils';
import { nextRequestAmbiguityMessage, nextRequestCopyPlan, remapCopiedCollectionDefaults, remapCopiedFolderDefaults, remapCopiedRequests, type NextRequestAmbiguity } from '../../nextRequestRemap';
import type { TopView } from '../ui';

const FOLDER_MAP_SEPARATOR = '\u001f';
const REQUEST_SORT_MODE_KEY = 'kurlo.sidebar.requestSortMode.v1';
const requestNameCollator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

export function readRequestSortMode(): RequestSortMode {
  try {
    return localStorage.getItem(REQUEST_SORT_MODE_KEY) === 'name' ? 'name' : 'manual';
  } catch {
    return 'manual';
  }
}

type CollectionSettingsTab = 'overview' | 'headers' | 'vars' | 'auth' | 'script' | 'tests' | 'proxy' | 'openapi';

type CollectionHost = {
  sidebarRenameTarget: { collectionId: string; folderPath: string[] } | null;
  requestFiles: import('../requestFiles.svelte').RequestFiles;
  trashCollection: (collection: import('../../types/models').Collection, requestIds: string[]) => void;
  activeCollectionSettingsId: string;
  activeRequestId: string;
  activeWorkspaceId: string;
  collectionGroups: CollectionGroup[];
  collections: Collection[];
  collectionSettingsSavedTimer: ReturnType<typeof setTimeout> | null;
  collectionSettingsSaveState: 'idle' | 'saving' | 'saved';
  collectionSettingsTab: CollectionSettingsTab;
  activeFolderSettingsPath: string[];
  folderCollapseState: Record<string, boolean>;
  openCollectionMenuId: string;
  openRequestIds: string[];
  requestSortMode: RequestSortMode;
  requests: SavedRequest[];
  unsavedRequestSnapshots: Map<string, SavedRequest>;
  savedRequestSnapshots: Map<string, SavedRequest>;
  sidebarRequests: SavedRequest[];
  sidebarSearch: string;
  sidebarView: SidebarView;
  topView: TopView;
  workspaceDiagnostics: WorkspaceDiagnostic[];
  workspaces: Array<{ id: string }>;
  activeCollectionId: () => string;
  allFolderGroups: (groups: CollectionGroup[]) => FolderGroup[];
  applySavedRequest: (request: SavedRequest) => void;
  blankSavedRequest: (collectionId?: string, requestType?: RequestType) => SavedRequest;
  closeFloatingMenus: () => void;
  closeCollectionSettingsTab: () => void;
  diagnosticsForCollection: (collectionId: string) => WorkspaceDiagnostic[];
  diagnosticsForRequest: (requestId: string) => WorkspaceDiagnostic[];
  disposeRealtimeSession: (id: string) => void;
  forgetRequestResponses: (ids: string[]) => void;
  folderCollapseKey: (collectionId: string, path: string[]) => string;
  folderDisplayName: (path: string[]) => string;
  guardWorkspaceWritable: (action?: string) => boolean;
  invalidCollectionFromDiagnostic: (diagnostic: WorkspaceDiagnostic) => Collection;
  invalidRequestFromDiagnostic: (diagnostic: WorkspaceDiagnostic, collection: Collection) => SavedRequest;
  openAlertDialog: (title: string, message: string) => Promise<void>;
  openConfirmDialog: (title: string, message: string, confirmLabel?: string, danger?: boolean) => Promise<boolean>;
  openPromptDialog: (title: string, initialValue?: string, message?: string) => Promise<string | null>;
  openNameDialog: (title: string, initialValue?: string, message?: string) => Promise<string | null>;
  persistActiveRequestNow: (forceDisk?: boolean) => Promise<void>;
  persistRequestStore: PersistRequestStore;
  normalizeSavedRequestCtx: (input: Partial<SavedRequest>) => SavedRequest;
  copyRequests: (ids: string[], patch?: (req: SavedRequest) => Partial<SavedRequest>) => Promise<SavedRequest[]>;
  requestsForDisplay: () => SavedRequest[];
  scheduleRequestStorePersist: (delay?: number) => void;
  workspaceDiagnosticKey: (diagnostic: WorkspaceDiagnostic) => string;
  workspaceIdForCollection: (collectionId: string) => string;
};

function sortFolders(folders: FolderGroup[]) {
  folders.sort((a, b) => a.name.localeCompare(b.name));
  for (const folder of folders) sortFolders(folder.children);
}

function compareRequestNames(left: SavedRequest, right: SavedRequest): number {
  return requestNameCollator.compare(requestTabLabel(left), requestTabLabel(right));
}

function updateRequestCount(folder: FolderGroup): number {
  folder.requestCount = folder.requests.length + folder.children.reduce((sum, child) => sum + updateRequestCount(child), 0);
  return folder.requestCount;
}

const SHAPE_SEPARATOR = '\u001e';

function sidebarRequestShape(request: SavedRequest, searching: boolean): string {
  const parts = [
    request.id,
    request.collectionId,
    (request.folderPath ?? []).join(FOLDER_MAP_SEPARATOR),
    requestTabLabel(request),
    requestKindFor(request),
    request.method,
    request.requestType ?? '',
    request.isDraft ? 'd' : '',
    request.isInvalid ? 'i' : '',
    String(request.workspaceDiagnostics?.length ?? 0),
  ];
  if (searching) parts.push(request.url, request.grpcMethod ?? '', request.grpcProtoFileName ?? '');
  return parts.join(SHAPE_SEPARATOR);
}

export class SidebarRequestMemo {
  private requests: SavedRequest[] = [];
  private shapes: string[] = [];
  private searching = false;

  pick(requests: SavedRequest[], searching: boolean): SavedRequest[] {
    if (requests === this.requests && searching === this.searching) return this.requests;
    const shapes = requests.map(request => sidebarRequestShape(request, searching));
    const same = searching === this.searching
      && shapes.length === this.shapes.length
      && shapes.every((shape, index) => shape === this.shapes[index]);
    this.shapes = shapes;
    this.searching = searching;
    if (same) return this.requests;
    this.requests = requests;
    return requests;
  }
}

const sidebarHaystacks = new WeakMap<SavedRequest, string>();

function sidebarHaystack(request: SavedRequest): string {
  let haystack = sidebarHaystacks.get(request);
  if (haystack === undefined) {
    haystack = [
      requestTabLabel(request),
      request.url,
      request.grpcMethod ?? '',
      request.grpcProtoFileName ?? '',
      (request.folderPath ?? []).join(' / '),
    ].join('\u0000').toLowerCase();
    sidebarHaystacks.set(request, haystack);
  }
  return haystack;
}

export function requestMatchesSidebarQuery(request: SavedRequest, query: string): boolean {
  if (!query) return true;
  return sidebarHaystack(request).includes(query);
}

export const collectionFeature = {
  setRequestSortMode(this: CollectionHost, mode: RequestSortMode) {
    this.requestSortMode = mode;
    try {
      localStorage.setItem(REQUEST_SORT_MODE_KEY, mode);
    } catch {}
  },
  async toggleCollectionCollapsed(this: CollectionHost, collectionId: string) {
    this.collections = this.collections.map(collection => collection.id === collectionId ? { ...collection, collapsed: !collection.collapsed } : collection);
    this.scheduleRequestStorePersist();
  },
  async createCollection(this: CollectionHost) {
    if (!this.guardWorkspaceWritable('Creating collections')) return;
    const workspaceId = this.activeWorkspaceId || this.workspaces[0]?.id;
    if (!workspaceId) return;
    const name = await this.openNameDialog('New collection', `Collection ${this.collections.filter(collection => collection.workspaceId === workspaceId).length + 1}`, 'Collections group related requests inside the current workspace.');
    if (!name) return;
    this.collections = [...this.collections, makeCollection(workspaceId, name)];
    await this.persistRequestStore();
  },
  async renameCollection(this: CollectionHost, collectionId: string, nextName?: string) {
    if (!this.guardWorkspaceWritable('Renaming collections')) return;
    const collection = this.collections.find(candidate => candidate.id === collectionId);
    if (!collection) return;
    const name = typeof nextName === 'string'
      ? clampName(nextName)
      : await this.openNameDialog('Rename collection', collection.name);
    if (!name || name === collection.name) return;
    this.collections = this.collections.map(candidate => candidate.id === collectionId ? { ...candidate, name } : candidate);
    await this.persistRequestStore();
  },
  async openCollectionSettings(this: CollectionHost, collectionId: string) {
    if (!this.guardWorkspaceWritable('Collection settings')) return;
    const collection = this.collections.find(candidate => candidate.id === collectionId);
    if (!collection || collection.isInvalid) return;
    this.closeFloatingMenus();
    await this.persistActiveRequestNow();
    this.activeWorkspaceId = collection.workspaceId;
    this.activeCollectionSettingsId = collectionId;
    this.activeFolderSettingsPath = [];
    this.collectionSettingsTab = 'overview';
    this.sidebarView = 'collections';
    sidebarSections.open('collections');
    this.topView = 'collection';
    await this.persistRequestStore();
  },
  async openFolderSettings(this: CollectionHost, collectionId: string, folderPath: string[]) {
    if (!this.guardWorkspaceWritable('Folder settings')) return;
    const collection = this.collections.find(candidate => candidate.id === collectionId);
    if (!collection || collection.isInvalid || !folderPath.length) return;
    this.closeFloatingMenus();
    await this.persistActiveRequestNow();
    this.activeWorkspaceId = collection.workspaceId;
    this.activeCollectionSettingsId = collectionId;
    this.activeFolderSettingsPath = [...folderPath];
    this.collectionSettingsTab = 'headers';
    this.sidebarView = 'collections';
    sidebarSections.open('collections');
    this.topView = 'collection';
    await this.persistRequestStore();
  },
  async saveFolderSettings(this: CollectionHost, collectionId: string, folder: FolderDefaults, baseFingerprint?: string): Promise<boolean> {
    if (!this.guardWorkspaceWritable('Saving folder settings')) return false;
    const collection = this.collections.find(candidate => candidate.id === collectionId);
    const next = normalizeFolderDefaults(folder);
    if (!collection || collection.isInvalid || !next) return false;
    if (baseFingerprint !== undefined && folderDefaultsFingerprint(folderDefaultsFor(collection, next.path)) !== baseFingerprint) {
      await this.openAlertDialog(
        'Folder changed',
        'This folder was updated outside the open settings form. Reload the folder settings before saving so the newer YAML changes are not overwritten.'
      );
      return false;
    }
    this.collections = this.collections.map(candidate => candidate.id === collectionId ? withFolderDefaults(candidate, next) : candidate);
    this.collectionSettingsSaveState = 'saving';
    if (this.collectionSettingsSavedTimer) {
      clearTimeout(this.collectionSettingsSavedTimer);
      this.collectionSettingsSavedTimer = null;
    }
    const ok = await this.persistRequestStore();
    this.collectionSettingsSaveState = ok ? 'saved' : 'idle';
    if (ok) {
      this.collectionSettingsSavedTimer = setTimeout(() => {
        this.collectionSettingsSaveState = 'idle';
        this.collectionSettingsSavedTimer = null;
      }, 1800);
    }
    return ok;
  },
  async resetFolderSettings(this: CollectionHost, collectionId: string, folderPath: string[]): Promise<boolean> {
    if (!this.guardWorkspaceWritable('Resetting folder settings')) return false;
    const collection = this.collections.find(candidate => candidate.id === collectionId);
    if (!collection || collection.isInvalid) return false;
    const folder = folderDefaultsFor(collection, folderPath);
    const confirmed = folderDefaultsHaveContent(folder)
      ? await this.openConfirmDialog('Reset folder defaults', `Clear headers, auth, scripts and tests for “${folderPath.at(-1) ?? 'this folder'}”? Its requests go back to what the parent folder or collection sets.`, 'Reset', true)
      : true;
    if (!confirmed) return false;
    this.collections = this.collections.map(candidate => candidate.id === collectionId && folder
      ? { ...candidate, folderDefaults: (candidate.folderDefaults ?? []).filter(item => item.id !== folder.id) }
      : candidate);
    await this.persistRequestStore();
    return true;
  },
  closeCollectionSettingsTab(this: CollectionHost) {
    this.activeCollectionSettingsId = '';
    this.activeFolderSettingsPath = [];
    if (this.activeRequestId) this.topView = 'request';
    else this.topView = 'overview';
  },
  collectionRequestCount(this: CollectionHost, collectionId: string) {
    return this.requests.filter(request => !request.isDraft && request.collectionId === collectionId).length;
  },
  async saveCollectionSettings(this: CollectionHost, collectionId: string, patch: Pick<Collection, 'name' | 'description' | 'defaults' | 'environmentIds' | 'defaultEnvironmentId'> & { baseFingerprint?: string }): Promise<boolean> {
    if (!this.guardWorkspaceWritable('Saving collection settings')) return false;
    const collection = this.collections.find(candidate => candidate.id === collectionId);
    if (!collection || collection.isInvalid) return false;
    if (patch.baseFingerprint && collectionSettingsFingerprint(collection) !== patch.baseFingerprint) {
      await this.openAlertDialog(
        'Collection changed',
        'This collection was updated outside the open settings form. Reload the collection settings before saving so the newer YAML changes are not overwritten.'
      );
      return false;
    }
    const name = patch.name.trim() || collection.name;
    const defaults = normalizeCollectionDefaults(patch.defaults);
    const pins = 'environmentIds' in patch || 'defaultEnvironmentId' in patch ? normalizeCollectionEnvironmentPins(patch) : normalizeCollectionEnvironmentPins(collection);
    this.collections = this.collections.map(candidate => {
      if (candidate.id !== collectionId) return candidate;
      const { environmentIds: _ids, defaultEnvironmentId: _default, ...rest } = candidate;
      return { ...rest, name, description: patch.description, defaults, ...pins };
    });
    this.collectionSettingsSaveState = 'saving';
    if (this.collectionSettingsSavedTimer) {
      clearTimeout(this.collectionSettingsSavedTimer);
      this.collectionSettingsSavedTimer = null;
    }
    const ok = await this.persistRequestStore();
    this.collectionSettingsSaveState = ok ? 'saved' : 'idle';
    if (ok) {
      this.collectionSettingsSavedTimer = setTimeout(() => {
        this.collectionSettingsSaveState = 'idle';
        this.collectionSettingsSavedTimer = null;
      }, 1800);
    }
    return ok;
  },
  async resetCollectionSettings(this: CollectionHost, collectionId: string): Promise<boolean> {
    if (!this.guardWorkspaceWritable('Resetting collection settings')) return false;
    const collection = this.collections.find(candidate => candidate.id === collectionId);
    if (!collection || collection.isInvalid) return false;
    const confirmed = collectionDefaultsHaveContent(collection.defaults)
      ? await this.openConfirmDialog('Reset collection defaults', `Clear headers, variables, auth, scripts, tests, and proxy defaults for “${collection.name}”?`, 'Reset', true)
      : true;
    if (!confirmed) return false;
    this.collections = this.collections.map(candidate => candidate.id === collectionId
      ? { ...candidate, defaults: emptyCollectionDefaults() }
      : candidate);
    await this.persistRequestStore();
    return true;
  },
  async deleteCollection(this: CollectionHost, collectionId: string) {
    if (!this.guardWorkspaceWritable('Deleting collections')) return;
    const collection = this.collections.find(candidate => candidate.id === collectionId);
    if (!collection) return;
    const confirmed = await this.openConfirmDialog('Delete collection', `Delete “${collection.name}” and all requests inside it? You can restore it from Recently deleted until you quit Kurlo.`, 'Delete', true);
    if (!confirmed) return;
    const requestIds = this.requests.filter(request => request.collectionId === collectionId).map(request => request.id);
    if (this.requestFiles && !await this.requestFiles.review(requestIds)) return;
    this.trashCollection(collection, requestIds);
    this.collections = this.collections.filter(candidate => candidate.id !== collectionId);
    this.requests = this.requests.filter(request => request.collectionId !== collectionId);
    if (this.activeCollectionSettingsId === collectionId) this.closeCollectionSettingsTab();
    for (const requestId of requestIds) this.disposeRealtimeSession(requestId);
    this.forgetRequestResponses(requestIds);
    this.openRequestIds = this.openRequestIds.filter(id => !requestIds.includes(id));
    if (requestIds.includes(this.activeRequestId)) {
      const workspaceCollectionIds = this.collections.filter(candidate => candidate.workspaceId === collection.workspaceId).map(candidate => candidate.id);
      const next = this.requests.find(request => workspaceCollectionIds.includes(request.collectionId)) ?? this.requests[0];
      if (next) {
        this.openRequestIds = [...new Set([...this.openRequestIds, next.id])];
        this.activeWorkspaceId = this.workspaceIdForCollection(next.collectionId);
        this.applySavedRequest(next);
      } else {
        this.activeRequestId = '';
        this.topView = 'overview';
      }
    }
    await this.persistRequestStore();
  },
  async duplicateCollection(this: CollectionHost, collectionId: string) {
    if (!this.guardWorkspaceWritable('Duplicating collections')) return;
    this.closeFloatingMenus();
    const source = this.collections.find(candidate => candidate.id === collectionId);
    if (!source || source.isInvalid) return;
    const names = new Set(this.collections.filter(candidate => candidate.workspaceId === source.workspaceId).map(candidate => candidate.name.toLowerCase()));
    const blank = makeCollection(source.workspaceId, copyName(source.name, candidate => names.has(candidate.toLowerCase())));
    const originals = this.requests.filter(request => request.collectionId === collectionId && !request.isDraft && !request.isInvalid);
    const copied = await this.copyRequests(originals.map(request => request.id), () => ({ collectionId: blank.id, collection: blank.name }));
    const current = this.collections.find(candidate => candidate.id === collectionId);
    if (!current) return;
    const plan = nextRequestCopyPlan(originals, copied, []);
    const ambiguous: NextRequestAmbiguity[] = [];
    const copies = remapCopiedRequests(copied, plan, ambiguous);
    const { loadTests: _loadTests, openapi: _openapi, workspaceDiagnostics: _diagnostics, ...settings } = JSON.parse(JSON.stringify(current)) as Collection;
    const copy: Collection = remapCopiedCollectionDefaults({
      ...settings,
      id: blank.id,
      name: blank.name,
      filesystemName: blank.filesystemName,
      collapsed: false,
      folderDefaults: settings.folderDefaults ? remapCopiedFolderDefaults(settings.folderDefaults.map(folder => ({ ...folder, id: newEntityId('folder') })), plan, ambiguous) : undefined,
    }, plan, ambiguous);
    if (!copy.folderDefaults) delete copy.folderDefaults;
    const index = this.collections.findIndex(candidate => candidate.id === collectionId);
    this.collections = [...this.collections.slice(0, index + 1), copy, ...this.collections.slice(index + 1)];
    this.requests = [...this.requests, ...copies];
    const prefix = this.folderCollapseKey(collectionId, []);
    const collapsed = { ...this.folderCollapseState };
    for (const [key, state] of Object.entries(this.folderCollapseState)) {
      if (key.startsWith(prefix)) collapsed[this.folderCollapseKey(blank.id, []) + key.slice(prefix.length)] = state;
    }
    this.folderCollapseState = collapsed;
    collectionIcons.copyCollection(current, blank.id);
    const saved = await this.persistRequestStore();
    if (saved === false) return;
    if (ambiguous.length) await this.openAlertDialog('Check setNextRequest in the copy', nextRequestAmbiguityMessage(ambiguous));
    this.sidebarRenameTarget = { collectionId: blank.id, folderPath: [] };
  },
  async moveCollection(this: CollectionHost, sourceId: string, targetId: string, placement: DropPlacement) {
    if (sourceId === targetId) return;
    const source = this.collections.find(collection => collection.id === sourceId);
    const target = this.collections.find(collection => collection.id === targetId);
    if (!source || !target || source.workspaceId !== target.workspaceId) return;
    this.collections = reorderWorkspaceCollections(this.collections, source.workspaceId, sourceId, targetId, placement);
    this.openCollectionMenuId = '';
    await this.persistRequestStore();
  },
  async moveRequest(this: CollectionHost, sourceId: string, targetId: string, placement: DropPlacement) {
    if (this.requestSortMode === 'name' || this.sidebarSearch.trim() || !this.guardWorkspaceWritable('Reordering requests')) return;
    const source = this.requests.find(request => request.id === sourceId);
    const collection = this.collections.find(collection => collection.id === source?.collectionId);
    if (!collection || collection.isInvalid || collection.workspaceId !== this.activeWorkspaceId) return;
    const reordered = reorderCollectionRequests(this.requests, sourceId, targetId, placement);
    if (reordered === this.requests) return;
    this.requests = reordered;
    this.closeFloatingMenus();
    await this.persistRequestStore();
  },
  async moveRequestToFolder(this: CollectionHost, sourceId: string, collectionId: string, folderPath: string[]) {
    if (this.sidebarSearch.trim() || !this.guardWorkspaceWritable('Moving requests')) return;
    const source = this.requests.find(request => request.id === sourceId);
    const collection = this.collections.find(candidate => candidate.id === collectionId);
    if (!source || source.isDraft || source.isInvalid || !collection || collection.isInvalid
      || collection.workspaceId !== this.activeWorkspaceId || source.collectionId !== collectionId) return;
    const targetKey = folderPathKey(folderPath);
    if (folderPathKey(source.folderPath) === targetKey) return;
    const group = this.collectionGroups.find(candidate => candidate.collection.id === collectionId);
    if (folderPath.length && (!group || !this.allFolderGroups([group]).some(folder => folderPathKey(folder.path) === targetKey))) return;
    if (folderPath.length && this.requests.filter(request => !request.isDraft && request.collectionId === collectionId && folderPathKey(request.folderPath) === targetKey).length >= MAX_FOLDER_REQUESTS) {
      await this.openAlertDialog('Folder limit', `A folder can contain up to ${MAX_FOLDER_REQUESTS} requests.`);
      return;
    }
    this.collections = this.collections.map(candidate => candidate.id === collectionId ? addCollectionFolderPath(addCollectionFolderPath(candidate, source.folderPath ?? []), folderPath) : candidate);
    this.requests = this.requests.map(request => request.id === sourceId ? { ...request, folderPath: [...folderPath] } : request);
    const saved = this.savedRequestSnapshots.get(sourceId);
    if (saved) this.savedRequestSnapshots = new Map(this.savedRequestSnapshots).set(sourceId, { ...saved, folderPath: [...folderPath] });
    const unsaved = this.unsavedRequestSnapshots.get(sourceId);
    if (unsaved) this.unsavedRequestSnapshots = new Map(this.unsavedRequestSnapshots).set(sourceId, { ...unsaved, folderPath: [...folderPath] });
    this.folderCollapseState = { ...this.folderCollapseState, [this.folderCollapseKey(collectionId, folderPath)]: false };
    this.closeFloatingMenus();
    await this.persistRequestStore();
  },
  async moveRequests(this: CollectionHost, ids: string[], collectionId: string, folderPath: string[], target?: RequestDropTarget): Promise<boolean> {
    if (this.sidebarSearch.trim() || (target && this.requestSortMode === 'name') || !this.guardWorkspaceWritable('Moving requests')) return false;
    const usable = (id: string) => {
      const candidate = this.collections.find(collection => collection.id === id);
      return candidate && !candidate.isInvalid && candidate.workspaceId === this.activeWorkspaceId ? candidate : undefined;
    };
    const destination = usable(collectionId);
    if (!destination) return false;
    const wanted = new Set(ids);
    const moving = this.requests.filter(request => wanted.has(request.id) && movableRequest(request));
    if (!moving.length || moving.some(request => !usable(request.collectionId))) return false;
    const targetKey = folderPathKey(folderPath);
    const group = this.collectionGroups.find(candidate => candidate.collection.id === collectionId);
    if (folderPath.length && (!group || !this.allFolderGroups([group]).some(folder => folderPathKey(folder.path) === targetKey))) return false;
    const arrives = (request: SavedRequest) => request.collectionId !== collectionId || folderPathKey(request.folderPath) !== targetKey;
    const incoming = moving.filter(arrives);
    if (folderPath.length && incoming.length) {
      const present = this.requests.filter(request => !request.isDraft && request.collectionId === collectionId && folderPathKey(request.folderPath) === targetKey).length;
      if (present + incoming.length > MAX_FOLDER_REQUESTS) {
        await this.openAlertDialog('Folder limit', `A folder can contain up to ${MAX_FOLDER_REQUESTS} requests.`);
        return false;
      }
    }
    const relocate = (request: SavedRequest) => {
      if (request.collectionId === collectionId) return { ...request, folderPath: [...folderPath] };
      const { openapi: _openapi, ...rest } = request;
      return this.normalizeSavedRequestCtx({ ...rest, collectionId, collection: destination.name, folderPath: [...folderPath] });
    };
    const next = placeRequests(this.requests, moving.map(request => request.id), collectionId, folderPath, target, relocate);
    if (next === this.requests) return false;
    if (incoming.length) {
      this.collections = this.collections.map(candidate => {
        let updated = candidate.id === collectionId ? addCollectionFolderPath(candidate, folderPath) : candidate;
        for (const request of incoming) if (request.collectionId === candidate.id) updated = addCollectionFolderPath(updated, request.folderPath ?? []);
        return updated;
      });
    }
    this.requests = next;
    if (incoming.length) {
      const moved = new Map(next.filter(request => incoming.some(source => source.id === request.id)).map(request => [request.id, request]));
      const relocateSnapshots = (snapshots: Map<string, SavedRequest>) => {
        if (!incoming.some(request => snapshots.has(request.id))) return snapshots;
        const updated = new Map(snapshots);
        for (const request of incoming) {
          const snapshot = updated.get(request.id);
          const placed = moved.get(request.id);
          if (snapshot && placed) {
            const { openapi: _openapi, ...rest } = snapshot;
            updated.set(request.id, { ...(placed.collectionId === snapshot.collectionId ? snapshot : rest), collectionId: placed.collectionId, collection: placed.collection, folderPath: [...folderPath] });
          }
        }
        return updated;
      };
      this.savedRequestSnapshots = relocateSnapshots(this.savedRequestSnapshots);
      this.unsavedRequestSnapshots = relocateSnapshots(this.unsavedRequestSnapshots);
      this.folderCollapseState = { ...this.folderCollapseState, [this.folderCollapseKey(collectionId, folderPath)]: false };
      if (destination.collapsed) this.collections = this.collections.map(candidate => candidate.id === collectionId ? { ...candidate, collapsed: false } : candidate);
    }
    this.closeFloatingMenus();
    await this.persistRequestStore();
    return true;
  },
  invalidCollectionFromDiagnostic(this: CollectionHost, diagnostic: WorkspaceDiagnostic): Collection {
    const id = diagnostic.collectionId || `invalid-collection-${this.workspaceDiagnosticKey(diagnostic)}`;
    const name = diagnostic.path.split('/').filter(Boolean).at(-2) || 'Invalid collection';
    return {
      id,
      workspaceId: diagnostic.workspaceId || this.activeWorkspaceId,
      name,
      filesystemName: name,
      description: '',
      collapsed: false,
      defaults: emptyCollectionDefaults(),
      isInvalid: true,
      workspaceDiagnostics: [diagnostic],
    };
  },
  invalidRequestFromDiagnostic(this: CollectionHost, diagnostic: WorkspaceDiagnostic, collection: Collection): SavedRequest {
    const id = diagnostic.requestId || `invalid-request-${this.workspaceDiagnosticKey(diagnostic)}`;
    const name = diagnostic.path.split('/').filter(Boolean).at(-1) || 'Invalid request';
    return {
      ...this.blankSavedRequest(collection.id, 'http'),
      id,
      name,
      filesystemName: name.replace(/\.ya?ml$/i, ''),
      nameAuto: false,
      collectionId: collection.id,
      collection: collection.name,
      url: diagnostic.path,
      isInvalid: true,
      workspaceDiagnostics: [diagnostic],
    };
  },
  buildCollectionGroups(this: CollectionHost): CollectionGroup[] {
    const query = this.sidebarSearch.trim().toLowerCase();
    const requests = this.sidebarRequests;
    const collections = [...this.collections.filter(collection => collection.workspaceId === this.activeWorkspaceId)];
    const existingCollectionIds = new Set(collections.map(collection => collection.id));
    for (const diagnostic of this.workspaceDiagnostics) {
      if (diagnostic.scope !== 'collection' || diagnostic.blocking) continue;
      if (diagnostic.workspaceId && diagnostic.workspaceId !== this.activeWorkspaceId) continue;
      if (!diagnostic.collectionId || existingCollectionIds.has(diagnostic.collectionId)) continue;
      const invalidCollection = this.invalidCollectionFromDiagnostic(diagnostic);
      collections.push(invalidCollection);
      existingCollectionIds.add(invalidCollection.id);
    }
    const requestsByCollection = new Map<string, SavedRequest[]>();
    for (const request of requests) {
      if (request.isDraft || !requestMatchesSidebarQuery(request, query)) continue;
      const bucket = requestsByCollection.get(request.collectionId);
      if (bucket) bucket.push(request);
      else requestsByCollection.set(request.collectionId, [request]);
    }
    const diagnosticsByRequest = new Map<string, WorkspaceDiagnostic[]>();
    for (const diagnostic of this.workspaceDiagnostics) {
      if (!diagnostic.requestId) continue;
      const bucket = diagnosticsByRequest.get(diagnostic.requestId);
      if (bucket) bucket.push(diagnostic);
      else diagnosticsByRequest.set(diagnostic.requestId, [diagnostic]);
    }
    return collections.map(collection => {
      const collectionDiagnostics = [
        ...(collection.workspaceDiagnostics ?? []),
        ...this.diagnosticsForCollection(collection.id),
      ];
      collection = collectionDiagnostics.length ? { ...collection, workspaceDiagnostics: collectionDiagnostics } : collection;
      const groupRequests = (requestsByCollection.get(collection.id) ?? []).map(request => {
        const requestDiagnostics = diagnosticsByRequest.get(request.id);
        return requestDiagnostics?.length ? { ...request, workspaceDiagnostics: requestDiagnostics } : request;
      });
      const existingRequestIds = new Set(groupRequests.map(request => request.id));
      for (const diagnostic of this.workspaceDiagnostics) {
        if (diagnostic.scope !== 'request' || diagnostic.blocking || diagnostic.collectionId !== collection.id) continue;
        const requestId = diagnostic.requestId || '';
        if (requestId && existingRequestIds.has(requestId)) continue;
        const invalidRequest = this.invalidRequestFromDiagnostic(diagnostic, collection);
        if (query) {
          const label = requestTabLabel(invalidRequest).toLowerCase();
          const haystack = `${label} ${invalidRequest.url} ${(invalidRequest.folderPath ?? []).join(' / ')}`.toLowerCase();
          if (!haystack.includes(query)) continue;
        }
        groupRequests.push(invalidRequest);
        existingRequestIds.add(invalidRequest.id);
      }
      const folderMap = new Map<string, FolderGroup>();
      const rootRequests: SavedRequest[] = [];
      const ensureFolderPath = (path: string[]) => {
        for (let depth = 1; depth <= path.length; depth += 1) {
          const currentPath = path.slice(0, depth);
          const mapKey = currentPath.join(FOLDER_MAP_SEPARATOR);
          if (folderMap.has(mapKey)) continue;
          const key = this.folderCollapseKey(collection.id, currentPath);
          const folder: FolderGroup = {
            key,
            path: currentPath,
            name: this.folderDisplayName(currentPath),
            requests: [],
            children: [],
            collapsed: this.folderCollapseState[key] ?? folderCollapsedByDefault(currentPath),
            requestCount: 0,
          };
          folderMap.set(mapKey, folder);
          const parent = folderMap.get(currentPath.slice(0, -1).join(FOLDER_MAP_SEPARATOR));
          if (parent) parent.children.push(folder);
        }
      };
      const collectionFolderPaths = normalizeCollectionFolderPaths(collection.folderPaths)
        .filter(path => !query || path.join(' / ').toLowerCase().includes(query));
      for (const folderPath of collectionFolderPaths) ensureFolderPath(folderPath);
      for (const request of groupRequests) {
        const path = (request.folderPath ?? []).filter(Boolean);
        if (!path.length) {
          rootRequests.push(request);
          continue;
        }
        ensureFolderPath(path);
        folderMap.get(path.join(FOLDER_MAP_SEPARATOR))?.requests.push(request);
      }
      const folders = Array.from(folderMap.values()).filter(folder => folder.path.length === 1);
      sortFolders(folders);
      if (this.requestSortMode === 'name') {
        rootRequests.sort(compareRequestNames);
        for (const folder of folderMap.values()) folder.requests.sort(compareRequestNames);
      }
      for (const folder of folders) updateRequestCount(folder);
      return { collection, requests: groupRequests, rootRequests, folders };
    }).filter(group => group.requests.length || group.folders.length || !query);
  },
  allFolderGroups(this: CollectionHost, groups: CollectionGroup[]) {
    const folders: FolderGroup[] = [];
    const walk = (folder: FolderGroup) => {
      folders.push(folder);
      for (const child of folder.children) walk(child);
    };
    for (const group of groups) {
      for (const folder of group.folders) walk(folder);
    }
    return folders;
  },
  async expandActiveCollection(this: CollectionHost) {
    const id = this.activeCollectionId();
    if (!id) return;
    this.collections = this.collections.map(collection => collection.id === id ? { ...collection, collapsed: false } : collection);
    await this.persistRequestStore();
  },
  async collapseActiveCollection(this: CollectionHost) {
    const id = this.activeCollectionId();
    if (!id) return;
    this.collections = this.collections.map(collection => collection.id === id ? { ...collection, collapsed: true } : collection);
    await this.persistRequestStore();
  },
  async expandAllCollections(this: CollectionHost) {
    this.collections = this.collections.map(collection => collection.workspaceId === this.activeWorkspaceId ? { ...collection, collapsed: false } : collection);
    const next: Record<string, boolean> = {};
    for (const folder of this.allFolderGroups(this.collectionGroups)) next[folder.key] = false;
    this.folderCollapseState = next;
    await this.persistRequestStore();
  },
  async collapseAllCollections(this: CollectionHost) {
    this.collections = this.collections.map(collection => collection.workspaceId === this.activeWorkspaceId ? { ...collection, collapsed: true } : collection);
    const next: Record<string, boolean> = {};
    for (const folder of this.allFolderGroups(this.collectionGroups)) next[folder.key] = true;
    this.folderCollapseState = next;
    await this.persistRequestStore();
  },
};
