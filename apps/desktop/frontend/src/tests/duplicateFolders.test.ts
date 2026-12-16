import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { backend, TestApp, row } from './support/appIntegration';
import { makeCollection, makeWorkspace, normalizeSavedRequest } from '../lib/normalizers';
import { emptyFolderDefaults } from '../lib/collectionDefaults';
import { collectionIcons } from '../lib/collectionIcons.svelte';
import { copyName } from '../lib/collections';
import { NAME_MAX_LENGTH } from '../lib/constants';
import type { CollectionAppearance } from '../lib/collectionIconSet';
import type { Collection, SavedRequest } from '../lib/types/models';

const storage = new Map<string, string>();
const card: CollectionAppearance = { icon: 'Card', color: 'green' };

beforeEach(() => {
  storage.clear();
  vi.stubGlobal('localStorage', {
    getItem: (id: string) => storage.get(id) ?? null,
    setItem: (id: string, value: string) => storage.set(id, value),
    removeItem: (id: string) => storage.delete(id),
  });
});

afterEach(() => vi.unstubAllGlobals());

async function shop() {
  backend.state.savedStores = [];
  const app = new TestApp() as TestApp & Record<string, any>;
  const workspace = makeWorkspace('Shop');
  app.workspaces = [workspace];
  app.activeWorkspaceId = workspace.id;
  const api = makeCollection(workspace.id, 'API');
  const other = makeCollection(workspace.id, 'Other');
  const ordersDefaults = { ...emptyFolderDefaults(['Orders'], 'folder-orders'), headers: [row('X-Scope', 'orders')] };
  app.collections = [{
    ...api,
    folderPaths: [['Orders'], ['Orders', 'Refunds'], ['Orders', 'Empty'], ['Users']],
    folderDefaults: [ordersDefaults],
    defaults: { ...api.defaults, headers: [row('X-Team', 'core')] },
    environmentIds: [],
    openapi: { source: 'https://shop.test/openapi.json' },
    loadTests: [],
  }, other];
  const request = (id: string, folderPath: string[] = [], collection: Collection = api) => normalizeSavedRequest({
    id, name: id, method: 'POST', url: `{{baseUrl}}/${id}`, collectionId: collection.id, collection: collection.name, folderPath,
    headers: [row('Accept', 'application/json')], preRequestScriptJs: `pm.variables.set("id", "${id}")`,
  }, app.collections, workspace.id);
  app.requests = [request('list', ['Orders']), request('refund', ['Orders', 'Refunds']), request('me', ['Users']), request('root'), request('x', [], other)];
  await app.persistRequestStore();
  collectionIcons.load('/root', workspace.id);
  return { app, api, other };
}

const stored = () => backend.state.savedStores.at(-1)!;

