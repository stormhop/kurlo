import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/backend', () => ({
  sendHttpRequest: vi.fn(),
  readApiSpec: vi.fn(),
  readApiSpecFile: vi.fn(),
  listApiSpecVersions: vi.fn(),
  fetchApiSpecRepo: vi.fn(async () => ({ fetchedAt: 1 })),
  readOpenApiBaseSpec: vi.fn(),
  writeOpenApiBaseSpec: vi.fn(async () => ''),
  deleteOpenApiBaseSpec: vi.fn(async () => ''),
}));

import { fetchApiSpecRepo, listApiSpecVersions, readApiSpec, readApiSpecFile } from '../lib/backend';
import { apiSpecsFeature } from '../lib/stores/features/apiSpecs';
import { openApiSyncFeature } from '../lib/stores/features/openapiSync';
import { makeCollection } from '../lib/normalizers';
import type { Workspace } from '../lib/types/models';

const memory = new Map<string, string>();
(globalThis as { localStorage?: Pick<Storage, 'getItem' | 'setItem' | 'clear'> }).localStorage = {
  getItem: key => memory.get(key) ?? null,
  setItem: (key, value) => { memory.set(key, String(value)); },
  clear: () => memory.clear(),
};

function specText(version: string, extra = '') {
  return JSON.stringify({ openapi: '3.1.0', info: { title: 'Billing API', version }, paths: { '/invoices': { get: { summary: `List${extra}` } } } });
}

function read(version: string, extra = '') {
  return { content: specText(version, extra), title: 'Billing API', version, ref: 'main', commit: `c-${version}${extra}`, date: '2026-12-14T10:00:00Z', files: ['billing/openapi.yaml'], fetchedAt: 1 };
}

