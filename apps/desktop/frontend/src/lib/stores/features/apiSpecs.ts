import { fetchApiSpecRepo, listApiSpecVersions, readApiSpec, readApiSpecFile, readImportFile, resolveApiSpecFilePath, sendHttpRequest, type ApiSpecReadResult, type ApiSpecVersion } from '../../backend';
import { emptyAuthConfig, emptyHttpRequest } from '../../wire';
import { detectImportSource } from '../../importSource';
import type { ApiSpec, ApiSpecFollow, ApiSpecSource, Collection, OpenApiSource, PersistRequestStore, SavedRequest, Workspace, WorkspaceApiSpecs } from '../../types/models';
import {
  API_SPEC_CHECK_MINUTES,
  API_SPEC_NO_VERSION,
  apiSpecFileEntries,
  apiSpecFollow,
  apiSpecForFile,
  apiSpecHasOperations,
  apiSpecNameFromPath,
  apiSpecOperationCount,
  apiSpecLocation,
  apiSpecNewerVersion,
  apiSpecSilentChange,
  withApiSpecFollow,
  withApiSpecSource,
  withApiSpecVersion,
  withoutApiSpec,
  withoutApiSpecSource,
} from '../../apiSpecs';
import type { DraftTarget } from './requestCrud';
import type { TopView } from '../ui';

export type ApiSpecStatus = {
  state: 'idle' | 'checking' | 'ok' | 'error';
  message: string;
  head: string;
  version: string;
  commit: string;
  date: string;
  newer: string;
  silent: string;
  operations: number;
  checkedAt: number;
};

export type ApiSpecView =
  | { kind: 'source'; sourceId: string }
  | { kind: 'reference'; specId: string; collectionId: string; version: string; operation: string; tab: 'operations' | 'schemas'; schema: string };

export type LoadedApiSpec = { result: ApiSpecReadResult; spec: unknown; hash: string };

type SeenRecord = { hash: string; version: string };

export type ApiSpecDialogState = { open: boolean; sourceId: string; file?: string };

const SEEN_KEY = 'kurlo.apiSpecs.seen.v1';
const FETCH_THROTTLE_MS = 60_000;
const loadedByRepo = new Map<string, Map<string, Promise<LoadedApiSpec>>>();
const lastFetch = new Map<string, number>();

function readSeen(): Record<string, SeenRecord> {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    const parsed = raw ? JSON.parse(raw) as unknown : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, SeenRecord> : {};
  } catch {
    return {};
  }
}

function seenKey(workspaceId: string, specId: string) {
  return `${workspaceId}/${specId}`;
}

function writeSeen(key: string, record: SeenRecord | null) {
  try {
    const all = readSeen();
    if (record) all[key] = record;
    else delete all[key];
    localStorage.setItem(SEEN_KEY, JSON.stringify(all));
  } catch {
    return;
  }
}

async function contentHash(text: string) {
  const { openApiSpecHash } = await import('../../openapiSync');
  return openApiSpecHash(text);
}

function emptyStatus(): ApiSpecStatus {
  return { state: 'idle', message: '', head: '', version: '', commit: '', date: '', newer: '', silent: '', operations: -1, checkedAt: 0 };
}