describe('duplicate a folder', () => {
  it('copies requests, subfolders, folder settings and icons next to the original', async () => {
    const { app, api } = await shop();
    collectionIcons.edit({ ...api, folderPath: ['Orders', 'Refunds'] });
    collectionIcons.draft!.value = card;
    collectionIcons.save();
    const persist = vi.spyOn(app, 'persistRequestStore');

    await app.duplicateFolder(api.id, ['Orders']);

    expect(persist).toHaveBeenCalledTimes(1);
    const collection = app.collections.find((candidate: Collection) => candidate.id === api.id);
    expect(collection.folderPaths).toEqual(expect.arrayContaining([['Orders Copy'], ['Orders Copy', 'Refunds'], ['Orders Copy', 'Empty']]));
    expect(collection.folderPaths).toEqual(expect.arrayContaining([['Orders'], ['Orders', 'Refunds'], ['Orders', 'Empty'], ['Users']]));
    const copies = app.requests.filter((req: SavedRequest) => req.folderPath?.[0] === 'Orders Copy');
    expect(copies.map((req: SavedRequest) => [req.name, req.folderPath])).toEqual([['list', ['Orders Copy']], ['refund', ['Orders Copy', 'Refunds']]]);
    expect(copies.every((req: SavedRequest) => !['list', 'refund'].includes(req.id) && req.collectionId === api.id)).toBe(true);
    expect(copies[1]).toMatchObject({ method: 'POST', url: '{{baseUrl}}/refund', preRequestScriptJs: 'pm.variables.set("id", "refund")' });
    expect(copies[1].headers.find((header: { key: string }) => header.key === 'Accept')?.value).toBe('application/json');
    expect(app.requests.filter((req: SavedRequest) => req.folderPath?.[0] === 'Orders').map((req: SavedRequest) => req.id)).toEqual(['list', 'refund']);

    const defaults = collection.folderDefaults.find((folder: { path: string[] }) => folder.path.join('/') === 'Orders Copy');
    expect(defaults.id).not.toBe('folder-orders');
    expect(defaults.headers[0]).toMatchObject({ key: 'X-Scope', value: 'orders' });
    defaults.headers[0].value = 'changed';
    expect(collection.folderDefaults.find((folder: { id: string }) => folder.id === 'folder-orders').headers[0].value).toBe('orders');

    expect(app.folderCollapseState[app.folderCollapseKey(api.id, ['Orders Copy'])]).toBe(false);
    expect(collectionIcons.get({ ...api, folderPath: ['Orders Copy', 'Refunds'] })).toEqual(card);
    expect(stored().requests.filter((req: SavedRequest) => req.folderPath?.[0] === 'Orders Copy')).toHaveLength(2);
  });

  it('picks a free name and keeps nested copies at their level', async () => {
    const { app, api } = await shop();
    await app.duplicateFolder(api.id, ['Orders']);
    await app.duplicateFolder(api.id, ['Orders']);
    await app.duplicateFolder(api.id, ['Orders', 'Refunds']);
    const paths = app.collections.find((candidate: Collection) => candidate.id === api.id).folderPaths.map((path: string[]) => path.join('/'));
    expect(paths).toEqual(expect.arrayContaining(['Orders Copy', 'Orders Copy 2', 'Orders/Refunds Copy']));
    expect(app.requests.filter((req: SavedRequest) => req.folderPath?.join('/') === 'Orders/Refunds Copy').map((req: SavedRequest) => req.name)).toEqual(['refund']);
  });

  it('copies unsaved edits in manual save mode and skips drafts', async () => {
    const { app, api } = await shop();
    app.autosave = false;
    app.requests = [...app.requests, { ...app.requestsById.get('list'), id: 'draft', isDraft: true }];
    app.dirtyRequestIds = new Set(['list']);
    app.unsavedRequestSnapshots.set('list', { ...app.requestsById.get('list'), url: '{{baseUrl}}/edited' });
    await app.duplicateFolder(api.id, ['Orders']);
    const copies = app.requests.filter((req: SavedRequest) => req.folderPath?.[0] === 'Orders Copy');
    expect(copies.map((req: SavedRequest) => req.url)).toEqual(['{{baseUrl}}/edited', '{{baseUrl}}/refund']);
    expect(app.requestsById.get('list').url).toBe('{{baseUrl}}/list');
  });

  it('does nothing in a read-only workspace', async () => {
    const { app, api } = await shop();
    vi.spyOn(app, 'guardWorkspaceWritable').mockReturnValue(false);
    const before = app.requests.length;
    await app.duplicateFolder(api.id, ['Orders']);
    expect(app.requests).toHaveLength(before);
  });
});

