import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCollection, makeWorkspace, normalizeEnvironment, normalizeSavedRequest } from '../lib/normalizers';
import { vm } from '../lib/stores/app.svelte';
import type { RequestStore } from '../lib/types/models';

const bridge = vi.hoisted(() => ({
  loadWorkspace: vi.fn(),
  saveRequestStore: vi.fn(async (_payload: string) => ({ ok: true })),
}));
vi.mock('../lib/backend', async original => ({ ...await original<object>(), ...bridge }));

const first = makeWorkspace('First');
const second = makeWorkspace('Second');
const collections = [makeCollection(first.id, 'A'), makeCollection(second.id, 'B')];
const environment = (id: string, workspaceId: string) => normalizeEnvironment({ id, name: id, workspaceId, values: [{ key: 'host', value: id }] } as never, workspaceId);
const store = {
  workspaces: [first, second],
  collections,
  activeWorkspaceId: first.id,
  environments: [environment('local', first.id), environment('prod', first.id), environment('stage', second.id)],
  requests: collections.map((collection, index) => normalizeSavedRequest({ id: `request-${index}`, url: 'https://api.example.test', collectionId: collection.id }, collections, collection.workspaceId)),
  activeId: 'request-0',
  openIds: ['request-0', 'request-1'],
};

async function load(payload: object) {
  bridge.loadWorkspace.mockResolvedValue({ root: '/test', diagnostics: [], payload: JSON.stringify(payload) });
  await vm.loadRequestWorkspace();
}

beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubGlobal('window', {});
  vm.autosave = true;
  await load(store);
});

afterEach(() => {
  vm.cancelPersistTimersOnly();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('environment of each workspace', () => {
  it('comes back when the workspace is opened again, also after a restart', async () => {
    await vm.selectEnvironment('local');
    await vm.switchWorkspace(second.id);
    expect(vm.activeEnvironmentId).toBe('');
    await vm.selectEnvironment('stage');
    await vm.switchWorkspace(first.id);
    expect(vm.activeEnvironmentId).toBe('local');
    expect(vm.activeEnvironmentValues()).toEqual({ host: 'local' });

    const saved = JSON.parse(bridge.saveRequestStore.mock.calls.at(-1)![0]) as RequestStore;
    expect(saved.workspaceEnvironments).toEqual({ [first.id]: 'local', [second.id]: 'stage' });
    await load(saved);
    expect(vm.activeEnvironmentId).toBe('local');
    await vm.switchWorkspace(second.id);
    expect(vm.activeEnvironmentId).toBe('stage');
  });

  it('follows request tabs between workspaces', async () => {
    await vm.selectEnvironment('prod');
    await vm.switchRequest('request-1');
    expect(vm.activeWorkspaceId).toBe(second.id);
    expect(vm.activeEnvironmentId).toBe('');
    await vm.switchRequest('request-0');
    expect(vm.activeEnvironmentId).toBe('prod');
  });

  it('loads the right one when only the open workspace changed before a restart', async () => {
    await load({ ...store, activeWorkspaceId: second.id, activeEnvironmentId: 'local', workspaceEnvironments: { [first.id]: 'local', [second.id]: 'stage' } });
    expect(vm.activeEnvironmentId).toBe('stage');
  });

  it('keeps No environment and forgets a deleted one', async () => {
    await vm.selectEnvironment('local');
    await vm.selectEnvironment('');
    await vm.switchWorkspace(second.id);
    await vm.switchWorkspace(first.id);
    expect(vm.activeEnvironmentId).toBe('');

    await vm.selectEnvironment('prod');
    await vm.switchWorkspace(second.id);
    vm.environments = vm.environments.filter(candidate => candidate.id !== 'prod');
    await vm.switchWorkspace(first.id);
    expect(vm.activeEnvironmentId).toBe('');
  });
});
