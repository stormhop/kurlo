import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { backend, TestApp } from './support/appIntegration';
import { makeCollection, makeWorkspace, normalizeSavedRequest } from '../lib/normalizers';
import { CollectionIcons, collectionIcons, type CollectionRef } from '../lib/collectionIcons.svelte';
import { defaultAppearance, type CollectionAppearance } from '../lib/collectionIconSet';
import { emptyFolderDefaults } from '../lib/collectionDefaults';

const storage = new Map<string, string>();
const card: CollectionAppearance = { icon: 'Card', color: 'green' };
const key: CollectionAppearance = { icon: 'Key', color: 'pink' };
const ref = { workspaceId: 'ws', id: 'api' };

function load(root = '/root', workspaceId = ref.workspaceId) {
  const icons = new CollectionIcons();
  icons.load(root, workspaceId);
  return icons;
}

function set(icons: CollectionIcons, target: CollectionRef, value: CollectionAppearance) {
  icons.edit(target);
  icons.draft!.value = value;
  expect(icons.save()).toBe(true);
}

beforeEach(() => {
  storage.clear();
  vi.stubGlobal('localStorage', {
    getItem: (id: string) => storage.get(id) ?? null,
    setItem: (id: string, value: string) => storage.set(id, value),
    removeItem: (id: string) => storage.delete(id),
  });
});

afterEach(() => vi.unstubAllGlobals());

async function tree() {
  const app = new TestApp() as TestApp & Record<string, any>;
  const workspace = makeWorkspace('Test');
  const api = makeCollection(workspace.id, 'API');
  const folderPath = ['Orders', 'Drafts'];
  app.workspaces = [workspace];
  app.activeWorkspaceId = workspace.id;
  app.collections = [{ ...api, folderPaths: [['Orders'], folderPath, [...folderPath, 'Blank']], folderDefaults: [emptyFolderDefaults(folderPath)] }];
  app.requests = [normalizeSavedRequest({ id: 'req', name: 'GET', collectionId: api.id, folderPath, url: 'https://example.test/initial' }, app.collections, workspace.id)];
  await app.persistRequestStore();
  collectionIcons.load('/root', workspace.id);
  set(collectionIcons, { ...api, folderPath }, card);
  return { app, api, folderPath };
}

