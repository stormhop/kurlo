export const RECENT_WORKSPACES_KEY = 'kurlo.recentWorkspaces.v1';
export const MAX_RECENT_WORKSPACES = 12;

const APP_STORAGE_PATH_PATTERN = /[\\/](Application Support|AppData[\\/](Roaming|Local)|\.config)[\\/]Kurlo([\\/]|$)/i;

export interface WorkspacePathStatus {
  isRepo?: boolean;
  workspaceRoot?: string;
  root?: string;
}

export function normalizeWorkspacePath(path: string): string {
  return path.trim().replace(/[\\/]+$/, '');
}

export function workspaceFolderName(path: string): string {
  const normalized = normalizeWorkspacePath(path);
  return normalized.split(/[\\/]/).pop() || path.trim() || 'Workspaces';
}

export function isAppStorageWorkspacePath(path: string): boolean {
  const normalized = normalizeWorkspacePath(path);
  return !normalized || APP_STORAGE_PATH_PATTERN.test(normalized);
}

export function currentWorkspacePath(status: WorkspacePathStatus): string {
  return normalizeWorkspacePath(status.workspaceRoot || status.root || '');
}

export function sanitizeRecentWorkspaces(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (isAppStorageWorkspacePath(trimmed)) continue;
    const normalized = normalizeWorkspacePath(trimmed);
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(trimmed);
    if (result.length >= MAX_RECENT_WORKSPACES) break;
  }
  return result;
}

export function loadRecentWorkspaces(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_WORKSPACES_KEY);
    if (!raw) return [];
    return sanitizeRecentWorkspaces(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveRecentWorkspaces(paths: string[]): void {
  try {
    localStorage.setItem(RECENT_WORKSPACES_KEY, JSON.stringify(sanitizeRecentWorkspaces(paths)));
  } catch {
    // Ignore storage quota or privacy mode errors.
  }
}

export function addRecentWorkspace(paths: string[], path: string): string[] {
  const trimmed = path.trim();
  if (isAppStorageWorkspacePath(trimmed)) return sanitizeRecentWorkspaces(paths);
  const normalized = normalizeWorkspacePath(trimmed);
  return [
    trimmed,
    ...sanitizeRecentWorkspaces(paths).filter(item => normalizeWorkspacePath(item) !== normalized),
  ].slice(0, MAX_RECENT_WORKSPACES);
}

export function removeRecentWorkspace(paths: string[], path: string): string[] {
  const normalized = normalizeWorkspacePath(path);
  return paths.filter(item => normalizeWorkspacePath(item) !== normalized);
}

export function filterSwitchableWorkspaces(paths: string[], currentPath: string): string[] {
  const normalizedCurrent = normalizeWorkspacePath(currentPath);
  return sanitizeRecentWorkspaces(paths).filter(item => normalizeWorkspacePath(item) !== normalizedCurrent);
}