type ApiSpecsHost = {
  workspaces: Workspace[];
  collections: Collection[];
  requests: SavedRequest[];
  activeWorkspaceId: string;
  topView: TopView;
  collectionImportToast: string;
  apiSpecStatus: Record<string, ApiSpecStatus>;
  apiSpecSourceChecking: Record<string, boolean>;
  apiSpecSourceErrors: Record<string, string>;
  apiSpecView: ApiSpecView | null;
  apiSpecDialog: ApiSpecDialogState;
  apiSpecReturnView: TopView;
  guardWorkspaceWritable: (action?: string) => boolean;
  persistRequestStore: PersistRequestStore;
  persistActiveRequestNow: (forceDisk?: boolean) => Promise<void>;
  closeFloatingMenus: () => void;
  openAlertDialog: (title: string, message: string) => Promise<void>;
  openConfirmDialog: (title: string, message: string, confirmLabel?: string, danger?: boolean) => Promise<boolean>;
  activeEnvironmentValues: () => Record<string, string>;
  resolveTemplate: (value: string, values?: Record<string, string>) => string;
  importOpenApiPayload: (payload: unknown, fileName: string, sourceUrl?: string, destination?: { workspaceId: string; persistEpoch: number }) => Promise<{ collectionId: string; requestCount: number }>;
  saveOpenApiSource: (collectionId: string, source: OpenApiSource | undefined) => Promise<boolean>;
  storeOpenApiBase: (collectionId: string, text: string) => Promise<boolean>;
  setOpenApiStatus: (collectionId: string, patch: Record<string, unknown>) => void;
  checkOpenApiSync: (collectionId: string, options?: { manual?: boolean; review?: boolean }) => Promise<void>;
  disconnectOpenApiSource: (collectionId: string) => Promise<void>;
  openNewDraft: (request: SavedRequest, target?: DraftTarget) => Promise<void>;
  switchRequest: (id: string) => Promise<void>;
  workspaceApiSpecs: (workspaceId?: string) => WorkspaceApiSpecs | undefined;
  apiSpecById: (specId: string, workspaceId?: string) => ApiSpec | undefined;
  apiSpecSourceById: (sourceId: string, workspaceId?: string) => ApiSpecSource | undefined;
  saveWorkspaceApiSpecs: (next: WorkspaceApiSpecs | undefined, workspaceId?: string) => Promise<boolean>;
  loadApiSpec: (specId: string, version?: string, workspaceId?: string) => Promise<LoadedApiSpec>;
  refreshApiSpecSource: (sourceId: string, options?: { force?: boolean; workspaceId?: string }) => Promise<boolean>;
  checkApiSpecSource: (sourceId: string, options?: { fetch?: boolean; workspaceId?: string }) => Promise<void>;
  checkApiSpec: (specId: string, workspaceId?: string) => Promise<void>;
  setApiSpecStatus: (specId: string, patch: Partial<ApiSpecStatus>) => void;
  collectionsForApiSpec: (specId: string, workspaceId?: string) => Collection[];
  linkCollectionToApiSpec: (collectionId: string, specId: string, spec: unknown, text: string) => Promise<boolean>;
  openApiSpecView: (view: ApiSpecView) => void;
  closeApiSpecView: () => void;
};

