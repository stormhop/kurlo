import { SvelteMap } from 'svelte/reactivity';
import { defaultAppearance, isCustomAppearance, type CollectionAppearance } from './collectionIconSet';
import { folderIconKey, indexFolderIcons, mergeFolderIcons, readFolderIcons, replaceFolderIcon, takeFolderIcons, writeFolderIcons, type FolderIcon } from './folderIcons';
import type { Collection } from './types/models';

export type CollectionRef = Pick<Collection, 'id' | 'workspaceId'> & { folderPath?: string[] };
export type CollectionIconDraft = CollectionRef & { value: CollectionAppearance };

function folderKey(root: string, workspaceId: string) {
  return 'kurlo.folder-icons.v1.' + JSON.stringify([root, workspaceId]);
}

export class CollectionIcons {
  private key = '';
  private workspaceId = $state('');
  private saved = $state.raw(new SvelteMap<string, CollectionAppearance>());
  private root = '';
  private folders = $state.raw<FolderIcon[]>([]);
  private pending = new SvelteMap<string, FolderIcon[]>();
  draft = $state<CollectionIconDraft | null>(null);
  private index = $derived.by(() => {
    const draft = this.draft;
    const preview = draft?.folderPath?.length ? { id: draft.id, folderPath: draft.folderPath, value: draft.value } : undefined;
    return indexFolderIcons(this.folders, preview);
  });

  load(root: string, workspaceId: string) {
    const key = 'kurlo.collection-icons.v1.' + JSON.stringify([root, workspaceId]);
    if (key === this.key) return;
    this.key = key;
    if (this.root !== root) this.pending.clear();
    this.root = root;
    this.workspaceId = workspaceId;
    this.folders = this.pending.get(workspaceId) ?? readFolderIcons(folderKey(root, workspaceId));
    this.draft = null;
    const saved = new SvelteMap<string, CollectionAppearance>();
    try {
      const raw = JSON.parse(localStorage.getItem(key) ?? '{}');
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        for (const [id, value] of Object.entries(raw)) {
          if (id && isCustomAppearance(value)) saved.set(id, { icon: value.icon, color: value.color });
        }
      }
    } catch {}
    this.saved = saved;
  }

  isEditing({ id, workspaceId, folderPath = [] }: CollectionRef) {
    const draft = this.draft;
    return Boolean(draft && draft.id === id && draft.workspaceId === workspaceId
      && folderIconKey(id, draft.folderPath ?? []) === folderIconKey(id, folderPath));
  }

  showFolderIcons({ id, workspaceId, folderPath }: CollectionRef) {
    return Boolean(folderPath?.length && workspaceId === this.workspaceId && this.index.parents.has(folderIconKey(id, folderPath.slice(0, -1))));
  }

  get(collection: CollectionRef): CollectionAppearance {
    if (!collection.id || collection.workspaceId !== this.workspaceId) return defaultAppearance;
    if (collection.folderPath?.length) return this.index.values.get(folderIconKey(collection.id, collection.folderPath)) ?? defaultAppearance;
    if (this.draft && this.isEditing(collection)) return this.draft.value;
    return this.saved.get(collection.id) ?? defaultAppearance;
  }

  has(collection: CollectionRef) {
    return isCustomAppearance(this.get(collection));
  }

  edit(collection: CollectionRef) {
    if (!collection.id || !this.workspaceId || this.workspaceId !== collection.workspaceId) return;
    const { id, workspaceId, folderPath } = collection;
    this.draft = { id, workspaceId, folderPath: folderPath?.length ? [...folderPath] : undefined, value: { ...this.get(collection) } };
  }

  save() {
    if (!this.draft) return false;
    const { id, folderPath, value } = this.draft;
    if (folderPath?.length) {
      const next = replaceFolderIcon(this.folders, { id, folderPath: [...folderPath], value: { ...value } });
      if (!writeFolderIcons(folderKey(this.root, this.workspaceId), next)) return false;
      this.pending.delete(this.workspaceId);
      this.folders = next;
      this.draft = null;
      return true;
    }
    if (!this.writeSaved(id, value)) return false;
    this.draft = null;
    return true;
  }

  private writeSaved(id: string, value: CollectionAppearance) {
    const next = new SvelteMap(this.saved);
    if (isCustomAppearance(value)) next.set(id, { ...value });
    else next.delete(id);
    try {
      if (next.size) localStorage.setItem(this.key, JSON.stringify(Object.fromEntries(next)));
      else localStorage.removeItem(this.key);
    } catch {
      return false;
    }
    this.saved = next;
    return true;
  }

  pendingFolderWrite() {
    if (!this.pending.size) return;
    const pending = [...this.pending];
    const root = this.root;
    return () => {
      for (const [workspaceId, entries] of pending) {
        if (this.root !== root || !this.pending.has(workspaceId)) continue;
        if (writeFolderIcons(folderKey(root, workspaceId), entries) && this.pending.get(workspaceId) === entries) {
          this.pending.delete(workspaceId);
        }
      }
    };
  }

  private updateFolders(workspaceId: string, change: (entries: FolderIcon[]) => FolderIcon[]) {
    const current = workspaceId === this.workspaceId ? this.folders : this.pending.get(workspaceId) ?? readFolderIcons(folderKey(this.root, workspaceId));
    const next = change(current);
    if (next === current) return;
    if (workspaceId === this.workspaceId) this.folders = next;
    this.pending.set(workspaceId, next);
  }

  renameFolder({ workspaceId, id }: CollectionRef, from: string[], to: string[]) {
    this.updateFolders(workspaceId, entries => {
      const { kept, removed } = takeFolderIcons(entries, id, from);
      if (!removed.length) return entries;
      const moved = removed.map(entry => ({ ...entry, folderPath: [...to, ...entry.folderPath.slice(from.length)] }));
      return [...kept, ...moved];
    });
  }

  copyFolders({ workspaceId, id }: CollectionRef, from: string[], targetId: string, to: string[]) {
    this.updateFolders(workspaceId, entries => {
      const { removed } = takeFolderIcons(entries, id, from);
      if (!removed.length) return entries;
      const copies = removed.map(entry => ({ id: targetId, folderPath: [...to, ...entry.folderPath.slice(from.length)], value: { ...entry.value } }));
      return mergeFolderIcons(entries, copies);
    });
  }

  copyCollection(source: CollectionRef, targetId: string) {
    const value = source.workspaceId === this.workspaceId ? this.saved.get(source.id) : undefined;
    if (value) this.writeSaved(targetId, value);
    this.copyFolders(source, [], targetId, []);
  }

  detachFolders({ workspaceId, id }: CollectionRef, path: string[]) {
    let icons: FolderIcon[] = [];
    this.updateFolders(workspaceId, entries => {
      const { kept, removed } = takeFolderIcons(entries, id, path);
      icons = removed;
      return removed.length ? kept : entries;
    });
    return icons;
  }

  restoreFolders(workspaceId: string, icons: FolderIcon[]) {
    if (icons.length) this.updateFolders(workspaceId, entries => mergeFolderIcons(entries, icons));
  }
}

export const collectionIcons = new CollectionIcons();
