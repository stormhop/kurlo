import { openFileDialog, readTextFile, replaceRequestStore } from '../../backend';
import { defaultRequestSettings } from './preferences';
import type { ProxyConfig, RequestSettings, RequestStore, SavedRequest } from '../../types/models';
import { normalizeThemeSettings, type AppTheme, type AppThemeMode } from '../../theme';
import { normalizeProxyConfig, proxyConfigForPersistence } from '../../proxy';
import { downloadTextFile } from '../../utils';

export type KurloBackupPreferences = {
  autosave?: boolean;
  autosaveDelayMs?: number;
  previewTabs?: boolean;
  appTheme?: AppTheme | AppThemeMode;
  shortcuts?: Record<string, string>;
  requestSettings?: Partial<RequestSettings>;
  proxyConfig?: ProxyConfig;
};
export type KurloBackupPayload = {
  kind: 'kurlo.backup';
  version: 1;
  exportedAt: string;
  store: RequestStore;
  preferences: KurloBackupPreferences;
};

type ParsedBackup = { store: RequestStore; preferences: unknown };

const NOT_A_BACKUP = 'The selected file is not a Kurlo backup. Choose a file saved with Export all data.';
const BACKUP_LISTS = ['workspaces', 'collections', 'requests'];

function countLabel(count: number, noun: string) {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

type DataBackupHost = {
  requestFiles: import('../requestFiles.svelte').RequestFiles;
  ensureAllRequestExamples: () => Promise<void>;
  dataTransferStatus: string;
  dataTransferStatusTimer: ReturnType<typeof setTimeout> | null;
  collectionImportToast: string;
  autosave: boolean;
  autosaveDelayMs: number;
  previewTabs: boolean;
  appTheme: AppTheme;
  shortcutOverrides: Record<string, string>;
  proxyConfig: ProxyConfig;
  requests: SavedRequest[];
  requestsById: Map<string, SavedRequest>;
  activeRequestId: string;
  openRequestIds: string[];
  dirtyRequestIds: Set<string>;
  savedRequestSnapshots: Map<string, SavedRequest>;
  unsavedRequestSnapshots: Map<string, SavedRequest>;
  requestStoreLoaded: boolean;
  currentRequestSettings: () => RequestSettings;
  setTheme: (settings: AppTheme) => void;
  saveShortcutSettings: () => void;
  applyRequestSettings: (settings: Partial<RequestSettings>) => void;
  saveRequestSettings: () => void;
  applySavedRequest: (req: SavedRequest) => void;
  setProxyConfig: (config: ProxyConfig) => void;
  setAutosave: (value: boolean) => void;
  setAutosaveDelay: (value: number) => void;
  setPreviewTabs: (value: boolean) => void;
  isRecord: (value: unknown) => value is Record<string, unknown>;
  closeFloatingMenus: () => void;
  hasUnsavedRequestChanges: () => boolean;
  openConfirmDialog: (title: string, message: string, confirmLabel?: string, danger?: boolean) => Promise<boolean>;
  openAlertDialog: (title: string, message: string) => Promise<void>;
  persistActiveRequestNow: (forceDisk?: boolean) => Promise<void>;
  requestsForStore: (nextRequests: SavedRequest[]) => SavedRequest[];
  requestStorePayload: (nextRequests?: SavedRequest[], activeId?: string, nextOpenIds?: string[]) => RequestStore;
  saveTextFile: (name: string, content: string) => Promise<boolean>;
  syncDirtyRequestIds: (next: Set<string>) => void;
  loadRequestWorkspace: () => Promise<void>;
  showDataTransferStatus: (message: string, timeout?: number) => void;
  kurloBackupPayload: (store: RequestStore) => KurloBackupPayload;
  parseAllDataBackup: (text: string) => ParsedBackup;
  applyImportedPreferences: (preferences: unknown) => void;
  importAllDataPayload: (parsed: ParsedBackup) => Promise<void>;
};

export const dataBackupFeature = {
  showDataTransferStatus(this: DataBackupHost, message: string, timeout = 3200) {
    this.dataTransferStatus = message;
    this.collectionImportToast = message;
    if (this.dataTransferStatusTimer) clearTimeout(this.dataTransferStatusTimer);
    this.dataTransferStatusTimer = setTimeout(() => {
      this.dataTransferStatus = '';
      if (this.collectionImportToast === message) this.collectionImportToast = '';
      this.dataTransferStatusTimer = null;
    }, timeout);
  },
  kurloBackupPayload(this: DataBackupHost, store: RequestStore): KurloBackupPayload {
    return {
      kind: 'kurlo.backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      store,
      preferences: {
        autosave: this.autosave,
        autosaveDelayMs: this.autosaveDelayMs,
        previewTabs: this.previewTabs,
        appTheme: this.appTheme,
        shortcuts: { ...this.shortcutOverrides },
        requestSettings: defaultRequestSettings(),
        proxyConfig: proxyConfigForPersistence(this.proxyConfig),
      },
    };
  },
  parseAllDataBackup(this: DataBackupHost, text: string): ParsedBackup {
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch { throw new Error(NOT_A_BACKUP); }
    if (!this.isRecord(parsed) || parsed.kind !== 'kurlo.backup') throw new Error(NOT_A_BACKUP);
    if (parsed.version !== 1) throw new Error('This backup was made by a newer version of Kurlo. Update Kurlo and try again.');
    const store = parsed.store;
    if (!this.isRecord(store) || !BACKUP_LISTS.every(key => Array.isArray(store[key]) && store[key].every(item => this.isRecord(item)))) {
      throw new Error('This Kurlo backup is damaged: its workspaces, collections or requests are missing.');
    }
    if (!(store.workspaces as unknown[]).length) throw new Error('This Kurlo backup has no workspaces.');
    return { store: store as RequestStore, preferences: parsed.preferences };
  },
  applyImportedPreferences(this: DataBackupHost, preferences: unknown) {
    if (!this.isRecord(preferences)) return;

    if (preferences.appTheme) {
      this.setTheme(normalizeThemeSettings(preferences.appTheme));
    }
    if (this.isRecord(preferences.shortcuts)) {
      const shortcuts: Record<string, string> = {};
      for (const [id, combo] of Object.entries(preferences.shortcuts)) {
        if (typeof combo === 'string') shortcuts[id] = combo;
      }
      this.shortcutOverrides = shortcuts;
      this.saveShortcutSettings();
    }
    if (this.isRecord(preferences.requestSettings)) {
      const activeRequest = this.requestsById.get(this.activeRequestId);
      this.applyRequestSettings(preferences.requestSettings as Partial<RequestSettings>);
      this.saveRequestSettings();
      if (activeRequest) this.applySavedRequest(activeRequest);
    }
    if (this.isRecord(preferences.proxyConfig)) {
      this.setProxyConfig(normalizeProxyConfig(preferences.proxyConfig));
    }
    if (typeof preferences.autosave === 'boolean') {
      this.setAutosave(preferences.autosave);
    }
    if (typeof preferences.autosaveDelayMs === 'number') {
      this.setAutosaveDelay(preferences.autosaveDelayMs);
    }
    if (typeof preferences.previewTabs === 'boolean') this.setPreviewTabs(preferences.previewTabs);
  },
  async exportAllData(this: DataBackupHost) {
    this.closeFloatingMenus();

    const unsavedCount = this.hasUnsavedRequestChanges()
      ? new Set([...this.dirtyRequestIds, ...(this.requestFiles?.dirtyIds ?? [])]).size
      : 0;
    const warning = 'The backup file contains secrets — auth tokens, OAuth credentials, AWS keys, and any environment values marked as secret. Treat it like a password file: keep it private and do not commit it to a public repo.';
    const manualNote = unsavedCount > 0
      ? ` You have ${unsavedCount} unsaved change${unsavedCount === 1 ? '' : 's'}. The backup includes the last saved version of each request.`
      : '';
    const confirmed = await this.openConfirmDialog('Export all data', warning + manualNote, 'Export');
    if (!confirmed) return;

    await this.persistActiveRequestNow();
    await this.ensureAllRequestExamples();
    const storeRequests = this.requestsForStore(this.requests);
    const store = this.requestStorePayload(storeRequests, this.activeRequestId, this.openRequestIds);
    const payload = this.kurloBackupPayload(store);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
    const name = `kurlo-backup-${stamp}.json`;
    const content = JSON.stringify(payload, null, 2);
    try {
      if (!(await this.saveTextFile(name, content))) return;
      this.showDataTransferStatus('Exported all data');
    } catch {
      downloadTextFile(name, content);
      this.showDataTransferStatus('Exported all data');
    }
  },
  async importAllDataPayload(this: DataBackupHost, parsed: ParsedBackup) {
    const store = { ...parsed.store, version: Number(parsed.store.version) || 2 };
    if (this.requestFiles && !await this.requestFiles.review()) return;
    const saved = await replaceRequestStore(JSON.stringify(store, null, 2));
    if (!saved.ok) throw new Error(saved.error || 'Could not write imported data');
    this.syncDirtyRequestIds(new Set());
    this.savedRequestSnapshots = new Map();
    this.unsavedRequestSnapshots = new Map();
    this.requestStoreLoaded = false;
    await this.loadRequestWorkspace();
    this.applyImportedPreferences(parsed.preferences);
  },
  async importAllData(this: DataBackupHost) {
    this.closeFloatingMenus();
    const path = await openFileDialog('Import Kurlo data backup');
    if (!path) return;
    try {
      const parsed = this.parseAllDataBackup(await readTextFile(path));
      const current = this.requests.filter(request => !request.isDraft).length;
      const incoming = parsed.store.requests.filter(request => !request.isDraft).length;
      const message = `This will replace workspaces, collections, requests, environments, history, and cookies in this app. You have ${countLabel(current, 'saved request')}; the backup has ${countLabel(incoming, 'saved request')} in ${countLabel(parsed.store.workspaces.length, 'workspace')}. A copy of the current data is kept in the import-backups folder.`;
      const confirmed = await this.openConfirmDialog('Import all data', message, 'Import', true);
      if (!confirmed) return;
      await this.importAllDataPayload(parsed);
      this.showDataTransferStatus('Imported all data');
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.showDataTransferStatus(`Import failed: ${detail}`, 5000);
      await this.openAlertDialog('Import failed', detail);
    }
  },
};
