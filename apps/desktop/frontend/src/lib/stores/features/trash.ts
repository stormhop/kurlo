import { addCollectionFolderPath, folderPathStartsWith } from '../../collections';
import { collectionIcons } from '../../collectionIcons.svelte';
import type { FolderIcon } from '../../folderIcons';
import { normalizeCollectionEnvironmentPins } from '../../collectionEnvironments';
import type { Collection, Environment, FolderDefaults, SavedRequest, Workspace } from '../../types/models';
import type { AiTurn } from './ai';

export const TRASH_LIMIT = 20;
export const UNDO_TOAST_MS = 8000;

export type TrashKind = 'request' | 'folder' | 'collection' | 'environment';

type PlacedRequest = { request: SavedRequest; index: number };

export type TrashEntry = {
  id: string;
  kind: TrashKind;
  name: string;
  detail: string;
  workspaceId: string;
  deletedAt: number;
  requests: PlacedRequest[];
  collectionId?: string;
  collection?: { collection: Collection; index: number };
  folderPath?: string[];
  folderPaths?: string[][];
  folderDefaults?: FolderDefaults[];
  folderIcons?: FolderIcon[];
  pinnedTabs?: { item: string; index: number; edit?: SavedRequest }[];
  environment?: { environment: Environment; index: number; childIds: string[]; pins: { collectionId: string; isDefault: boolean }[] };
  aiConversations?: [string, AiTurn[]][];
};

type TrashHost = {
  trash: TrashEntry[];
  undoEntryId: string;
  aiConversations?: Map<string, AiTurn[]>;
  requests: SavedRequest[];
  collections: Collection[];
  environments: Environment[];
  workspaces: Workspace[];
  activeWorkspaceId: string;
  collectionImportToast: string;
  guardWorkspaceWritable: (action: string) => boolean;
  changeEnvironmentsEverywhere: (change: (environment: Environment) => Environment) => void;
  persistRequestStore: () => Promise<unknown>;
  openAlertDialog: (title: string, message: string) => Promise<void>;
  pinnedTabIds: string[];
  activeRequestId: string;
  autosave: boolean;
  unsavedRequestSnapshots: Map<string, SavedRequest>;
  snapshotActiveRequest: (options?: { forPersistence?: boolean }) => SavedRequest;
  requestDiffersFromSaved: (request: SavedRequest) => boolean;
  updateRequestDirtyState: (id: string, request?: SavedRequest) => void;
  removePinnedTabs: (ids: Set<string>) => void;
  setPinnedTabIds: (ids: string[]) => void;
};

type RememberHost = TrashHost & { rememberDeleted: (entry: Omit<TrashEntry, 'id' | 'deletedAt'>) => TrashEntry };

let undoTimer: ReturnType<typeof setTimeout> | undefined;
let entryCounter = 0;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function placed(requests: SavedRequest[], ids: Set<string>): PlacedRequest[] {
  return requests.flatMap((request, index) => ids.has(request.id) ? [{ request: clone(request), index }] : []);
}

function insertAt<T>(list: T[], items: { item: T; index: number }[]): T[] {
  const next = [...list];
  for (const { item, index } of [...items].sort((a, b) => a.index - b.index)) {
    next.splice(Math.min(Math.max(index, 0), next.length), 0, item);
  }
  return next;
}

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

export function trashEntryLabel(entry: Pick<TrashEntry, 'kind' | 'name'> & { requests?: unknown[] }) {
  if (entry.kind === 'request' && (entry.requests?.length ?? 0) > 1) return entry.name;
  return `${entry.kind[0].toUpperCase()}${entry.kind.slice(1)} “${entry.name}”`;
}

function entryCollectionIds(entry: TrashEntry): string[] {
  return [...new Set([entry.collectionId, ...entry.requests.map(({ request }) => request.collectionId)].filter((id): id is string => Boolean(id)))];
}

