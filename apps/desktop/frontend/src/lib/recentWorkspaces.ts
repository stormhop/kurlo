export const RECENT_WORKSPACES_KEY = 'kurlo.recentWorkspaces.v1';
export const APP_STORAGE_ROOT_KEY = 'kurlo.appStorageRoot.v1';
export const MAX_RECENT_WORKSPACES = 12;

const APP_STORAGE_PATH_PATTERN = /[\\/](Application Support|AppData[\\/](Roaming|Local)|\.config)[\\/]Kurlo([\\/]|$)/i;

export interface WorkspacePathStatus {
  isRepo?: boolean;
  workspaceRoot?: string;
  root?: string;
}

export function normalizeWorkspacePath(path: string): string {
  const trimmed = (path ?? '').trim();
  if (/^[A-Za-z]:[\\/]+$/.test(trimmed)) {
    return trimmed.slice(0, 3);
  }
  if (/^\/+$/.test(trimmed)) {
    return '/';
  }
  return trimmed.replace(/[\\/]+$/, '');
}

export function workspaceFolderName(path: string): string {
  const normalized = normalizeWorkspacePath(path);
  return normalized.split(/[\\/]/).pop() || normalized || 'Workspaces';
}

export function loadAppStorageRoot(): string {
  try {
    return normalizeWorkspacePath(localStorage.getItem(APP_STORAGE_ROOT_KEY) ?? '');
  } catch {
    return '';
  }
}

export function saveAppStorageRoot(path: string): void {
  const normalized = normalizeWorkspacePath(path);
  if (!normalized) return;
  try {
    localStorage.setItem(APP_STORAGE_ROOT_KEY, normalized);
  } catch {
    return;
  }
}

export function isAppStorageWorkspacePath(path: string, knownAppStorageRoot = loadAppStorageRoot()): boolean {
  const normalized = normalizeWorkspacePath(path);
  if (!normalized) return true;
  if (APP_STORAGE_PATH_PATTERN.test(normalized)) return true;
  const known = normalizeWorkspacePath(knownAppStorageRoot);
  return known !== '' && normalized === known;
}

export function currentWorkspacePath(status: WorkspacePathStatus): string {
  return normalizeWorkspacePath(status.workspaceRoot || status.root || '');
}

export function sanitizeRecentWorkspaces(value: unknown, knownAppStorageRoot = loadAppStorageRoot()): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const normalized = normalizeWorkspacePath(item);
    if (isAppStorageWorkspacePath(normalized, knownAppStorageRoot)) continue;
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(normalized);
    if (result.length >= MAX_RECENT_WORKSPACES) break;
  }
  return result;
}

export function loadRecentWorkspaces(knownAppStorageRoot = loadAppStorageRoot()): string[] {
  try {
    const raw = localStorage.getItem(RECENT_WORKSPACES_KEY);
    if (!raw) return [];
    return sanitizeRecentWorkspaces(JSON.parse(raw), knownAppStorageRoot);
  } catch {
    return [];
  }
}

export function saveRecentWorkspaces(paths: string[], knownAppStorageRoot = loadAppStorageRoot()): void {
  try {
    localStorage.setItem(RECENT_WORKSPACES_KEY, JSON.stringify(sanitizeRecentWorkspaces(paths, knownAppStorageRoot)));
  } catch {
    return;
  }
}

export function addRecentWorkspace(paths: string[], path: string, knownAppStorageRoot = loadAppStorageRoot()): string[] {
  const normalized = normalizeWorkspacePath(path);
  if (isAppStorageWorkspacePath(normalized, knownAppStorageRoot)) {
    return sanitizeRecentWorkspaces(paths, knownAppStorageRoot);
  }
  return [
    normalized,
    ...sanitizeRecentWorkspaces(paths, knownAppStorageRoot).filter(item => item !== normalized),
  ].slice(0, MAX_RECENT_WORKSPACES);
}

export function removeRecentWorkspace(paths: string[], path: string): string[] {
  const normalized = normalizeWorkspacePath(path);
  return paths.filter(item => normalizeWorkspacePath(item) !== normalized);
}

export function filterSwitchableWorkspaces(paths: string[], currentPath: string, knownAppStorageRoot = loadAppStorageRoot()): string[] {
  const normalizedCurrent = normalizeWorkspacePath(currentPath);
  return sanitizeRecentWorkspaces(paths, knownAppStorageRoot).filter(item => item !== normalizedCurrent);
}