describe('folder icon identity', () => {
  it('distinguishes path segments, collection ids, workspace ids and physical roots', () => {
    const icons = load();
    const first = { ...ref, folderPath: ['A/B', 'C'] };
    const second = { ...ref, folderPath: ['A', 'B', 'C'] };
    const foreign = { ...first, id: 'other' };
    set(icons, ref, card);
    set(icons, first, key);
    set(icons, second, card);
    expect(icons.get(ref)).toEqual(card);
    expect(icons.get(foreign)).toEqual(defaultAppearance);
    expect(load('/other').get(first)).toEqual(defaultAppearance);
    expect(load('/root', 'other').get({ ...first, workspaceId: 'other' })).toEqual(defaultAppearance);
    expect(load().get(first)).toEqual(key);
    expect(load().get(second)).toEqual(card);
    expect(icons.showFolderIcons({ ...ref, folderPath: ['A/B', 'D'] })).toBe(true);
    expect(icons.showFolderIcons({ ...ref, folderPath: ['A', 'D'] })).toBe(false);
  });

  it('moves deep icons once, leaving similar names and other collections untouched', () => {
    const icons = load();
    const path = ['Заказы', 'A/B', 'C:D', '__proto__'];
    const neighbor = { ...ref, folderPath: ['Заказы+', 'A/B'] };
    const other = { ...ref, id: 'other', folderPath: path };
    set(icons, { ...ref, folderPath: path }, key);
    set(icons, neighbor, card);
    set(icons, other, card);
    icons.renameFolder(ref, ['Заказы'], ['Продажи']);
    icons.pendingFolderWrite()?.();
    const reopened = load();
    expect(reopened.has({ ...ref, folderPath: path })).toBe(false);
    expect(reopened.get({ ...ref, folderPath: ['Продажи', ...path.slice(1)] })).toEqual(key);
    expect(reopened.get(neighbor)).toEqual(card);
    expect(reopened.get(other)).toEqual(card);
  });

  it('restores a detached subtree in its own workspace when Undo is pressed from another one', () => {
    const icons = load();
    const target = { ...ref, folderPath: ['A'] };
    set(icons, target, card);
    const removed = icons.detachFolders(ref, ['A']);
    icons.pendingFolderWrite()?.();
    expect(load().has(target)).toBe(false);
    icons.load('/root', 'other');
    const other = { ...target, workspaceId: 'other' };
    set(icons, other, key);
    icons.restoreFolders('ws', removed);
    icons.pendingFolderWrite()?.();
    expect(icons.get(other)).toEqual(key);
    expect(load().get(target)).toEqual(card);
  });

  it('skips broken paths and unknown identifiers in stored preferences', () => {
    const target = { ...ref, folderPath: ['A'] };
    set(load(), target, card);
    const [id] = storage.keys();
    for (const raw of ['{', 'null', '{}', '[null]', '[{"id":"api","folderPath":[2]}]', '[{"id":"api","folderPath":["A"],"value":{"icon":"toString","color":"green"}}]']) {
      storage.set(id, raw);
      expect(load().has(target)).toBe(false);
    }
  });

  it('keeps unsaved manual edits and draft destinations inside the renamed folder', async () => {
    const { app, api, folderPath } = await tree();
    app.autosave = false;
    app.dirtyRequestIds = new Set(['req']);
    app.unsavedRequestSnapshots.set('req', { ...app.requests[0], url: 'https://example.test/edited' });
    app.draftTargets.set('draft', { collectionId: api.id, folderPath });
    await app.renameFolder(api.id, ['Orders'], 'Sales');
    const path = ['Sales', 'Drafts'];
    expect(backend.state.savedStores.at(-1)?.requests[0]).toMatchObject({ folderPath: path, url: 'https://example.test/initial' });
    expect(app.unsavedRequestSnapshots.get('req')).toMatchObject({ folderPath: path, url: 'https://example.test/edited' });
    expect(app.draftTargets.get('draft')?.folderPath).toEqual(path);
    expect(app.dirtyRequestIds.has('req')).toBe(true);
    expect(collectionIcons.get({ ...api, folderPath: path })).toEqual(card);
  });

  it('moves deleted child defaults, request and icon paths when the parent changes twice', async () => {
    const { app, api, folderPath } = await tree();
    await app.deleteFolder(api.id, folderPath);
    await app.renameFolder(api.id, ['Orders'], 'Intermediate');
    await app.renameFolder(api.id, ['Intermediate'], 'Sales');
    await app.restoreDeleted(app.trash[0].id);
    const path = ['Sales', 'Drafts'];
    expect(app.collections[0].folderPaths).toContainEqual([...path, 'Blank']);
    expect(app.collections[0].folderDefaults?.[0].path).toEqual(path);
    expect(app.requests[0].folderPath).toEqual(path);
    expect(load('/root', api.workspaceId).get({ ...api, folderPath: path })).toEqual(card);
  });
});

describe('folder icon persistence', () => {
  it('only writes a rename after the workspace save, even across a workspace switch', () => {
    const icons = load();
    const before = { ...ref, folderPath: ['A'] };
    const after = { ...ref, folderPath: ['B'] };
    set(icons, before, key);
    icons.renameFolder(ref, ['A'], ['B']);
    const commit = icons.pendingFolderWrite();
    expect(load().get(before)).toEqual(key);
    expect(icons.get(after)).toEqual(key);
    icons.load('/root', 'other');
    commit?.();
    expect(load().get(after)).toEqual(key);
    expect(load().has(before)).toBe(false);
    expect(icons.pendingFolderWrite()).toBeUndefined();
  });

  it('does not let a late write replace a newer choice or touch another root', () => {
    const icons = load();
    set(icons, { ...ref, folderPath: ['A'] }, key);
    icons.renameFolder(ref, ['A'], ['B']);
    const late = icons.pendingFolderWrite();
    const target = { ...ref, folderPath: ['B'] };
    set(icons, target, card);
    late?.();
    expect(load().get(target)).toEqual(card);
    icons.detachFolders(ref, ['B']);
    const detach = icons.pendingFolderWrite();
    icons.load('/other', ref.workspaceId);
    set(icons, target, key);
    detach?.();
    expect(load('/other').get(target)).toEqual(key);
  });

  it('keeps the previous selection when the device rejects a write', () => {
    const icons = load();
    const target = { ...ref, folderPath: ['A'] };
    set(icons, target, key);
    vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => { throw new Error('Quota'); });
    icons.edit(target);
    icons.draft!.value = card;
    expect(icons.save()).toBe(false);
    icons.draft = null;
    expect(icons.get(target)).toEqual(key);
    expect(load().get(target)).toEqual(key);
  });
});
