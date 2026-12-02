import { beforeEach, describe, expect, it, vi } from 'vitest';

const backend = vi.hoisted(() => ({
  openFileDialog: vi.fn(async () => '/tmp/backup.json'),
  readTextFile: vi.fn(async () => ''),
  replaceRequestStore: vi.fn(async (_payload: string) => ({ ok: true, error: '' })),
}));
vi.mock('../lib/backend', () => backend);

import { dataBackupFeature } from '../lib/stores/features/dataBackup';

const store = {
  version: 2,
  workspaces: [{ id: 'ws', name: 'Demo' }],
  collections: [{ id: 'col', workspaceId: 'ws', name: 'Orders' }],
  requests: [{ id: 'a', collectionId: 'col' }, { id: 'b', collectionId: 'col' }],
  environments: [],
  history: [],
};
const backup = { kind: 'kurlo.backup', version: 1, exportedAt: '', store, preferences: {} };

function host(confirm = true) {
  return {
    ...dataBackupFeature,
    requests: [{ id: 'old' }],
    closeFloatingMenus: vi.fn(),
    openConfirmDialog: vi.fn(async (_title: string, _message: string) => confirm),
    openAlertDialog: vi.fn(async (_title: string, _message: string) => undefined),
    showDataTransferStatus: vi.fn(),
    syncDirtyRequestIds: vi.fn(),
    applyImportedPreferences: vi.fn(),
    loadRequestWorkspace: vi.fn(async () => undefined),
    isRecord: (value: unknown) => typeof value === 'object' && value !== null && !Array.isArray(value),
  } as any;
}

describe('Import all data', () => {
  beforeEach(() => backend.replaceRequestStore.mockClear());

  it.each([
    ['an API response with a history list', { history: [] }],
    ['a bare store', store],
    ['a foreign store wrapper', { store: { requests: [] } }],
    ['a newer backup', { ...backup, version: 2 }],
    ['a backup without requests', { ...backup, store: { ...store, requests: undefined } }],
    ['a backup with broken rows', { ...backup, store: { ...store, requests: [1] } }],
    ['a backup without workspaces', { ...backup, store: { ...store, workspaces: [] } }],
    ['a list', []],
  ])('refuses %s before asking to replace anything', async (_name, content) => {
    const app = host();
    backend.readTextFile.mockResolvedValueOnce(JSON.stringify(content));
    await app.importAllData();
    expect(app.openConfirmDialog).not.toHaveBeenCalled();
    expect(backend.replaceRequestStore).not.toHaveBeenCalled();
    expect(app.openAlertDialog).toHaveBeenCalledWith('Import failed', expect.stringContaining('backup'));
  });

  it('refuses a file that is not JSON', async () => {
    const app = host();
    backend.readTextFile.mockResolvedValueOnce('<html>');
    await app.importAllData();
    expect(app.openAlertDialog).toHaveBeenCalledWith('Import failed', expect.stringContaining('not a Kurlo backup'));
  });

  it('shows what is replaced and imports an exported backup', async () => {
    const app = host();
    backend.readTextFile.mockResolvedValueOnce(JSON.stringify(dataBackupFeature.kurloBackupPayload.call({
      shortcutOverrides: {}, currentRequestSettings: () => ({}), proxyConfig: { mode: 'off' },
    } as any, store as any)));
    await app.importAllData();
    expect(app.openConfirmDialog.mock.calls[0][1]).toContain('You have 1 saved request; the backup has 2 saved requests in 1 workspace.');
    expect(JSON.parse(backend.replaceRequestStore.mock.calls[0][0])).toEqual(store);
    expect(app.showDataTransferStatus).toHaveBeenCalledWith('Imported all data');
  });

  it('keeps the data when the confirmation is declined', async () => {
    const app = host(false);
    backend.readTextFile.mockResolvedValueOnce(JSON.stringify(backup));
    await app.importAllData();
    expect(backend.replaceRequestStore).not.toHaveBeenCalled();
  });
});
