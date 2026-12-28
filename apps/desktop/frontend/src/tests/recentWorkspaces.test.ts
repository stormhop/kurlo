import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const backend = vi.hoisted(() => ({
  openWorkspaceRoot: vi.fn(),
  openDirectoryDialog: vi.fn(),
}));

vi.mock('../lib/backend', async importOriginal => ({
  ...(await importOriginal<object>()),
  ...backend,
}));

import {
  APP_STORAGE_ROOT_KEY,
  MAX_RECENT_WORKSPACES,
  RECENT_WORKSPACES_KEY,
  addRecentWorkspace,
  currentWorkspacePath,
  filterSwitchableWorkspaces,
  isAppStorageWorkspacePath,
  loadAppStorageRoot,
  loadRecentWorkspaces,
  normalizeWorkspacePath,
  removeRecentWorkspace,
  saveAppStorageRoot,
  saveRecentWorkspaces,
  workspaceFolderName,
} from '../lib/recentWorkspaces';
import { gitFeature } from '../lib/stores/features/git';

type Host = Record<string, unknown> & {
  gitStatus: { isRepo: boolean; root: string; workspaceRoot: string; missingRoot?: boolean };
  gitLoading: boolean;
  gitAction: string;
  gitError: string;
  closeFloatingMenus: ReturnType<typeof vi.fn>;
  persistActiveRequestNow: ReturnType<typeof vi.fn>;
  reviewUnsavedChanges: ReturnType<typeof vi.fn>;
  applyWorkspaceOpenResult: ReturnType<typeof vi.fn>;
};

