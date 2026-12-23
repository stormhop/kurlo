import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCollection, makeWorkspace, normalizeSavedRequest } from '../lib/normalizers';
import { vm } from '../lib/stores/app.svelte';

const bridge = vi.hoisted(() => ({
  loadWorkspace: vi.fn(),
  saveRequestStore: vi.fn(async (_payload: string) => ({ ok: true })),
  cancelQuit: vi.fn(async () => {}),
  confirmQuit: vi.fn(async () => {}),
}));
vi.mock('../lib/backend', async original => ({ ...await original<object>(), ...bridge }));

const workspace = makeWorkspace('Test');
const collection = makeCollection(workspace.id, 'API');
const saved = (url: string) => normalizeSavedRequest({ id: 'one', name: 'One', url, collectionId: collection.id }, [collection], workspace.id);

function onDisk(url: string) {
  bridge.loadWorkspace.mockResolvedValue({
    root: '/test',
    diagnostics: [],
    payload: JSON.stringify({ workspaces: [workspace], activeWorkspaceId: workspace.id, collections: [collection], requests: [saved(url)], environments: [], activeId: 'one', openIds: ['one'] }),
  });
}

async function openDraft(url: string) {
  await vm.openNewDraft(vm.blankSavedRequest('', 'http'));
  vm.url = url;
  await vm.persistActiveRequestNow();
  return vm.activeRequestId;
}

beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubGlobal('window', {});
  vm.autosave = true;
  vm.clearExternalWorkspaceChangePending();
  vm.requests = [];
  vm.openRequestIds = [];
  vm.draftRequestIds = new Set();
  onDisk('https://old.example.test');
  await vm.loadRequestWorkspace();
});

afterEach(() => {
  vm.cancelPersistTimersOnly();
  vm.clearExternalWorkspaceChangePending();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('files changed outside Kurlo', () => {
  it.each([true, false])('load at once and leave an unsaved draft usable (autosave %s)', async autosave => {
    vm.autosave = autosave;
    const draftId = await openDraft('https://draft.example.test');
    onDisk('https://new.example.test');
    await vm.handleExternalWorkspaceChange('git pull');

    expect(vm.externalWorkspaceChangePending).toBe(false);
    expect(vm.requestsById.get('one')?.url).toBe('https://new.example.test');
    expect(vm.activeRequestId).toBe(draftId);
    expect(vm.url).toBe('https://draft.example.test');
    expect(vm.openRequestIds).toEqual(['one', draftId]);

    vi.spyOn(vm, 'openSelectDialog').mockResolvedValue(collection.id);
    expect(await vm.saveDraftToCollection(draftId)).toBe(true);
    expect(vm.requestsById.get(draftId)).toMatchObject({ isDraft: false, url: 'https://draft.example.test' });
  });

  it('keep the open tool in front of an unsaved draft', async () => {
    const draftId = await openDraft('https://draft.example.test');
    vm.topView = 'cookies';
    await vm.handleExternalWorkspaceChange('git pull');
    expect(vm.topView).toBe('cookies');
    expect(vm.activeRequestId).toBe(draftId);
  });

  it('wait for unsaved edits of a saved request without trapping drafts or quit', async () => {
    vm.autosave = false;
    vm.applySavedRequest(vm.requestsById.get('one')!);
    vm.url = 'https://edited.example.test';
    await vm.persistActiveRequestNow();
    const draftId = await openDraft('https://draft.example.test');
    onDisk('https://new.example.test');
    await vm.handleExternalWorkspaceChange('git pull');

    expect(vm.externalWorkspaceChangePending).toBe(true);
    expect(vm.requestForEditing('one')?.url).toBe('https://edited.example.test');

    const confirm = vi.spyOn(vm, 'openConfirmDialog').mockResolvedValueOnce(false).mockResolvedValue(true);
    await vm.closeRequestTab(draftId);
    expect(vm.requestsById.has(draftId)).toBe(true);
    await vm.closeRequestTab(draftId);
    expect(vm.requestsById.has(draftId)).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(vm.requestForEditing('one')?.url).toBe('https://edited.example.test');

    vi.spyOn(vm, 'openSaveChangesDialog').mockResolvedValue('discard');
    await vm.reviewDraftsBeforeQuit();
    expect(bridge.confirmQuit).toHaveBeenCalledTimes(1);
    expect(vm.externalWorkspaceChangePending).toBe(false);
    expect(vm.requestsById.get('one')?.url).toBe('https://new.example.test');
  });

  it('let a draft be discarded while workspace files need fixing', async () => {
    const draftId = await openDraft('https://draft.example.test');
    vm.workspaceDiagnostics = [{ scope: 'store', path: 'kurlo.yml', message: 'invalid', blocking: true }] as typeof vm.workspaceDiagnostics;
    vi.spyOn(vm, 'openConfirmDialog').mockResolvedValue(true);
    await vm.closeRequestTab(draftId);
    expect(vm.requestsById.has(draftId)).toBe(false);
    vm.workspaceDiagnostics = [];
  });
});
