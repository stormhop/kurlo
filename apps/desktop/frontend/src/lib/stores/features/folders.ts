import { MAX_FOLDER_DEPTH, MAX_FOLDER_REQUESTS, clampName } from '../../constants';
import {
  addCollectionFolderPath,
  copyName,
  folderCollapsedByDefault,
  removeCollectionFolderPathTree,
  renameCollectionFolderPath,
} from '../../collections';
import { collectionIcons } from '../../collectionIcons.svelte';
import { normalizeFolderDefaultsList, removeFolderDefaultsTree, renameFolderDefaults } from '../../collectionDefaults';
import { newEntityId } from '../../utils';
import { nextRequestAmbiguityMessage, nextRequestCopyPlan, remapCopiedFolderDefaults, remapCopiedRequests, type NextRequestAmbiguity } from '../../nextRequestRemap';
import type { Collection, FolderDefaults, PersistRequestStore, RequestType, SavedRequest } from '../../types/models';
import type { TrashEntry } from './trash';
import type { TopView } from '../ui';

type FolderHost = {
  sidebarRenameTarget: { collectionId: string; folderPath: string[] } | null;
  requestFiles: import('../requestFiles.svelte').RequestFiles;
  autosave: boolean;
  openNewDraft: (request: import('../../types/models').SavedRequest, target?: { collectionId: string; folderPath: string[] }) => Promise<void>;
  trashFolder: (collection: import('../../types/models').Collection, folderPath: string[], requestIds: string[]) => void;
  activeRequestId: string;
  activeCollectionSettingsId: string;
  activeFolderSettingsPath: string[];
  closeCollectionSettingsTab: () => void;
  activeWorkspaceId: string;
  collections: Collection[];
  folderCollapseState: Record<string, boolean>;
  openRequestIds: string[];
  requests: SavedRequest[];
  savedRequestSnapshots: Map<string, SavedRequest>;
  unsavedRequestSnapshots: Map<string, SavedRequest>;
  draftTargets: Map<string, { collectionId: string; folderPath: string[] }>;
  trash: TrashEntry[];
  topView: TopView;
  applySavedRequest: (request: SavedRequest) => void;
  blankSavedRequest: (collectionId?: string, requestType?: RequestType) => SavedRequest;
  closeFloatingMenus: () => void;
  disposeRealtimeSession: (id: string) => void;
  forgetRequestResponses: (ids: string[]) => void;
  guardWorkspaceWritable: (action?: string) => boolean;
  openAlertDialog: (title: string, message: string) => Promise<void>;
  openConfirmDialog: (title: string, message: string, confirmLabel?: string, danger?: boolean) => Promise<boolean>;
  openPromptDialog: (title: string, initialValue?: string, message?: string) => Promise<string | null>;
  openNameDialog: (title: string, initialValue?: string, message?: string) => Promise<string | null>;
  persistActiveRequestNow: (forceDisk?: boolean) => Promise<void>;
  persistRequestStore: PersistRequestStore;
  scheduleRequestStorePersist: (delay?: number) => void;
  workspaceIdForCollection: (collectionId: string) => string;
  folderCollapseKey: (collectionId: string, path: string[]) => string;
  folderPathEquals: (path?: string[], target?: string[]) => boolean;
  folderPathMatches: (path?: string[], prefix?: string[]) => boolean;
  folderRequestCount: (collectionId: string, folderPath: string[]) => number;
  createRequestInFolder: (collectionId: string, folderPath: string[], requestType?: RequestType) => Promise<void>;
  copyRequests: (ids: string[], patch?: (req: SavedRequest) => Partial<SavedRequest>) => Promise<SavedRequest[]>;
};

function renameCollapsedPaths(host: FolderHost, collectionId: string, from: string[], to: string[]) {
  const oldKey = host.folderCollapseKey(collectionId, from);
  const newKey = host.folderCollapseKey(collectionId, to);
  const collapsed = { ...host.folderCollapseState };
  for (const [key, state] of Object.entries(host.folderCollapseState)) {
    if (key !== oldKey && !key.startsWith(oldKey + '/')) continue;
    collapsed[newKey + key.slice(oldKey.length)] = state;
    delete collapsed[key];
  }
  host.folderCollapseState = collapsed;
}