export const trashFeature = {
  rememberDeleted(this: TrashHost, entry: Omit<TrashEntry, 'id' | 'deletedAt'>) {
    const conversations = entry.requests.flatMap(({ request }) => {
      const turns = this.aiConversations?.get(request.id);
      return turns?.length ? [[request.id, turns] as [string, AiTurn[]]] : [];
    });
    const requestIds = new Set(entry.requests.map(({ request }) => request.id));
    const pinnedTabs = this.pinnedTabIds.flatMap((item, index) => {
      if (!requestIds.has(item)) return [];
      const current = !this.autosave && item === this.activeRequestId
        ? this.snapshotActiveRequest({ forPersistence: true })
        : this.unsavedRequestSnapshots.get(item);
      const edit = current && this.requestDiffersFromSaved(current) ? clone(current) : undefined;
      return [{ item, index, edit }];
    });
    const full: TrashEntry = { ...entry, ...(pinnedTabs.length ? { pinnedTabs } : {}), ...(conversations.length ? { aiConversations: conversations } : {}), id: `trash-${Date.now()}-${++entryCounter}`, deletedAt: Date.now() };
    if (pinnedTabs.length) this.removePinnedTabs(requestIds);
    this.trash = [full, ...this.trash].slice(0, TRASH_LIMIT);
    this.undoEntryId = full.id;
    if (undoTimer) clearTimeout(undoTimer);
    undoTimer = setTimeout(() => {
      if (this.undoEntryId === full.id) this.undoEntryId = '';
    }, UNDO_TOAST_MS);
    return full;
  },

  trashRequest(this: RememberHost, request: SavedRequest, workspaceId: string) {
    this.rememberDeleted({
      kind: 'request', name: request.name || request.url || 'Untitled request', detail: request.collection,
      workspaceId, requests: placed(this.requests, new Set([request.id])), collectionId: request.collectionId,
    });
  },

  trashRequests(this: RememberHost, requests: SavedRequest[], workspaceId: string) {
    if (requests.length === 1) {
      trashFeature.trashRequest.call(this, requests[0], workspaceId);
      return;
    }
    const collections = [...new Set(requests.map(request => request.collection).filter(Boolean))];
    const collectionIds = [...new Set(requests.map(request => request.collectionId))];
    this.rememberDeleted({
      kind: 'request', name: plural(requests.length, 'request'), detail: collections.join(', '),
      workspaceId, requests: placed(this.requests, new Set(requests.map(request => request.id))),
      ...(collectionIds.length === 1 ? { collectionId: collectionIds[0] } : {}),
    });
  },

  trashFolder(this: RememberHost, collection: Collection, folderPath: string[], requestIds: string[]) {
    this.rememberDeleted({
      kind: 'folder', name: folderPath.at(-1) ?? 'Folder',
      detail: `${collection.name} · ${plural(requestIds.length, 'request')}`,
      workspaceId: collection.workspaceId,
      requests: placed(this.requests, new Set(requestIds)),
      collectionId: collection.id,
      folderPath: [...folderPath],
      folderIcons: collectionIcons.detachFolders(collection, folderPath),
      folderPaths: clone((collection.folderPaths ?? []).filter(path => folderPathStartsWith(path, folderPath))),
      folderDefaults: clone((collection.folderDefaults ?? []).filter(folder => folderPathStartsWith(folder.path, folderPath))),
    });
  },

  trashCollection(this: RememberHost, collection: Collection, requestIds: string[]) {
    this.rememberDeleted({
      kind: 'collection', name: collection.name, detail: plural(requestIds.length, 'request'),
      workspaceId: collection.workspaceId,
      requests: placed(this.requests, new Set(requestIds)),
      collectionId: collection.id,
      folderIcons: collectionIcons.detachFolders(collection, []),
      collection: { collection: clone(collection), index: this.collections.findIndex(candidate => candidate.id === collection.id) },
    });
  },

  trashEnvironment(this: RememberHost, environment: Environment) {
    this.rememberDeleted({
      kind: 'environment', name: environment.name, detail: plural(environment.values.filter(row => row.key).length, 'variable'),
      workspaceId: environment.workspaceId, requests: [],
      environment: {
        environment: clone(environment),
        index: this.environments.findIndex(candidate => candidate.id === environment.id),
        childIds: this.environments.filter(candidate => candidate.parentId === environment.id).map(candidate => candidate.id),
        pins: this.collections.filter(collection => collection.environmentIds?.includes(environment.id))
          .map(collection => ({ collectionId: collection.id, isDefault: collection.defaultEnvironmentId === environment.id })),
      },
    });
  },

  dismissUndo(this: TrashHost) {
    this.undoEntryId = '';
  },

  forgetDeleted(this: TrashHost, entryId: string) {
    this.trash = this.trash.filter(entry => entry.id !== entryId);
    if (this.undoEntryId === entryId) this.undoEntryId = '';
  },

  trashForWorkspace(this: TrashHost, workspaceId: string, kinds: TrashKind[]) {
    return this.trash.filter(entry => entry.workspaceId === workspaceId && kinds.includes(entry.kind));
  },

  trashRestoreProblem(this: TrashHost, entry: TrashEntry): string {
    if (!this.workspaces.some(workspace => workspace.id === entry.workspaceId)) return 'Its workspace no longer exists.';
    if (entry.kind === 'request' || entry.kind === 'folder') {
      const owners = entryCollectionIds(entry);
      const missing = owners.filter(id => !this.collections.some(candidate => candidate.id === id));
      if (missing.length && owners.length === 1) return `Its collection “${entry.detail.split(' · ')[0]}” was deleted. Restore the collection first.`;
      if (missing.length) {
        const names = [...new Set(entry.requests.filter(({ request }) => missing.includes(request.collectionId)).map(({ request }) => request.collection))];
        return `${names.length === 1 ? 'Collection' : 'Collections'} “${names.join('”, “')}” ${names.length === 1 ? 'was' : 'were'} deleted. Restore ${names.length === 1 ? 'it' : 'them'} first.`;
      }
    }
    if (entry.kind === 'collection' && this.collections.some(candidate => candidate.id === entry.collectionId)) return 'This collection is already back.';
    if (entry.kind === 'environment' && this.environments.some(candidate => candidate.id === entry.environment?.environment.id)) return 'This environment is already back.';
    return '';
  },

  async restoreDeleted(this: TrashHost & { trashRestoreProblem: (entry: TrashEntry) => string }, entryId: string) {
    const entry = this.trash.find(candidate => candidate.id === entryId);
    if (!entry || !this.guardWorkspaceWritable('Restoring')) return false;
    const problem = this.trashRestoreProblem(entry);
    if (problem) {
      await this.openAlertDialog(`Cannot restore ${entry.kind}`, problem);
      return false;
    }
    const existing = new Set(this.requests.map(request => request.id));
    const requests = entry.requests.filter(({ request }) => !existing.has(request.id)).map(({ request, index }) => ({ item: clone(request), index }));

    if (entry.kind === 'collection' && entry.collection) {
      this.collections = insertAt(this.collections, [{ item: clone(entry.collection.collection), index: entry.collection.index }]);
    }
    if (entry.kind === 'request' || entry.kind === 'folder') {
      const owners = new Set(entryCollectionIds(entry));
      this.collections = this.collections.map(collection => {
        if (!owners.has(collection.id)) return collection;
        let next = collection;
        if (collection.id === entry.collectionId) for (const path of entry.folderPaths ?? []) next = addCollectionFolderPath(next, path);
        for (const { item } of requests) if (item.collectionId === collection.id) next = addCollectionFolderPath(next, item.folderPath);
        if (collection.id === entry.collectionId && entry.folderDefaults?.length) {
          const have = new Set((next.folderDefaults ?? []).map(folder => folder.path.join('\u0000')));
          const missing = entry.folderDefaults.filter(folder => !have.has(folder.path.join('\u0000')));
          if (missing.length) next = { ...next, folderDefaults: [...(next.folderDefaults ?? []), ...clone(missing)] };
        }
        return next;
      });
    }
    if (entry.folderIcons?.length) collectionIcons.restoreFolders(entry.workspaceId, entry.folderIcons);
    if (requests.length) this.requests = insertAt(this.requests, requests);
    const restoredById = new Map(requests.map(({ item }) => [item.id, item]));
    const pins = entry.pinnedTabs?.filter(({ item }) => restoredById.has(item));
    if (pins?.length) {
      for (const { item, edit } of pins) {
        const restored = restoredById.get(item);
        if (edit && restored) this.updateRequestDirtyState(item, { ...edit, folderPath: restored.folderPath });
      }
      this.setPinnedTabIds(insertAt(this.pinnedTabIds, pins));
    }
    const conversations = (entry.aiConversations ?? []).filter(([id]) => restoredById.has(id) && !this.aiConversations?.get(id)?.length);
    if (conversations.length && this.aiConversations) this.aiConversations = new Map([...this.aiConversations, ...conversations]);

    if (entry.kind === 'environment' && entry.environment) {
      const { environment, index, childIds, pins } = entry.environment;
      this.environments = insertAt(this.environments, [{ item: clone(environment), index }]);
      const children = new Set(childIds);
      this.changeEnvironmentsEverywhere(candidate => children.has(candidate.id) ? { ...candidate, parentId: environment.id } : candidate);
      const pinned = new Map(pins.map(pin => [pin.collectionId, pin.isDefault]));
      this.collections = this.collections.map(collection => {
        if (!pinned.has(collection.id) || collection.environmentIds?.includes(environment.id)) return collection;
        const isDefault = pinned.get(collection.id) && !collection.defaultEnvironmentId;
        return {
          ...collection,
          ...normalizeCollectionEnvironmentPins({
            environmentIds: [...(collection.environmentIds ?? []), environment.id],
            defaultEnvironmentId: isDefault ? environment.id : collection.defaultEnvironmentId,
          }),
        };
      });
    }

    this.trash = this.trash.filter(candidate => candidate.id !== entryId);
    if (this.undoEntryId === entryId) this.undoEntryId = '';
    await this.persistRequestStore();
    this.collectionImportToast = `Restored ${trashEntryLabel(entry).replace(/^\w/, letter => letter.toLowerCase())}`;
    setTimeout(() => { if (this.collectionImportToast.startsWith('Restored ')) this.collectionImportToast = ''; }, 1800);
    return true;
  },
};
