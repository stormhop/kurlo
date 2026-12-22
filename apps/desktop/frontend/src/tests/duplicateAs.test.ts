import { describe, expect, it, vi } from 'vitest';
import { dialogFeature } from '../lib/stores/features/dialogs';
import { uiShellFeature } from '../lib/stores/features/uiShell';
import { buildPaletteCommands } from '../lib/commandPalette';
import { HTTP_METHODS, NAME_MAX_LENGTH } from '../lib/constants';
import { makeCollection, makeWorkspace, normalizeSavedRequest } from '../lib/normalizers';
import type { AppDialogState } from '../lib/types/dialog';
import type { SavedRequest } from '../lib/types/models';
import { backend, TestApp } from './support/appIntegration';

function dialogHost() {
  const host = {
    appDialog: null as AppDialogState | null,
    dialogInputValue: '',
    dialogSelectOpen: false,
    closeFloatingMenus: vi.fn(),
    dismissDialog() { dialogFeature.dismissDialog.call(host); },
    submitDialog() { dialogFeature.submitDialog.call(host); },
    moveDialogSelection(delta: number) { dialogFeature.moveDialogSelection.call(host, delta); },
  };
  return host;
}

async function createApp(requests: Array<Partial<SavedRequest>>) {
  backend.state.savedStores = [];
  const app = new TestApp() as TestApp & Record<string, any>;
  app.requestSelection = { anchorId: '', ids: [] };
  const workspace = makeWorkspace('CRUD');
  app.workspaces = [workspace];
  app.activeWorkspaceId = workspace.id;
  const col = makeCollection(workspace.id, 'Users');
  app.collections = [col];
  app.requests = requests.map(item => normalizeSavedRequest({
    ...item,
    collectionId: col.id,
    collection: col.name,
  }, app.collections, workspace.id));
  if (app.requests[0]) {
    app.openRequestIds = [app.requests[0].id];
    app.applySavedRequest(app.requests[0]);
  }
  await app.persistRequestStore();
  return app;
}

describe('Duplicate as dialog and workflow', () => {
  it('resolves chosen name and method from openDuplicateAsDialog and clamps long names', async () => {
    const host = dialogHost();
    const pending = dialogFeature.openDuplicateAsDialog.call(host, 'Duplicate request as', 'Get users Copy', HTTP_METHODS, 'GET');

    expect(host.appDialog?.mode).toBe('prompt');
    if (host.appDialog?.mode === 'prompt') {
      expect(host.appDialog.selectAll).toBe(true);
      expect(host.appDialog.confirmLabel).toBe('Duplicate');
      expect(host.appDialog.maxLength).toBe(NAME_MAX_LENGTH);
      expect(host.appDialog.methodChoices).toEqual({ methods: HTTP_METHODS, value: 'GET' });
      host.appDialog.methodChoices!.value = 'POST';
    }
    host.dialogInputValue = '  Create user  ';
    host.submitDialog();

    expect(await pending).toEqual({ name: 'Create user', method: 'POST' });
    expect(host.appDialog).toBeNull();
  });

  it('returns null when openDuplicateAsDialog is dismissed and omits method choices for non-HTTP', async () => {
    const host = dialogHost();
    const cancelled = dialogFeature.openDuplicateAsDialog.call(host, 'Duplicate request as', 'Feed Copy');
    expect(host.appDialog?.mode === 'prompt' && host.appDialog.methodChoices).toBeUndefined();
    host.dismissDialog();
    expect(await cancelled).toBeNull();
  });

  it('duplicates an HTTP request with a custom name and method while keeping regular duplicate instant', async () => {
    const app = await createApp([
      {
        id: 'req-get',
        name: 'Get user',
        method: 'GET',
        url: 'https://api.example.test/users/{{id}}',
        headers: [{ id: 1, enabled: true, key: 'X-Trace', value: '1', description: '' }],
        bodyType: 'raw',
        rawBodyType: 'json',
        bodyContent: '{"name":"Ada"}',
      },
    ]);

    const spy = vi.spyOn(app, 'openDuplicateAsDialog');
    await app.duplicateRequest('req-get');
    expect(spy).not.toHaveBeenCalled();
    expect(app.requests).toHaveLength(2);
    expect(app.requests[1]).toMatchObject({ name: 'Get user Copy', method: 'GET' });

    app.duplicateAsResults.push({ name: 'Update user', method: 'PUT' });
    await app.duplicateRequestAs('req-get');
    expect(spy).toHaveBeenCalledWith('Duplicate request as', 'Get user Copy', HTTP_METHODS, 'GET');
    expect(app.requests).toHaveLength(3);
    const updated = app.requests[2];
    expect(updated).toMatchObject({
      name: 'Update user',
      method: 'PUT',
      url: 'https://api.example.test/users/{{id}}',
      bodyContent: '{"name":"Ada"}',
    });
    expect(app.activeRequestId).toBe(updated.id);
    expect(app.openRequestIds).toContain(updated.id);
  });

  it('does not create a request when Duplicate as is cancelled and ignores non-HTTP requests', async () => {
    const app = await createApp([
      { id: 'req-http', name: 'List orders', method: 'GET', url: 'https://api.example.test/orders' },
      { id: 'req-gql', name: 'List orders GQL', requestType: 'graphql', method: 'POST', url: 'https://api.example.test/graphql' },
    ]);

    app.duplicateAsResults.push(null);
    await app.duplicateRequestAs('req-http');
    expect(app.requests).toHaveLength(2);

    const spy = vi.spyOn(app, 'openDuplicateAsDialog');
    await app.duplicateRequestAs('req-gql');
    expect(spy).not.toHaveBeenCalled();
    expect(app.requests).toHaveLength(2);
  });

  it('triggers Duplicate as via shortcut and lists it in the command palette', async () => {
    const app = await createApp([
      { id: 'req-1', name: 'Get items', method: 'GET', url: 'https://api.example.test/items' },
    ]);
    app.duplicateAsResults.push({ name: 'Delete item', method: 'DELETE' });

    await uiShellFeature.runShortcut.call(app as never, 'duplicate-item-as');
    expect(app.requests).toHaveLength(2);
    expect(app.requests[1]).toMatchObject({ name: 'Delete item', method: 'DELETE' });

    const baseCtx = {
      hasActiveRequest: true,
      autosave: false,
      canSaveAll: false,
      canCopyCurl: true,
      sidebarHidden: false,
      codePanelAvailable: true,
      codePanelOpen: false,
      responseLayout: 'right' as const,
      themeMode: 'dark' as const,
      whatsNewAvailable: false,
      openOverview: () => {},
      openRunner: () => {},
      openMock: () => {},
      openCookies: () => {},
      openGit: () => {},
      openCapture: () => {},
      openAgent: () => {},
      showSidebarView: () => {},
      showSpecs: () => {},
      openSettings: () => {},
      createRequest: () => {},
      createCollection: () => {},
      createEnvironment: () => {},
      importCollection: () => {},
      copyCurl: () => {},
      runShortcut: () => {},
      setResponseLayout: () => {},
      setThemeMode: () => {},
      showWhatsNew: () => {},
    };
    expect(buildPaletteCommands({ ...baseCtx, canDuplicateAs: true }).find(command => command.id === 'request-duplicate-as')).toMatchObject({
      label: 'Duplicate request as…',
      shortcut: 'duplicate-item-as',
    });
    expect(buildPaletteCommands({ ...baseCtx, canDuplicateAs: false }).find(command => command.id === 'request-duplicate-as')).toBeUndefined();
  });
});