describe('examples of copied requests', () => {
  it('get their own ids so the workspace still saves', async () => {
    const { app, api } = await shop();
    const example = (id: string, requestId: string) => ({ id, requestId, name: 'Created', filesystemName: 'created', source: 'manual', createdAt: 1, snapshot: {}, response: { statusCode: 201 } });
    app.requests = app.requests.map((req: SavedRequest) => req.id === 'refund' ? normalizeSavedRequest({ ...req, examples: [example('ex-refund', 'refund')] }, app.collections, app.activeWorkspaceId) : req);

    await app.duplicateFolder(api.id, ['Orders']);
    await app.duplicateRequest('refund');
    app.copiedRequestItem = app.requestsById.get('refund');
    await app.pasteCopiedRequestItem();
    await app.duplicateCollection(api.id);

    const withExamples = app.requests.filter((req: SavedRequest) => req.examples?.length);
    expect(withExamples).toHaveLength(8);
    const ids = withExamples.flatMap((req: SavedRequest) => req.examples!.map(item => item.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const req of withExamples) {
      expect(req.examples!.every(item => item.requestId === req.id)).toBe(true);
      if (req.id !== 'refund') expect(req.examples![0].filesystemName).toBe('');
    }
    expect(app.requestsById.get('refund').examples[0]).toMatchObject({ id: 'ex-refund', requestId: 'refund', filesystemName: 'created' });
  });
});

describe('duplicates alongside pins, trash and manual save', () => {
  it('leaves pins on the original and restores a deleted copy with its icons', async () => {
    const { app, api } = await shop();
    app.requestFiles = { root: '/root', review: async () => true, entries: new Map() };
    app.openRequestIds = [...new Set([...app.openRequestIds, 'list'])];
    app.toggleTabPin('list');
    expect(app.pinnedTabIds).toEqual(['list']);
    collectionIcons.edit({ ...api, folderPath: ['Orders'] });
    collectionIcons.draft!.value = card;
    collectionIcons.save();

    await app.duplicateFolder(api.id, ['Orders']);
    expect(app.pinnedTabIds).toEqual(['list']);
    const copyIds = app.requests.filter((req: SavedRequest) => req.folderPath?.[0] === 'Orders Copy').map((req: SavedRequest) => req.id);
    expect(copyIds).toHaveLength(2);
    expect(collectionIcons.get({ ...api, folderPath: ['Orders Copy'] })).toEqual(card);

    vi.spyOn(app, 'openConfirmDialog').mockResolvedValue(true);
    await app.deleteFolder(api.id, ['Orders Copy']);
    expect(app.requests.some((req: SavedRequest) => copyIds.includes(req.id))).toBe(false);
    expect(collectionIcons.get({ ...api, folderPath: ['Orders Copy'] })).not.toEqual(card);
    expect(collectionIcons.get({ ...api, folderPath: ['Orders'] })).toEqual(card);
    expect(await app.restoreDeleted(app.trash[0].id)).toBe(true);
    expect(app.requests.filter((req: SavedRequest) => copyIds.includes(req.id))).toHaveLength(2);
    expect(collectionIcons.get({ ...api, folderPath: ['Orders Copy'] })).toEqual(card);
    expect(app.pinnedTabIds).toEqual(['list']);
  });

  it('saves the copy at once in manual save mode', async () => {
    const { app, api } = await shop();
    app.autosave = false;
    await app.duplicateFolder(api.id, ['Users']);
    await app.duplicateCollection(api.id);
    expect(stored().requests.filter((req: SavedRequest) => req.collectionId === api.id && req.folderPath?.[0] === 'Users Copy')).toHaveLength(1);
    expect(stored().collections.map((collection: Collection) => collection.name)).toContain('API Copy');
    expect(app.dirtyRequestIds.size).toBe(0);
  });

  it('ignores invalid collections and empty paths', async () => {
    const { app, api } = await shop();
    app.collections = app.collections.map((collection: Collection) => collection.id === api.id ? { ...collection, isInvalid: true } : collection);
    const before = [app.collections.length, app.requests.length];
    await app.duplicateCollection(api.id);
    await app.duplicateFolder(api.id, ['Orders']);
    await app.duplicateFolder('missing', ['Orders']);
    expect([app.collections.length, app.requests.length]).toEqual(before);
  });
});

describe('duplicate a collection', () => {
  it('copies every request, folder and setting into a new collection after the original', async () => {
    const { app, api, other } = await shop();
    collectionIcons.edit(api);
    collectionIcons.draft!.value = card;
    collectionIcons.save();

    await app.duplicateCollection(api.id);

    expect(app.collections.map((collection: Collection) => collection.name)).toEqual(['API', 'API Copy', 'Other']);
    const copy = app.collections[1];
    expect(copy.id).not.toBe(api.id);
    expect(copy.filesystemName).not.toBe(api.filesystemName);
    expect(copy.folderPaths).toEqual(app.collections[0].folderPaths);
    expect(copy.defaults.headers[0]).toMatchObject({ key: 'X-Team', value: 'core' });
    expect(copy.folderDefaults[0]).toMatchObject({ path: ['Orders'] });
    expect(copy.folderDefaults[0].id).not.toBe('folder-orders');
    expect(copy.openapi).toBeUndefined();
    expect(copy.loadTests).toBeUndefined();
    const copies = app.requests.filter((req: SavedRequest) => req.collectionId === copy.id);
    expect(copies.map((req: SavedRequest) => [req.name, req.folderPath, req.collection])).toEqual([
      ['list', ['Orders'], 'API Copy'],
      ['refund', ['Orders', 'Refunds'], 'API Copy'],
      ['me', ['Users'], 'API Copy'],
      ['root', [], 'API Copy'],
    ]);
    expect(app.requests.filter((req: SavedRequest) => req.collectionId === api.id)).toHaveLength(4);
    expect(app.requests.filter((req: SavedRequest) => req.collectionId === other.id)).toHaveLength(1);
    expect(collectionIcons.get(copy)).toEqual(card);
    expect(stored().collections.map((collection: Collection) => collection.name)).toEqual(['API', 'API Copy', 'Other']);

    await app.duplicateCollection(api.id);
    expect(app.collections.map((collection: Collection) => collection.name)).toEqual(['API', 'API Copy 2', 'API Copy', 'Other']);
  });
});

describe('setNextRequest in copies', () => {
  const script = (target: string) => `pm.execution.setNextRequest("${target}");`;

  it('points copied ids at the copies and offers the copy for renaming', async () => {
    const { app, api } = await shop();
    app.requests = app.requests.map((req: SavedRequest) => req.id === 'list' ? { ...req, testScriptJs: `${script('refund')}\npostman.setNextRequest('me');` } : req);
    app.collections = app.collections.map((collection: Collection) => collection.id === api.id
      ? { ...collection, defaults: { ...collection.defaults, testScriptJs: script('root') }, folderDefaults: [{ ...collection.folderDefaults![0], preRequestScriptJs: script('list') }] }
      : collection);

    await app.duplicateCollection(api.id);

    const copy = app.collections[1];
    const copies = app.requests.filter((req: SavedRequest) => req.collectionId === copy.id);
    const idOf = (name: string) => copies.find((req: SavedRequest) => req.name === name)!.id;
    expect(copies.find((req: SavedRequest) => req.name === 'list')!.testScriptJs).toBe(`${script(idOf('refund'))}\npostman.setNextRequest('${idOf('me')}');`);
    expect(copy.defaults.testScriptJs).toBe(script(idOf('root')));
    expect(copy.folderDefaults[0].preRequestScriptJs).toBe(script(idOf('list')));
    expect(app.requests.find((req: SavedRequest) => req.id === 'list')!.testScriptJs).toContain(script('refund'));
    expect(app.alerts).toEqual([]);
    expect(app.sidebarRenameTarget).toEqual({ collectionId: copy.id, folderPath: [] });
  });

  it('remaps ids inside the copied folder, keeps the rest and warns about shared names', async () => {
    const { app, api } = await shop();
    app.requests = app.requests.map((req: SavedRequest) => req.id === 'list' ? { ...req, testScriptJs: `${script('refund')}\n${script('me')}\n${script('list')}\npm.execution.setNextRequest(\`\${next}\`);` } : req);
    app.requests = app.requests.map((req: SavedRequest) => req.id === 'refund' ? { ...req, name: 'Refund order' } : req);
    app.requests = app.requests.map((req: SavedRequest) => req.id === 'list' ? { ...req, preRequestScriptJs: script('Refund order') } : req);

    await app.duplicateFolder(api.id, ['Orders']);

    const copies = app.requests.filter((req: SavedRequest) => req.folderPath?.[0] === 'Orders Copy');
    const refund = copies.find((req: SavedRequest) => req.name === 'Refund order')!;
    const list = copies.find((req: SavedRequest) => req.name === 'list')!;
    expect(list.testScriptJs).toBe(`${script(refund.id)}\n${script('me')}\n${script(list.id)}\npm.execution.setNextRequest(\`\${next}\`);`);
    expect(list.preRequestScriptJs).toBe(script('Refund order'));
    expect(app.alerts).toHaveLength(1);
    expect(app.alerts[0].title).toBe('Check setNextRequest in the copy');
    expect(app.alerts[0].message).toContain('Orders Copy / list: setNextRequest("Refund order")');
    expect(app.sidebarRenameTarget).toEqual({ collectionId: api.id, folderPath: ['Orders Copy'] });
  });
});

describe('copy names', () => {
  it('stays within the name limit', () => {
    const long = 'a'.repeat(NAME_MAX_LENGTH);
    const name = copyName(long, candidate => candidate.endsWith(' Copy'));
    expect(name.length).toBeLessThanOrEqual(NAME_MAX_LENGTH);
    expect(name.endsWith(' Copy 2')).toBe(true);
  });
});