export const folderFeature = {
  folderCollapseKey(this: FolderHost, collectionId: string, path: string[]) {
    return `${collectionId}:${path.map(part => encodeURIComponent(part)).join('/')}`;
  },
  folderDisplayName(this: FolderHost, path: string[]) {
    return path.at(-1) ?? 'Folder';
  },
  folderPathMatches(this: FolderHost, path: string[] = [], prefix: string[] = []) {
    return prefix.length > 0 && prefix.every((part, index) => path[index] === part);
  },
  folderPathEquals(this: FolderHost, path: string[] = [], target: string[] = []) {
    return path.length === target.length && target.every((part, index) => path[index] === part);
  },
  folderRequestCount(this: FolderHost, collectionId: string, folderPath: string[]) {
    return this.requests.filter(request =>
      !request.isDraft && request.collectionId === collectionId && this.folderPathEquals(request.folderPath ?? [], folderPath)
    ).length;
  },
  async toggleFolderCollapsed(this: FolderHost, collectionId: string, path: string[]) {
    const key = this.folderCollapseKey(collectionId, path);
    const collapsed = this.folderCollapseState[key] ?? folderCollapsedByDefault(path);
    this.folderCollapseState = { ...this.folderCollapseState, [key]: !collapsed };
    this.scheduleRequestStorePersist();
  },
  async createRequestInFolder(this: FolderHost, collectionId: string, folderPath: string[], requestType: RequestType = 'http') {
    if (!this.guardWorkspaceWritable('Creating requests')) return;
    this.closeFloatingMenus();
    await this.persistActiveRequestNow();
    if (folderPath.length > MAX_FOLDER_DEPTH) {
      await this.openAlertDialog('Folder limit', `Folders can be nested up to ${MAX_FOLDER_DEPTH} levels.`);
      return;
    }
    if (this.folderRequestCount(collectionId, folderPath) >= MAX_FOLDER_REQUESTS) {
      await this.openAlertDialog('Folder limit', `A folder can contain up to ${MAX_FOLDER_REQUESTS} requests.`);
      return;
    }
    this.collections = this.collections.map(collection =>
      collection.id === collectionId ? addCollectionFolderPath(collection, folderPath) : collection
    );
    const wsId = this.workspaceIdForCollection(collectionId);
    if (!this.autosave) {
      if (wsId) this.activeWorkspaceId = wsId;
      await this.openNewDraft({ ...this.blankSavedRequest(collectionId, requestType), folderPath }, { collectionId, folderPath });
      return;
    }
    const next = { ...this.blankSavedRequest(collectionId, requestType), folderPath };
    this.requests = [...this.requests, next];
    this.openRequestIds = [...new Set([...this.openRequestIds, next.id])];
    if (wsId) this.activeWorkspaceId = wsId;
    this.applySavedRequest(next);
    this.topView = 'request';
    await this.persistRequestStore(this.requests, next.id, this.openRequestIds);
  },
  async createSubfolder(this: FolderHost, collectionId: string, parentPath: string[]) {
    if (!this.guardWorkspaceWritable('Creating folders')) return;
    this.closeFloatingMenus();
    if (parentPath.length >= MAX_FOLDER_DEPTH) {
      await this.openAlertDialog('Folder limit', `Folders can be nested up to ${MAX_FOLDER_DEPTH} levels.`);
      return;
    }
    const name = await this.openNameDialog('New subfolder', 'New Folder');
    const trimmed = name?.trim();
    if (!trimmed) return;
    const path = [...parentPath, trimmed];
    this.collections = this.collections.map(collection =>
      collection.id === collectionId ? addCollectionFolderPath(collection, path) : collection
    );
    const parentKey = this.folderCollapseKey(collectionId, parentPath);
    const key = this.folderCollapseKey(collectionId, path);
    this.folderCollapseState = { ...this.folderCollapseState, [parentKey]: false, [key]: false };
    await this.persistRequestStore();
  },
  async createFolderInCollection(this: FolderHost, collectionId: string) {
    if (!this.guardWorkspaceWritable('Creating folders')) return;
    this.closeFloatingMenus();
    const name = await this.openNameDialog('New folder', 'New Folder');
    const trimmed = name?.trim();
    if (!trimmed) return;
    this.collections = this.collections.map(collection =>
      collection.id === collectionId ? addCollectionFolderPath(collection, [trimmed]) : collection
    );
    const key = this.folderCollapseKey(collectionId, [trimmed]);
    this.folderCollapseState = { ...this.folderCollapseState, [key]: false };
    await this.persistRequestStore();
  },
  async renameFolder(this: FolderHost, collectionId: string, folderPath: string[], nextName?: string) {
    if (!this.guardWorkspaceWritable('Renaming folders')) return;
    this.closeFloatingMenus();
    const oldName = folderPath.at(-1) ?? '';
    const name = typeof nextName === 'string' ? clampName(nextName) : await this.openNameDialog('Rename folder', oldName);
    if (!name || name === oldName) return;
    const newPath = [...folderPath.slice(0, -1), name];
    const collection = this.collections.find(candidate => candidate.id === collectionId);
    if (!collection || !folderPath.length) return;
    const taken = [
      ...(collection.folderPaths ?? []),
      ...this.requests.filter(request => request.collectionId === collectionId).map(request => request.folderPath ?? []),
    ].some(path => this.folderPathMatches(path, newPath));
    if (taken) {
      await this.openAlertDialog('Folder already exists', `This level already has a folder named “${name}”.`);
      return;
    }
    const rebase = (path: string[]) => [...newPath, ...path.slice(folderPath.length)];
    const move = <T extends { collectionId: string; folderPath: string[] }>(item: T): T => {
      return item.collectionId === collectionId && this.folderPathMatches(item.folderPath, folderPath)
        ? { ...item, folderPath: rebase(item.folderPath) }
        : item;
    };
    renameCollapsedPaths(this, collectionId, folderPath, newPath);
    collectionIcons.renameFolder(collection, folderPath, newPath);
    this.collections = this.collections.map(collection =>
      collection.id === collectionId ? renameFolderDefaults(renameCollectionFolderPath(collection, folderPath, newPath), folderPath, newPath) : collection
    );
    this.requests = this.requests.map(move);
    function moveTargets<T extends { collectionId: string; folderPath: string[] }>(targets: Map<string, T>) {
      for (const [id, target] of targets) {
        const moved = move(target);
        if (moved !== target) targets.set(id, moved);
      }
    }
    moveTargets(this.savedRequestSnapshots);
    moveTargets(this.unsavedRequestSnapshots);
    moveTargets(this.draftTargets);
    for (const entry of this.trash) {
      if (entry.workspaceId !== collection.workspaceId) continue;
      if (entry.kind === 'folder') {
        if (entry.collectionId !== collectionId || !entry.folderPath || entry.folderPath.length <= folderPath.length) continue;
        if (!this.folderPathMatches(entry.folderPath, folderPath)) continue;
        entry.folderPath = rebase(entry.folderPath);
        entry.folderPaths = entry.folderPaths?.map(rebase);
        entry.folderDefaults = entry.folderDefaults?.map(folder => ({ ...folder, path: rebase(folder.path) }));
        entry.folderIcons = entry.folderIcons?.map(icon => ({ ...icon, folderPath: rebase(icon.folderPath) }));
      } else if (entry.kind !== 'request') continue;
      for (const placed of entry.requests) placed.request = move(placed.request);
    }
    if (this.activeCollectionSettingsId === collectionId && this.folderPathMatches(this.activeFolderSettingsPath, folderPath)) {
      this.activeFolderSettingsPath = rebase(this.activeFolderSettingsPath);
    }
    await this.persistRequestStore();
  },
  async duplicateFolder(this: FolderHost, collectionId: string, folderPath: string[]) {
    if (!this.guardWorkspaceWritable('Duplicating folders')) return;
    this.closeFloatingMenus();
    const source = this.collections.find(candidate => candidate.id === collectionId);
    if (!source || source.isInvalid || !folderPath.length) return;
    const inSource = (request: SavedRequest) => request.collectionId === collectionId && this.folderPathMatches(request.folderPath ?? [], folderPath);
    const originals = this.requests.filter(request => !request.isDraft && !request.isInvalid && inSource(request));
    const parent = folderPath.slice(0, -1);
    const name = copyName(folderPath.at(-1) ?? 'Folder', candidate => [
      ...(source.folderPaths ?? []),
      ...this.requests.filter(request => request.collectionId === collectionId).map(request => request.folderPath ?? []),
    ].some(path => this.folderPathMatches(path, [...parent, candidate])));
    const target = [...parent, name];
    const rebase = (path: string[]) => [...target, ...path.slice(folderPath.length)];
    const copied = await this.copyRequests(originals.map(request => request.id), request => ({ folderPath: rebase(request.folderPath ?? []) }));
    const collection = this.collections.find(candidate => candidate.id === collectionId);
    if (!collection) return;
    const plan = nextRequestCopyPlan(originals, copied, this.requests.filter(request => request.collectionId === collectionId && !request.isDraft && !request.isInvalid));
    const ambiguous: NextRequestAmbiguity[] = [];
    const copies = remapCopiedRequests(copied, plan, ambiguous);
    const folderPaths = [folderPath, ...(collection.folderPaths ?? []).filter(path => this.folderPathMatches(path, folderPath))].map(rebase);
    const folderDefaults = remapCopiedFolderDefaults((collection.folderDefaults ?? [])
      .filter(folder => this.folderPathMatches(folder.path, folderPath))
      .map(folder => ({ ...JSON.parse(JSON.stringify(folder)) as FolderDefaults, id: newEntityId('folder'), path: rebase(folder.path) })), plan, ambiguous);
    this.collections = this.collections.map(candidate => {
      if (candidate.id !== collectionId) return candidate;
      const withPaths = folderPaths.reduce(addCollectionFolderPath, candidate);
      return folderDefaults.length ? { ...withPaths, folderDefaults: normalizeFolderDefaultsList([...(withPaths.folderDefaults ?? []), ...folderDefaults]) } : withPaths;
    });
    this.requests = [...this.requests, ...copies];
    const collapsed = { ...this.folderCollapseState };
    const sourceKey = this.folderCollapseKey(collectionId, folderPath);
    const targetKey = this.folderCollapseKey(collectionId, target);
    for (const [key, state] of Object.entries(this.folderCollapseState)) {
      if (key.startsWith(sourceKey + '/')) collapsed[targetKey + key.slice(sourceKey.length)] = state;
    }
    collapsed[targetKey] = false;
    this.folderCollapseState = collapsed;
    collectionIcons.copyFolders(collection, folderPath, collectionId, target);
    const saved = await this.persistRequestStore();
    if (saved === false) return;
    if (ambiguous.length) await this.openAlertDialog('Check setNextRequest in the copy', nextRequestAmbiguityMessage(ambiguous));
    this.sidebarRenameTarget = { collectionId, folderPath: target };
  },
  async deleteFolder(this: FolderHost, collectionId: string, folderPath: string[]) {
    if (!this.guardWorkspaceWritable('Deleting folders')) return;
    this.closeFloatingMenus();
    const folderName = folderPath.at(-1) ?? 'this folder';
    const count = this.requests.filter(request => request.collectionId === collectionId && this.folderPathMatches(request.folderPath ?? [], folderPath)).length;
    const confirmed = await this.openConfirmDialog('Delete folder', `Delete “${folderName}” and its ${count} request${count === 1 ? '' : 's'}? You can restore it from Recently deleted until you quit Kurlo.`, 'Delete', true);
    if (!confirmed) return;
    const removed = this.requests
      .filter(request => request.collectionId === collectionId && this.folderPathMatches(request.folderPath ?? [], folderPath))
      .map(request => request.id);
    const owner = this.collections.find(collection => collection.id === collectionId);
    if (this.requestFiles && !await this.requestFiles.review(removed)) return;
    if (owner) this.trashFolder(owner, folderPath, removed);
    this.collections = this.collections.map(collection =>
      collection.id === collectionId ? removeFolderDefaultsTree(removeCollectionFolderPathTree(collection, folderPath), folderPath) : collection
    );
    this.requests = this.requests.filter(request => !removed.includes(request.id));
    if (this.activeCollectionSettingsId === collectionId && this.folderPathMatches(this.activeFolderSettingsPath, folderPath)) {
      this.closeCollectionSettingsTab();
    }
    for (const requestId of removed) this.disposeRealtimeSession(requestId);
    this.forgetRequestResponses(removed);
    if (removed.includes(this.activeRequestId)) {
      const fallback = this.requests.find(request => !request.isDraft);
      if (fallback) {
        this.applySavedRequest(fallback);
        this.topView = 'request';
      } else {
        this.topView = 'overview';
      }
    }
    this.openRequestIds = this.openRequestIds.filter(id => !removed.includes(id));
    await this.persistRequestStore();
  },
};