export const apiSpecsFeature = {
  workspaceApiSpecs(this: ApiSpecsHost, workspaceId = this.activeWorkspaceId) {
    return this.workspaces.find(workspace => workspace.id === workspaceId)?.apiSpecs;
  },

  apiSpecById(this: ApiSpecsHost, specId: string, workspaceId = this.activeWorkspaceId) {
    return this.workspaceApiSpecs(workspaceId)?.specs.find(spec => spec.id === specId);
  },

  apiSpecSourceById(this: ApiSpecsHost, sourceId: string, workspaceId = this.activeWorkspaceId) {
    return this.workspaceApiSpecs(workspaceId)?.sources.find(source => source.id === sourceId);
  },

  apiSpecStatusOf(this: ApiSpecsHost, specId: string): ApiSpecStatus {
    return this.apiSpecStatus[`${this.activeWorkspaceId}/${specId}`] ?? emptyStatus();
  },

  setApiSpecStatus(this: ApiSpecsHost, specId: string, patch: Partial<ApiSpecStatus>) {
    const key = `${this.activeWorkspaceId}/${specId}`;
    this.apiSpecStatus = { ...this.apiSpecStatus, [key]: { ...(this.apiSpecStatus[key] ?? emptyStatus()), ...patch } };
  },

  collectionsForApiSpec(this: ApiSpecsHost, specId: string, workspaceId = this.activeWorkspaceId) {
    return this.collections.filter(collection => collection.workspaceId === workspaceId && collection.openapi?.spec === specId && !collection.isInvalid);
  },

  async saveWorkspaceApiSpecs(this: ApiSpecsHost, next: WorkspaceApiSpecs | undefined, workspaceId = this.activeWorkspaceId) {
    if (!this.guardWorkspaceWritable('Changing API specs')) return false;
    const previous = this.workspaces;
    this.workspaces = this.workspaces.map(workspace => {
      if (workspace.id !== workspaceId) return workspace;
      const { apiSpecs: _old, ...rest } = workspace;
      return next && (next.sources.length || next.specs.length) ? { ...rest, apiSpecs: next } : rest;
    });
    const ok = await this.persistRequestStore();
    if (!ok) this.workspaces = previous;
    return ok;
  },

  async addApiSpecSource(this: ApiSpecsHost & { addApiSpecSources: (entries: { source: ApiSpecSource; specs: ApiSpec[] }[], options?: { createCollections?: boolean }) => Promise<boolean> }, source: ApiSpecSource, specs: ApiSpec[], options: { createCollections?: boolean } = {}) {
    return this.addApiSpecSources([{ source, specs }], options);
  },

  async addApiSpecSources(this: ApiSpecsHost, entries: { source: ApiSpecSource; specs: ApiSpec[] }[], options: { createCollections?: boolean } = {}) {
    if (!entries.length) return false;
    const workspaceId = this.activeWorkspaceId;
    const next = entries.reduce((current, entry) => withApiSpecSource(current, entry.source, entry.specs), this.workspaceApiSpecs(workspaceId));
    if (!next || !await this.saveWorkspaceApiSpecs(next, workspaceId)) return false;
    const specs = entries.flatMap(entry => entry.specs);
    let created = 0;
    const failures: string[] = [];
    for (const spec of specs) {
      try {
        const loadedSpec = await this.loadApiSpec(spec.id, spec.version, workspaceId);
        writeSeen(seenKey(workspaceId, spec.id), { hash: loadedSpec.hash, version: loadedSpec.result.version });
        this.setApiSpecStatus(spec.id, { state: 'ok', version: loadedSpec.result.version, head: loadedSpec.result.version, commit: loadedSpec.result.commit, date: loadedSpec.result.date, operations: apiSpecOperationCount(loadedSpec.spec), checkedAt: Date.now(), message: '', newer: '', silent: '' });
        if (!options.createCollections || !apiSpecHasOperations(loadedSpec.spec)) continue;
        const { collectionId } = await this.importOpenApiPayload(loadedSpec.spec, spec.name);
        if (await this.linkCollectionToApiSpec(collectionId, spec.id, loadedSpec.spec, loadedSpec.result.content)) created++;
        else failures.push(`${spec.name}: the collection was created, but Kurlo could not link it to the spec`);
      } catch (err) {
        failures.push(`${spec.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    if (failures.length) await this.openAlertDialog('Some specs could not be read', failures.join('\n'));
    const toast = created
      ? `Added ${specs.length} spec${specs.length === 1 ? '' : 's'} and ${created} collection${created === 1 ? '' : 's'}`
      : `Added ${specs.length} spec${specs.length === 1 ? '' : 's'}`;
    this.collectionImportToast = toast;
    setTimeout(() => { if (this.collectionImportToast === toast) this.collectionImportToast = ''; }, 3200);
    this.openApiSpecView(specs.length === 1 || entries.length > 1 ? { kind: 'reference', specId: specs[0].id, collectionId: '', version: '', operation: '', tab: 'operations', schema: '' } : { kind: 'source', sourceId: entries[0].source.id });
    return true;
  },

  async linkCollectionToApiSpec(this: ApiSpecsHost, collectionId: string, specId: string, spec: unknown, text: string) {
    const saved = await this.saveOpenApiSource(collectionId, { source: '', spec: specId, intervalMinutes: API_SPEC_CHECK_MINUTES });
    if (!saved) return false;
    const { canonicalSpecText } = await import('../../openapiSync');
    if (!await this.storeOpenApiBase(collectionId, canonicalSpecText(spec ?? JSON.parse(text)))) return false;
    this.setOpenApiStatus(collectionId, { state: 'in-sync', summary: 'In sync', pending: 0, checkedAt: Date.now(), message: '' });
    return true;
  },

  async createCollectionFromApiSpec(this: ApiSpecsHost, specId: string) {
    const spec = this.apiSpecById(specId);
    if (!spec || !this.guardWorkspaceWritable('Creating a collection')) return;
    try {
      const loadedSpec = await this.loadApiSpec(specId);
      if (!apiSpecHasOperations(loadedSpec.spec)) throw new Error(`${spec.name} has no operations, so there are no requests to create. Its reference still shows the schemas and webhooks.`);
      const { collectionId, requestCount } = await this.importOpenApiPayload(loadedSpec.spec, spec.name);
      if (!await this.linkCollectionToApiSpec(collectionId, specId, loadedSpec.spec, loadedSpec.result.content)) {
        throw new Error('The collection was created, but Kurlo could not link it to the spec.');
      }
      const toast = `Created ${spec.name} with ${requestCount} request${requestCount === 1 ? '' : 's'}`;
      this.collectionImportToast = toast;
      setTimeout(() => { if (this.collectionImportToast === toast) this.collectionImportToast = ''; }, 3200);
      if (this.apiSpecView?.kind === 'reference' && this.apiSpecView.specId === specId) this.apiSpecView = { ...this.apiSpecView, collectionId };
    } catch (err) {
      await this.openAlertDialog('Could not create the collection', err instanceof Error ? err.message : String(err));
    }
  },

  async connectCollectionToApiSpec(this: ApiSpecsHost, collectionId: string, specId: string) {
    if (!this.guardWorkspaceWritable('Linking a spec')) return false;
    const saved = await this.saveOpenApiSource(collectionId, { source: '', spec: specId, intervalMinutes: API_SPEC_CHECK_MINUTES });
    if (!saved) return false;
    await this.checkOpenApiSync(collectionId, { manual: true, review: true });
    return true;
  },

  async removeApiSpecSource(this: ApiSpecsHost, sourceId: string) {
    const source = this.apiSpecSourceById(sourceId);
    const apiSpecs = this.workspaceApiSpecs();
    if (!source || !apiSpecs) return;
    const specIds = apiSpecs.specs.filter(spec => spec.source === sourceId).map(spec => spec.id);
    const linked = specIds.flatMap(specId => this.collectionsForApiSpec(specId));
    const message = linked.length
      ? `Remove ${source.name} and its ${specIds.length} spec${specIds.length === 1 ? '' : 's'} from this workspace? ${linked.map(collection => collection.name).join(', ')} keep${linked.length === 1 ? 's' : ''} its requests but stop${linked.length === 1 ? 's' : ''} syncing.`
      : `Remove ${source.name} and its ${specIds.length} spec${specIds.length === 1 ? '' : 's'} from this workspace? The repository is not changed.`;
    if (!await this.openConfirmDialog('Remove spec source', message, 'Remove', true)) return;
    for (const collection of linked) await this.disconnectOpenApiSource(collection.id);
    if (!await this.saveWorkspaceApiSpecs(withoutApiSpecSource(this.workspaceApiSpecs(), sourceId))) return;
    for (const specId of specIds) writeSeen(seenKey(this.activeWorkspaceId, specId), null);
    if (this.apiSpecView && ((this.apiSpecView.kind === 'source' && this.apiSpecView.sourceId === sourceId) || (this.apiSpecView.kind === 'reference' && specIds.includes(this.apiSpecView.specId)))) this.closeApiSpecView();
  },

  async removeApiSpec(this: ApiSpecsHost, specId: string) {
    const spec = this.apiSpecById(specId);
    if (!spec) return;
    const linked = this.collectionsForApiSpec(specId);
    const message = linked.length
      ? `Remove ${spec.name} from this workspace? ${linked.map(collection => collection.name).join(', ')} keep${linked.length === 1 ? 's' : ''} its requests but stop${linked.length === 1 ? 's' : ''} syncing.`
      : `Remove ${spec.name} from this workspace? The spec file is not changed.`;
    if (!await this.openConfirmDialog('Remove API spec', message, 'Remove', true)) return;
    for (const collection of linked) await this.disconnectOpenApiSource(collection.id);
    if (!await this.saveWorkspaceApiSpecs(withoutApiSpec(this.workspaceApiSpecs(), specId))) return;
    writeSeen(seenKey(this.activeWorkspaceId, specId), null);
    if (this.apiSpecView?.kind === 'reference' && this.apiSpecView.specId === specId) this.closeApiSpecView();
  },

  async setApiSpecFollow(this: ApiSpecsHost, sourceId: string, follow: ApiSpecFollow, branch: string) {
    const apiSpecs = this.workspaceApiSpecs();
    if (!apiSpecs) return;
    if (!await this.saveWorkspaceApiSpecs(withApiSpecFollow(apiSpecs, sourceId, follow, branch.trim()))) return;
    loadedByRepo.clear();
    await this.checkApiSpecSource(sourceId);
  },

  async pinApiSpecVersion(this: ApiSpecsHost, specId: string, version: string) {
    const apiSpecs = this.workspaceApiSpecs();
    const spec = this.apiSpecById(specId);
    if (!apiSpecs || !spec) return;
    if ((spec.version ?? '') === version) return;
    if (!await this.saveWorkspaceApiSpecs(withApiSpecVersion(apiSpecs, specId, version))) return;
    this.setApiSpecStatus(specId, { newer: '' });
    if (this.apiSpecView?.kind === 'reference' && this.apiSpecView.specId === specId) this.apiSpecView = { ...this.apiSpecView, version: '' };
    await this.checkApiSpec(specId);
    for (const collection of this.collectionsForApiSpec(specId)) await this.checkOpenApiSync(collection.id, { manual: true, review: true });
  },

  async acknowledgeApiSpecChange(this: ApiSpecsHost, specId: string) {
    const head = await this.loadApiSpec(specId, '').catch(() => null);
    if (!head) return;
    writeSeen(seenKey(this.activeWorkspaceId, specId), { hash: head.hash, version: head.result.version });
    this.setApiSpecStatus(specId, { silent: '' });
    for (const collection of this.collectionsForApiSpec(specId)) await this.checkOpenApiSync(collection.id, { manual: true, review: true });
  },

  apiSpecCacheKey(this: ApiSpecsHost, specId: string, version: string, workspaceId = this.activeWorkspaceId) {
    const spec = this.apiSpecById(specId, workspaceId);
    const source = spec ? this.apiSpecSourceById(spec.source, workspaceId) : undefined;
    const address = source && !source.git ? this.resolveTemplate(source.file ?? source.url ?? '', this.activeEnvironmentValues()) : '';
    return JSON.stringify([workspaceId, source, spec?.path, version, address]);
  },

  loadApiSpec(this: ApiSpecsHost & { apiSpecCacheKey: (specId: string, version: string, workspaceId?: string) => string }, specId: string, version?: string, workspaceId = this.activeWorkspaceId): Promise<LoadedApiSpec> {
    const spec = this.apiSpecById(specId, workspaceId);
    const source = spec ? this.apiSpecSourceById(spec.source, workspaceId) : undefined;
    if (!spec || !source) return Promise.reject(new Error('This API spec is no longer in the workspace.'));
    const pinned = version ?? spec.version ?? '';
    const key = this.apiSpecCacheKey(specId, pinned, workspaceId);
    const repo = source.git ?? '';
    let loaded = loadedByRepo.get(repo);
    if (!loaded) {
      loaded = new Map();
      loadedByRepo.set(repo, loaded);
    }
    const cached = loaded.get(key);
    if (cached) return cached;
    const task = (async () => {
      let result: ApiSpecReadResult;
      if (source.git) {
        result = await readApiSpec(apiSpecLocation(source, spec, pinned));
      } else if (source.file) {
        const file = this.resolveTemplate(source.file, this.activeEnvironmentValues()).trim();
        result = file.includes('{{')
          ? { content: '', title: '', version: '', ref: '', commit: '', date: '', files: [], fetchedAt: 0, error: `The spec file ${source.file} uses a variable that is not set in the active environment.` }
          : await readApiSpecFile(file);
      } else {
        const values = this.activeEnvironmentValues();
        const url = this.resolveTemplate(source.url ?? '', values).trim();
        const headers = [{ key: 'Accept', value: 'application/json, application/yaml, text/yaml, text/plain;q=0.9, */*;q=0.8', enabled: true, isFile: false, fileName: '', contentType: '' }];
        for (const row of source.headers ?? []) {
          if (row.enabled === false || !row.key.trim()) continue;
          headers.push({ key: this.resolveTemplate(row.key, values), value: this.resolveTemplate(row.value, values), enabled: true, isFile: false, fileName: '', contentType: '' });
        }
        const response = await sendHttpRequest({
          ...emptyHttpRequest(), requestId: `api-spec-${specId}-${Date.now()}`, method: 'GET', url, headers, auth: emptyAuthConfig(), bodyType: 'none',
          followRedirects: true, maxRedirects: 10, timeoutMs: 30000, enableSSLVerification: !source.skipTlsVerification, encodeUrlAutomatically: true, disableCookieJar: true,
        });
        if (response.error && !response.statusCode) throw new Error(response.error);
        if (response.statusCode >= 400) throw new Error(`The spec URL answered ${response.status || response.statusCode}.`);
        result = { content: response.body ?? '', title: '', version: '', ref: '', commit: '', date: '', files: [], fetchedAt: Date.now() };
      }
      if (result.error) throw new Error(result.error);
      const { parseOpenApiResponse } = await import('../../openapi');
      const parsed = parseOpenApiResponse(result.content, '');
      const info = parsed && typeof parsed === 'object' && 'info' in parsed ? (parsed as { info?: { version?: unknown; title?: unknown } }).info : undefined;
      if (!result.version && typeof info?.version === 'string') result.version = info.version;
      if (!result.title && typeof info?.title === 'string') result.title = info.title;
      return { result, spec: parsed, hash: await contentHash(result.content) };
    })();
    loaded.set(key, task);
    task.catch(() => { if (loaded.get(key) === task) loaded.delete(key); });
    return task;
  },

  async refreshApiSpecSource(this: ApiSpecsHost, sourceId: string, options: { force?: boolean; workspaceId?: string } = {}) {
    const source = this.apiSpecSourceById(sourceId, options.workspaceId);
    if (!source) return false;
    if (!source.git) {
      loadedByRepo.clear();
      return true;
    }
    const last = lastFetch.get(source.git) ?? 0;
    if (!options.force && Date.now() - last < FETCH_THROTTLE_MS) return true;
    const result = await fetchApiSpecRepo(source.git);
    if (result.error) {
      this.apiSpecSourceErrors = { ...this.apiSpecSourceErrors, [sourceId]: result.error };
      return false;
    }
    const { [sourceId]: _removed, ...rest } = this.apiSpecSourceErrors;
    this.apiSpecSourceErrors = rest;
    loadedByRepo.delete(source.git);
    lastFetch.set(source.git, Date.now());
    return true;
  },

  async checkApiSpecSource(this: ApiSpecsHost, sourceId: string, options: { fetch?: boolean; workspaceId?: string } = {}) {
    const workspaceId = options.workspaceId ?? this.activeWorkspaceId;
    if (this.apiSpecSourceChecking[sourceId]) return;
    this.apiSpecSourceChecking = { ...this.apiSpecSourceChecking, [sourceId]: true };
    try {
      if (options.fetch !== false) await this.refreshApiSpecSource(sourceId, { force: options.fetch === true, workspaceId });
      const specs = this.workspaceApiSpecs(workspaceId)?.specs.filter(spec => spec.source === sourceId) ?? [];
      for (const spec of specs) await this.checkApiSpec(spec.id, workspaceId);
    } finally {
      const { [sourceId]: _done, ...rest } = this.apiSpecSourceChecking;
      this.apiSpecSourceChecking = rest;
    }
  },

  async checkApiSpec(this: ApiSpecsHost, specId: string, workspaceId = this.activeWorkspaceId) {
    const spec = this.apiSpecById(specId, workspaceId);
    const source = spec ? this.apiSpecSourceById(spec.source, workspaceId) : undefined;
    if (!spec || !source) return;
    this.setApiSpecStatus(specId, { state: 'checking', message: '' });
    try {
      const mode = apiSpecFollow(source);
      let head = '';
      if (source.git) {
        const versions = await listApiSpecVersions(apiSpecLocation(source, spec));
        if (versions.error) throw new Error(versions.error);
        head = versions.head;
      }
      const loadedSpec = await this.loadApiSpec(specId, spec.version, workspaceId);
      const headSpec = source.git && mode !== 'branch' && spec.version ? await this.loadApiSpec(specId, '', workspaceId) : loadedSpec;
      const key = seenKey(workspaceId, specId);
      const silent = apiSpecSilentChange(readSeen()[key], { hash: headSpec.hash, version: headSpec.result.version });
      if (!silent.changed) writeSeen(key, silent.seen);
      const newer = source.git ? apiSpecNewerVersion(mode, spec.version || loadedSpec.result.version, head) : '';
      this.setApiSpecStatus(specId, { state: 'ok', message: '', head, version: loadedSpec.result.version, commit: loadedSpec.result.commit, date: loadedSpec.result.date, operations: apiSpecOperationCount(loadedSpec.spec), newer, silent: silent.changed ? headSpec.result.version || API_SPEC_NO_VERSION : '', checkedAt: Date.now() });
    } catch (err) {
      this.setApiSpecStatus(specId, { state: 'error', message: err instanceof Error ? err.message : String(err), checkedAt: Date.now() });
    }
  },

  async listApiSpecVersionsFor(this: ApiSpecsHost, specId: string, follow?: ApiSpecFollow): Promise<{ versions: ApiSpecVersion[]; head: string; error?: string }> {
    const spec = this.apiSpecById(specId);
    const source = spec ? this.apiSpecSourceById(spec.source) : undefined;
    if (!spec || !source?.git) return { versions: [], head: '' };
    const location = apiSpecLocation(source, spec);
    const result = await listApiSpecVersions({ ...location, follow: follow ?? location.follow });
    return { versions: result.versions, head: result.head, ...(result.error ? { error: result.error } : {}) };
  },

  apiSpecSchedulerTick(this: ApiSpecsHost) {
    const apiSpecs = this.workspaceApiSpecs();
    if (!apiSpecs) return;
    const now = Date.now();
    for (const source of apiSpecs.sources) {
      const specs = apiSpecs.specs.filter(spec => spec.source === source.id);
      const last = Math.max(0, ...specs.map(spec => this.apiSpecStatus[`${this.activeWorkspaceId}/${spec.id}`]?.checkedAt ?? 0));
      if (now - last < API_SPEC_CHECK_MINUTES * 60_000) continue;
      void this.checkApiSpecSource(source.id);
    }
  },

  openApiSpecView(this: ApiSpecsHost, view: ApiSpecView) {
    this.closeFloatingMenus();
    if (this.topView !== 'apispec') this.apiSpecReturnView = this.topView;
    this.apiSpecView = view;
    this.topView = 'apispec';
  },

  openApiSpecSource(this: ApiSpecsHost, sourceId: string) {
    this.openApiSpecView({ kind: 'source', sourceId });
    void this.checkApiSpecSource(sourceId, { fetch: false });
  },

  openApiReference(this: ApiSpecsHost, target: { specId?: string; collectionId?: string; operation?: string; version?: string }) {
    const collection = target.collectionId ? this.collections.find(item => item.id === target.collectionId) : undefined;
    const specId = target.specId ?? collection?.openapi?.spec ?? '';
    this.openApiSpecView({ kind: 'reference', specId, collectionId: target.collectionId ?? (specId ? this.collectionsForApiSpec(specId)[0]?.id ?? '' : ''), version: target.version ?? '', operation: target.operation ?? '', tab: 'operations', schema: '' });
  },

  setApiReferenceView(this: ApiSpecsHost, patch: Partial<Extract<ApiSpecView, { kind: 'reference' }>>) {
    if (this.apiSpecView?.kind !== 'reference') return;
    this.apiSpecView = { ...this.apiSpecView, ...patch };
  },

  closeApiSpecView(this: ApiSpecsHost) {
    this.apiSpecView = null;
    if (this.topView === 'apispec') this.topView = this.apiSpecReturnView && this.apiSpecReturnView !== 'apispec' ? this.apiSpecReturnView : 'overview';
  },

  openAddApiSpecs(this: ApiSpecsHost, sourceId = '', file = '') {
    this.closeFloatingMenus();
    if (!this.guardWorkspaceWritable('Adding API specs')) return;
    this.apiSpecDialog = file ? { open: true, sourceId: '', file } : { open: true, sourceId };
  },

  async addApiSpecFile(this: ApiSpecsHost & { addApiSpecSources: (entries: { source: ApiSpecSource; specs: ApiSpec[] }[], options?: { createCollections?: boolean }) => Promise<boolean> }, path: string, options: { name?: string; createCollections?: boolean } = {}) {
    const entered = path.trim();
    if (!entered || !this.guardWorkspaceWritable('Adding API specs')) return false;
    const resolved = entered.includes('{{') ? undefined : await resolveApiSpecFilePath(entered);
    const stored = resolved?.relative || entered;
    const existingSpec = apiSpecForFile(this.workspaceApiSpecs(), stored, resolved?.path);
    if (existingSpec) {
      const toast = `${existingSpec.name} is already in API specs`;
      this.collectionImportToast = toast;
      setTimeout(() => { if (this.collectionImportToast === toast) this.collectionImportToast = ''; }, 3200);
      this.openApiSpecView({ kind: 'reference', specId: existingSpec.id, collectionId: '', version: '', operation: '', tab: 'operations', schema: '' });
      return true;
    }
    let label = options.name?.trim() ?? '';
    if (!label && resolved?.exists) label = (await readApiSpecFile(resolved.path)).title?.trim() ?? '';
    if (!label) label = apiSpecNameFromPath(stored);
    return this.addApiSpecSources(apiSpecFileEntries(this.workspaceApiSpecs(), [{ file: stored, name: label }]), { createCollections: options.createCollections });
  },

  async addApiSpecFiles(this: ApiSpecsHost & { addApiSpecSources: (entries: { source: ApiSpecSource; specs: ApiSpec[] }[], options?: { createCollections?: boolean }) => Promise<boolean> }, files: { file: string; name: string }[], options: { createCollections?: boolean } = {}) {
    if (!files.length || !this.guardWorkspaceWritable('Adding API specs')) return false;
    const apiSpecs = this.workspaceApiSpecs();
    const fresh = files.filter(file => !apiSpecForFile(apiSpecs, file.file));
    if (!fresh.length) {
      const toast = files.length === 1 ? `${files[0].name} is already in API specs` : 'These specs are already in API specs';
      this.collectionImportToast = toast;
      setTimeout(() => { if (this.collectionImportToast === toast) this.collectionImportToast = ''; }, 3200);
      return true;
    }
    return this.addApiSpecSources(apiSpecFileEntries(apiSpecs, fresh), options);
  },

  async dropFilesOnApiSpecs(this: ApiSpecsHost & { importDroppedFiles: (paths: string[]) => Promise<void>; openAddApiSpecs: (sourceId?: string, file?: string) => void }, paths: string[]) {
    const [path, ...rest] = paths;
    if (!path) return;
    const file = await readImportFile(path);
    if (file.error && (await resolveApiSpecFilePath(path))?.isDir) {
      this.openAddApiSpecs('', path);
      if (rest.length) await this.importDroppedFiles(rest);
      return;
    }
    if (file.error || detectImportSource(file.name || path, file.content) !== 'openapi') {
      await this.importDroppedFiles(paths);
      return;
    }
    this.openAddApiSpecs('', file.path || path);
    if (rest.length) await this.importDroppedFiles(rest);
  },

  closeAddApiSpecs(this: ApiSpecsHost) {
    this.apiSpecDialog = { open: false, sourceId: '' };
  },

  async tryApiOperation(this: ApiSpecsHost, specOrCollection: { specId?: string; collectionId?: string; spec: unknown }, operationKey: string) {
    if (!this.guardWorkspaceWritable('Creating drafts')) return;
    const { openApiImportFromSpec, openApiCollectionName } = await import('../../openapi');
    const collection = specOrCollection.collectionId ? this.collections.find(item => item.id === specOrCollection.collectionId) : undefined;
    const name = collection?.name ?? openApiCollectionName(specOrCollection.spec, 'API');
    const imported = openApiImportFromSpec(specOrCollection.spec, collection?.id ?? '', name);
    const request = imported.requests.find(item => item.openapi === operationKey);
    if (!request) {
      await this.openAlertDialog('Operation not found', `${operationKey} is not in this version of the spec.`);
      return;
    }
    let url = request.url;
    if (!collection) {
      for (const row of imported.defaults.variables) url = url.split(`{{${row.key}}}`).join(row.value);
    }
    await this.persistActiveRequestNow();
    const { examples: _examples, ...draft } = { ...request, url };
    await this.openNewDraft(draft as SavedRequest, collection ? { collectionId: collection.id, folderPath: request.folderPath ?? [] } : undefined);
  },
};