function makeHost() {
  const workspace: Workspace = {
    id: 'w1', name: 'Team', filesystemName: 'Team', description: '',
    apiSpecs: {
      sources: [{ id: 'contracts', name: 'contracts', git: 'ssh://git@bitbucket.test/arch/contracts.git', follow: 'version' }],
      specs: [{ id: 'billing', name: 'Billing API', source: 'contracts', path: 'billing/openapi.yaml', version: '1.4.0' }],
    },
  };
  const host: Record<string, unknown> = {
    workspaces: [workspace],
    collections: [],
    requests: [],
    activeWorkspaceId: 'w1',
    apiSpecStatus: {},
    apiSpecSourceChecking: {},
    apiSpecSourceErrors: {},
    activeEnvironmentValues: () => ({}),
    resolveTemplate: (value: string) => value,
  };
  for (const [name, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(apiSpecsFeature))) Object.defineProperty(host, name, descriptor);
  for (const [name, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(openApiSyncFeature))) Object.defineProperty(host, name, descriptor);
  return host as typeof host & typeof apiSpecsFeature & typeof openApiSyncFeature;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  localStorage.clear();
  vi.mocked(readApiSpec).mockReset();
  vi.mocked(readApiSpecFile).mockReset();
  vi.mocked(listApiSpecVersions).mockReset();
  vi.mocked(fetchApiSpecRepo).mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('API spec checks', () => {
  it('reads the pinned version and reports a newer info.version on the branch', async () => {
    const host = makeHost();
    vi.mocked(listApiSpecVersions).mockResolvedValue({ follow: 'version', versions: [], head: '1.5.0', fetchedAt: 1 });
    vi.mocked(readApiSpec).mockResolvedValue(read('1.4.0'));
    await host.checkApiSpec('billing');
    expect(vi.mocked(readApiSpec).mock.calls[0][0]).toEqual({ repo: 'ssh://git@bitbucket.test/arch/contracts.git', follow: 'version', branch: '', path: 'billing/openapi.yaml', version: '1.4.0' });
    expect(host.apiSpecStatusOf('billing')).toMatchObject({ state: 'ok', head: '1.5.0', version: '1.4.0', newer: '1.5.0', silent: '' });
  });

  it('notices a contract that changed while info.version stayed the same', async () => {
    const host = makeHost();
    vi.mocked(listApiSpecVersions).mockResolvedValue({ follow: 'version', versions: [], head: '1.4.0', fetchedAt: 1 });
    vi.mocked(readApiSpec).mockResolvedValue(read('1.4.0'));
    await host.refreshApiSpecSource('contracts', { force: true });
    await host.checkApiSpec('billing');
    expect(host.apiSpecStatusOf('billing')).toMatchObject({ newer: '', silent: '' });
    vi.mocked(readApiSpec).mockResolvedValue(read('1.4.0', ' all'));
    await host.refreshApiSpecSource('contracts', { force: true });
    await host.checkApiSpec('billing');
    expect(fetchApiSpecRepo).toHaveBeenCalledWith('ssh://git@bitbucket.test/arch/contracts.git');
    expect(host.apiSpecStatusOf('billing')).toMatchObject({ newer: '', silent: '1.4.0' });
  });

  it('invalidates cached reads on a forced fetch even in the same millisecond', async () => {
    const host = makeHost();
    vi.mocked(readApiSpec).mockResolvedValue(read('1.4.0'));
    await host.refreshApiSpecSource('contracts', { force: true });
    const first = await host.loadApiSpec('billing');
    await host.refreshApiSpecSource('contracts');
    expect(await host.loadApiSpec('billing')).toBe(first);
    expect(fetchApiSpecRepo).toHaveBeenCalledTimes(1);

    vi.mocked(readApiSpec).mockResolvedValue(read('1.4.0', ' updated'));
    await host.refreshApiSpecSource('contracts', { force: true });
    expect((await host.loadApiSpec('billing')).hash).not.toBe(first.hash);
    expect(readApiSpec).toHaveBeenCalledTimes(2);
  });

  it('shows a git error on the spec', async () => {
    const host = makeHost();
    vi.mocked(listApiSpecVersions).mockResolvedValue({ follow: 'version', versions: [], head: '', fetchedAt: 0, error: 'Git could not sign in to the repository.' });
    await host.checkApiSpec('billing');
    expect(host.apiSpecStatusOf('billing')).toMatchObject({ state: 'error', message: 'Git could not sign in to the repository.' });
  });
});

describe('silent changes on a pinned older version', () => {
  it('warns about the branch head even when the spec is pinned to an older version', async () => {
    const host = makeHost();
    vi.mocked(listApiSpecVersions).mockResolvedValue({ follow: 'version', versions: [], head: '1.5.0', fetchedAt: 1 });
    vi.mocked(readApiSpec).mockImplementation(async location => (location.version ? read('1.4.0') : read('1.5.0', ' head-one')));
    await host.refreshApiSpecSource('contracts', { force: true });
    await host.checkApiSpec('billing');
    expect(host.apiSpecStatusOf('billing')).toMatchObject({ newer: '1.5.0', silent: '' });
    vi.mocked(readApiSpec).mockImplementation(async location => (location.version ? read('1.4.0') : read('1.5.0', ' head-two')));
    await host.refreshApiSpecSource('contracts', { force: true });
    await host.checkApiSpec('billing');
    expect(host.apiSpecStatusOf('billing')).toMatchObject({ version: '1.4.0', newer: '1.5.0', silent: '1.5.0' });
    await host.acknowledgeApiSpecChange('billing');
    expect(host.apiSpecStatusOf('billing').silent).toBe('');
  });
});

describe('collections linked to a workspace spec', () => {
  it('sync reads the pinned version of the spec, not a URL', async () => {
    const host = makeHost();
    const collection = makeCollection('w1', 'Billing');
    collection.openapi = { source: '', spec: 'billing', intervalMinutes: 30 };
    host.collections = [collection];
    vi.mocked(readApiSpec).mockResolvedValue(read('1.4.0'));
    const fetched = await host.fetchOpenApiSpec(collection, false);
    expect(fetchApiSpecRepo).toHaveBeenCalled();
    expect(fetched).toMatchObject({ kind: 'spec', text: specText('1.4.0') });
    expect(vi.mocked(readApiSpec).mock.calls.at(-1)![0].version).toBe('1.4.0');
  });

  it('fails clearly when the linked spec was removed from the workspace', async () => {
    const host = makeHost();
    const collection = makeCollection('w1', 'Billing');
    collection.openapi = { source: '', spec: 'gone', intervalMinutes: 30 };
    await expect(host.fetchOpenApiSpec(collection, false)).rejects.toThrow('no longer in the workspace');
  });

  it('reads a spec file through variables from the active environment', async () => {
    const host = makeHost();
    let values: Record<string, string> = { specsDir: '/Users/dev/contracts' };
    Object.assign(host, {
      activeEnvironmentValues: () => values,
      resolveTemplate: (value: string, vars: Record<string, string> = {}) => value.replace(/\{\{(\w+)\}\}/g, (match, key: string) => vars[key] ?? match),
    });
    host.workspaces[0].apiSpecs = {
      sources: [{ id: 'profile-file', name: 'Profile', file: '{{specsDir}}/profile/api/profile-specification.yaml' }],
      specs: [{ id: 'profile', name: 'Profile API', source: 'profile-file' }],
    };
    vi.mocked(readApiSpecFile).mockResolvedValue({ ...read('2.0.0'), files: ['profile-specification.yaml'] });
    const loaded = await host.loadApiSpec('profile');
    expect(readApiSpecFile).toHaveBeenCalledWith('/Users/dev/contracts/profile/api/profile-specification.yaml');
    expect(loaded.result.version).toBe('2.0.0');

    values = { specsDir: '/home/ci/contracts' };
    await host.loadApiSpec('profile');
    expect(readApiSpecFile).toHaveBeenLastCalledWith('/home/ci/contracts/profile/api/profile-specification.yaml');

    values = {};
    await expect(host.loadApiSpec('profile')).rejects.toThrow('variable that is not set');
    expect(readApiSpecFile).toHaveBeenCalledTimes(2);
  });

  it('creates collections only for specs that have operations', async () => {
    const host = makeHost();
    const imported: string[] = [];
    Object.assign(host, {
      saveWorkspaceApiSpecs: vi.fn(async () => true),
      setApiSpecStatus: vi.fn(),
      openAlertDialog: vi.fn(),
      openApiSpecView: vi.fn(),
      importOpenApiPayload: vi.fn(async (_spec: unknown, name: string) => { imported.push(name); return { collectionId: `col-${name}`, requestCount: 1 }; }),
      linkCollectionToApiSpec: vi.fn(async () => true),
    });
    const source = { id: 'repo', name: 'repo', git: 'ssh://git@bitbucket.test/arch/repo.git', follow: 'version' as const };
    const specs = [
      { id: 'profile', name: 'Profile API', source: 'repo', path: 'profile/api/api.yaml', version: '1.0.0' },
      { id: 'common', name: 'Common', source: 'repo', path: 'common/api.yaml', version: '1.0.0' },
    ];
    host.workspaces[0].apiSpecs = { sources: [source], specs };
    vi.mocked(readApiSpec).mockImplementation(async location => ({
      ...read('1.0.0'),
      content: location.path.startsWith('profile') ? specText('1.0.0') : JSON.stringify({ openapi: '3.0.3', info: { title: 'Common', version: '1.0.0' }, paths: {}, components: { schemas: { User: { type: 'object' } } } }),
    }));
    expect(await host.addApiSpecSource(source, specs, { createCollections: true })).toBe(true);
    expect(imported).toEqual(['Profile API']);
    expect(host.openAlertDialog).not.toHaveBeenCalled();
  });

  it('adds every file picked in a folder in one save and skips files already added', async () => {
    const host = makeHost();
    host.workspaces[0].apiSpecs = { sources: [{ id: 'billing', name: 'Billing', file: 'contracts/billing.yaml' }], specs: [{ id: 'billing-2', name: 'Billing', source: 'billing' }] };
    const saved: unknown[] = [];
    Object.assign(host, {
      guardWorkspaceWritable: () => true,
      saveWorkspaceApiSpecs: vi.fn(async (next: unknown) => { saved.push(next); host.workspaces[0].apiSpecs = next as typeof host.workspaces[0]['apiSpecs']; return true; }),
      setApiSpecStatus: vi.fn(),
      openAlertDialog: vi.fn(),
      openApiSpecView: vi.fn(),
      importOpenApiPayload: vi.fn(async () => ({ collectionId: 'col', requestCount: 1 })),
      linkCollectionToApiSpec: vi.fn(async () => true),
    });
    vi.mocked(readApiSpecFile).mockResolvedValue(read('1.0.0'));
    expect(await host.addApiSpecFiles([
      { file: 'contracts/billing.yaml', name: 'Billing' },
      { file: 'contracts/orders/openapi.yaml', name: 'Orders' },
      { file: '/partner/users.json', name: 'Users' },
    ], { createCollections: false })).toBe(true);
    expect(saved).toHaveLength(1);
    expect(host.workspaces[0].apiSpecs?.sources.map(source => source.file)).toEqual(['contracts/billing.yaml', 'contracts/orders/openapi.yaml', '/partner/users.json']);
    expect(host.workspaces[0].apiSpecs?.specs.map(spec => spec.name)).toEqual(['Billing', 'Orders', 'Users']);
    expect(vi.mocked(readApiSpecFile).mock.calls.map(call => call[0])).toEqual(['contracts/orders/openapi.yaml', '/partner/users.json']);
    expect(host.importOpenApiPayload).not.toHaveBeenCalled();
    expect(host.openApiSpecView).toHaveBeenCalledWith(expect.objectContaining({ kind: 'reference', specId: 'orders-2' }));
  });
});