function makeHost(overrides: Partial<Host> = {}): Host {
  return {
    gitStatus: { isRepo: true, root: '/repo', workspaceRoot: '/repo/api' },
    gitLoading: false,
    gitAction: '',
    gitError: '',
    closeFloatingMenus: vi.fn(),
    persistActiveRequestNow: vi.fn().mockResolvedValue(undefined),
    reviewUnsavedChanges: vi.fn().mockResolvedValue(true),
    applyWorkspaceOpenResult: vi.fn().mockResolvedValue(true),
    ...overrides,
  };
}

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
    clear: () => values.clear(),
  };
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage());
});

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('recentWorkspaces helpers', () => {
  it('uses workspaceRoot instead of git root for workspaces in a subfolder', () => {
    expect(currentWorkspacePath({ isRepo: true, root: '/repo', workspaceRoot: '/repo/api' })).toBe('/repo/api');
    expect(workspaceFolderName(currentWorkspacePath({ isRepo: true, root: '/repo', workspaceRoot: '/repo/api' }))).toBe('api');
  });

  it('keeps distinct path casing as separate entries', () => {
    let list: string[] = [];
    list = addRecentWorkspace(list, '/work/api');
    list = addRecentWorkspace(list, '/work/API');

    expect(list).toEqual(['/work/API', '/work/api']);
    expect(filterSwitchableWorkspaces(list, '/work/api')).toEqual(['/work/API']);
    expect(removeRecentWorkspace(list, '/work/API')).toEqual(['/work/api']);

    saveRecentWorkspaces(list);
    expect(JSON.parse(localStorage.getItem(RECENT_WORKSPACES_KEY) ?? '[]')).toEqual(['/work/API', '/work/api']);
    expect(loadRecentWorkspaces()).toEqual(['/work/API', '/work/api']);
  });

  it('ignores app storage paths when saving, loading, adding, and filtering', () => {
    const appStoragePaths = [
      '',
      '   ',
      '/home/user/.config/Kurlo',
      '/home/user/.config/Kurlo/workspaces',
      '/Users/user/Library/Application Support/Kurlo',
      'C:\\Users\\user\\AppData\\Roaming\\Kurlo',
      'C:\\Users\\user\\AppData\\Local\\Kurlo',
    ];

    for (const path of appStoragePaths) {
      expect(isAppStorageWorkspacePath(path)).toBe(true);
      expect(addRecentWorkspace(['/work/api'], path)).toEqual(['/work/api']);
    }

    localStorage.setItem(RECENT_WORKSPACES_KEY, JSON.stringify([...appStoragePaths, '/work/api', '/work/web']));
    expect(loadRecentWorkspaces()).toEqual(['/work/api', '/work/web']);
    expect(filterSwitchableWorkspaces([...appStoragePaths, '/work/api', '/work/web'], '/work/api')).toEqual(['/work/web']);
  });

  it('deduplicates trailing slashes and caps the list at 12 entries', () => {
    let list: string[] = [];
    for (let index = 0; index < MAX_RECENT_WORKSPACES + 3; index += 1) {
      list = addRecentWorkspace(list, `/work/project-${index}`);
    }
    expect(list).toHaveLength(MAX_RECENT_WORKSPACES);
    expect(list[0]).toBe(`/work/project-${MAX_RECENT_WORKSPACES + 2}`);

    const moved = addRecentWorkspace(list, '/work/project-5/');
    expect(moved[0]).toBe('/work/project-5');
    expect(moved).toHaveLength(MAX_RECENT_WORKSPACES);
  });

  it('handles Windows paths with backslashes and trailing separators', () => {
    expect(currentWorkspacePath({ isRepo: true, root: 'C:\\repo', workspaceRoot: 'C:\\repo\\api\\' })).toBe('C:\\repo\\api');
    expect(workspaceFolderName('C:\\repo\\api\\')).toBe('api');

    let list = addRecentWorkspace([], 'C:\\work\\api');
    list = addRecentWorkspace(list, 'C:\\work\\web\\');
    list = addRecentWorkspace(list, 'C:\\work\\api\\');

    expect(list).toEqual(['C:\\work\\api', 'C:\\work\\web']);
    expect(filterSwitchableWorkspaces(list, 'C:\\work\\api')).toEqual(['C:\\work\\web']);
    expect(removeRecentWorkspace(list, 'C:\\work\\web')).toEqual(['C:\\work\\api']);
  });

  it('keeps the separator for Windows drive roots and POSIX root', () => {
    expect(normalizeWorkspacePath('C:\\')).toBe('C:\\');
    expect(normalizeWorkspacePath('C:\\\\')).toBe('C:\\');
    expect(normalizeWorkspacePath('C:/')).toBe('C:/');
    expect(normalizeWorkspacePath('d:\\')).toBe('d:\\');
    expect(normalizeWorkspacePath('/')).toBe('/');
    expect(normalizeWorkspacePath('///')).toBe('/');

    expect(workspaceFolderName('C:\\')).toBe('C:\\');
    expect(workspaceFolderName('C:\\\\')).toBe('C:\\');
    expect(workspaceFolderName('/')).toBe('/');

    let list = addRecentWorkspace([], 'C:\\');
    list = addRecentWorkspace(list, 'C:\\work\\api');
    list = addRecentWorkspace(list, 'C:\\\\');

    expect(list).toEqual(['C:\\', 'C:\\work\\api']);
    expect(filterSwitchableWorkspaces(list, 'C:\\')).toEqual(['C:\\work\\api']);
    expect(removeRecentWorkspace(list, 'C:\\\\')).toEqual(['C:\\work\\api']);
  });

  it('persists custom app storage roots and excludes them across reloads', () => {
    const customAppStorage = '/custom/xdg/Kurlo/workspaces';
    saveAppStorageRoot(`${customAppStorage}/`);

    expect(localStorage.getItem(APP_STORAGE_ROOT_KEY)).toBe(customAppStorage);
    expect(loadAppStorageRoot()).toBe(customAppStorage);
    expect(isAppStorageWorkspacePath(customAppStorage)).toBe(true);
    expect(addRecentWorkspace(['/work/api'], customAppStorage)).toEqual(['/work/api']);

    localStorage.setItem(RECENT_WORKSPACES_KEY, JSON.stringify([customAppStorage, '/work/api/', '/work/web']));
    expect(loadRecentWorkspaces()).toEqual(['/work/api', '/work/web']);
    expect(filterSwitchableWorkspaces([customAppStorage, '/work/api', '/work/web'], '/work/api')).toEqual(['/work/web']);
  });

  it('recovers cleanly from malformed localStorage payloads', () => {
    localStorage.setItem(RECENT_WORKSPACES_KEY, '{not-json');
    expect(loadRecentWorkspaces()).toEqual([]);

    localStorage.setItem(RECENT_WORKSPACES_KEY, JSON.stringify({ path: '/work/api' }));
    expect(loadRecentWorkspaces()).toEqual([]);

    localStorage.setItem(RECENT_WORKSPACES_KEY, JSON.stringify([42, null, '', '   ', '/work/api/', '/work/api']));
    expect(loadRecentWorkspaces()).toEqual(['/work/api']);
  });
});

