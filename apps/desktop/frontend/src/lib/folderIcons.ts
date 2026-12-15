import { isCustomAppearance, type CollectionAppearance } from './collectionIconSet';
import { folderPathStartsWith } from './collections';

export type FolderIcon = { id: string; folderPath: string[]; value: CollectionAppearance };

export function folderIconKey(id: string, path: string[]) {
  return JSON.stringify([id, ...path]);
}

export function readFolderIcons(key: string): FolderIcon[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter(item => item && typeof item.id === 'string' && item.id
      && Array.isArray(item.folderPath) && item.folderPath.length
      && item.folderPath.every((part: unknown) => typeof part === 'string' && part.trim())
      && isCustomAppearance(item.value));
  } catch {
    return [];
  }
}

export function writeFolderIcons(key: string, entries: FolderIcon[]) {
  try {
    if (entries.length) localStorage.setItem(key, JSON.stringify(entries));
    else localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function indexFolderIcons(entries: FolderIcon[], preview?: FolderIcon) {
  const values = new Map<string, CollectionAppearance>();
  const parents = new Set<string>();
  const visible = preview ? replaceFolderIcon(entries, preview) : entries;
  for (const { id, folderPath, value } of visible) {
    values.set(folderIconKey(id, folderPath), value);
    parents.add(folderIconKey(id, folderPath.slice(0, -1)));
  }
  return { values, parents };
}

export function replaceFolderIcon(entries: FolderIcon[], entry: FolderIcon) {
  const key = folderIconKey(entry.id, entry.folderPath);
  const next = entries.filter(item => folderIconKey(item.id, item.folderPath) !== key);
  if (isCustomAppearance(entry.value)) next.push(entry);
  return next;
}

export function takeFolderIcons(entries: FolderIcon[], id: string, path: string[]) {
  const removed: FolderIcon[] = [];
  const kept = entries.filter(entry => {
    if (entry.id !== id || (path.length && !folderPathStartsWith(entry.folderPath, path))) return true;
    removed.push(entry);
    return false;
  });
  return { removed, kept };
}

export function mergeFolderIcons(entries: FolderIcon[], restored: FolderIcon[]) {
  const current = new Set(entries.map(entry => folderIconKey(entry.id, entry.folderPath)));
  return [...entries, ...restored.filter(entry => !current.has(folderIconKey(entry.id, entry.folderPath)))];
}