describe('opening a workspace from gitFeature', () => {
  it('keeps the current git status and sets gitError when a recent folder fails to open', async () => {
    const previousStatus = { isRepo: true, root: '/repo', workspaceRoot: '/repo/api' };
    const host = makeHost({ gitStatus: previousStatus });
    backend.openWorkspaceRoot.mockResolvedValue({
      ok: false,
      root: '/work/missing',
      error: 'Workspace folder does not exist.',
      git: { isRepo: false, root: '', workspaceRoot: '/work/missing', missingRoot: true },
    });

    await gitFeature.openGitWorkspacePath.call(host as never, '/work/missing');

    expect(backend.openWorkspaceRoot).toHaveBeenCalledWith('/work/missing');
    expect(host.applyWorkspaceOpenResult).not.toHaveBeenCalled();
    expect(host.gitStatus).toBe(previousStatus);
    expect(host.gitError).toBe('Workspace folder does not exist.');
    expect(host.gitLoading).toBe(false);
    expect(host.gitAction).toBe('');
  });

  it('shares the same error handling with openGitWorkspace', async () => {
    const previousStatus = { isRepo: true, root: '/repo', workspaceRoot: '/repo/api' };
    const host = makeHost({ gitStatus: previousStatus });
    backend.openDirectoryDialog.mockResolvedValue('/work/broken');
    backend.openWorkspaceRoot.mockResolvedValue({
      ok: false,
      root: '/work/broken',
      error: 'Selected folder does not contain a Kurlo YAML workspace.',
      git: { isRepo: false, root: '', workspaceRoot: '/work/broken' },
    });

    await gitFeature.openGitWorkspace.call(host as never);

    expect(backend.openWorkspaceRoot).toHaveBeenCalledWith('/work/broken');
    expect(host.applyWorkspaceOpenResult).not.toHaveBeenCalled();
    expect(host.gitStatus).toBe(previousStatus);
    expect(host.gitError).toBe('Selected folder does not contain a Kurlo YAML workspace.');
  });

  it('passes failed opens with YAML diagnostics to applyWorkspaceOpenResult so issues stay visible', async () => {
    const host = makeHost();
    const result = {
      ok: false,
      root: '/work/broken-yaml',
      error: 'Could not load workspace YAML files.',
      git: { isRepo: true, root: '/work/broken-yaml', workspaceRoot: '/work/broken-yaml' },
      diagnostics: [{ scope: 'store', severity: 'error', blocking: true, path: 'collections/api.yml', message: 'Invalid YAML' }],
    };
    backend.openWorkspaceRoot.mockResolvedValue(result);

    await gitFeature.openGitWorkspacePath.call(host as never, '/work/broken-yaml');

    expect(host.applyWorkspaceOpenResult).toHaveBeenCalledWith(result, 'Opened /work/broken-yaml');
  });

  it('aborts without opening when unsaved changes review is cancelled or path is blank', async () => {
    const host = makeHost({ reviewUnsavedChanges: vi.fn().mockResolvedValue(false) });

    await gitFeature.openGitWorkspacePath.call(host as never, '   ');
    await gitFeature.openGitWorkspacePath.call(host as never, '/work/API');

    expect(backend.openWorkspaceRoot).not.toHaveBeenCalled();
    expect(host.applyWorkspaceOpenResult).not.toHaveBeenCalled();
  });

  it('ignores concurrent open requests while another open is already pending', async () => {
    let releaseReview: (value: boolean) => void = () => {};
    const host = makeHost({
      reviewUnsavedChanges: vi.fn(() => new Promise<boolean>(resolve => { releaseReview = resolve; })),
    });
    const result = { ok: true, root: '/work/API', payload: '{}', git: { isRepo: true, root: '/work/API', workspaceRoot: '/work/API' } };
    backend.openWorkspaceRoot.mockResolvedValue(result);

    const first = gitFeature.openGitWorkspacePath.call(host as never, '/work/API');
    const second = gitFeature.openGitWorkspacePath.call(host as never, '/work/api');
    await Promise.resolve();
    releaseReview(true);
    await Promise.all([first, second]);

    expect(backend.openWorkspaceRoot).toHaveBeenCalledTimes(1);
    expect(backend.openWorkspaceRoot).toHaveBeenCalledWith('/work/API');
    expect(host.gitLoading).toBe(false);
  });

  it('ignores a second openGitWorkspace while directory selection is pending', async () => {
    let releaseDialog: (value: string) => void = () => {};
    backend.openDirectoryDialog.mockImplementation(() => new Promise<string>(resolve => { releaseDialog = resolve; }));
    const host = makeHost();
    const result = { ok: true, root: '/work/API', payload: '{}', git: { isRepo: true, root: '/work/API', workspaceRoot: '/work/API' } };
    backend.openWorkspaceRoot.mockResolvedValue(result);

    const first = gitFeature.openGitWorkspace.call(host as never);
    const second = gitFeature.openGitWorkspace.call(host as never);
    await Promise.resolve();
    releaseDialog('/work/API');
    await Promise.all([first, second]);

    expect(backend.openDirectoryDialog).toHaveBeenCalledTimes(1);
    expect(backend.openWorkspaceRoot).toHaveBeenCalledTimes(1);
  });

  it('applies the result when opening succeeds', async () => {
    const host = makeHost();
    const result = { ok: true, root: '/work/API', payload: '{}', git: { isRepo: true, root: '/work/API', workspaceRoot: '/work/API' } };
    backend.openWorkspaceRoot.mockResolvedValue(result);

    await gitFeature.openGitWorkspacePath.call(host as never, '/work/API');

    expect(host.applyWorkspaceOpenResult).toHaveBeenCalledWith(result, 'Opened /work/API');
    expect(host.gitError).toBe('');
  });
});
