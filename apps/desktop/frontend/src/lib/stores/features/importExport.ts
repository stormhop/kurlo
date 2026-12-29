import { stringifyLosslessJson } from '../../losslessJson';
import type { CollectionTextFilesResult } from '../../wire';
import { environmentChain } from '../../environmentInheritance';
import { requestExamplesPending } from '../../examples';
import { exportCollectionDocs, chooseImportFile, hasNativeImportDialog, inspectRequestFile, openDirectoryDialog, readCollectionTextFiles, readImportFile, sendHttpRequest, writeCollectionTextFiles, writeNewCollectionTextFiles } from '../../backend';
import { parseDocument, detectImportSource, isBrunoFolder, isPostmanV3Document, isPostmanV3Folder, type ImportSource } from '../../importSource';
import { emptyAuthConfig, emptyHttpRequest } from '../../wire';
import type { BodyType, Collection, CollectionDefaults, Environment, FolderDefaults, KVRow, RequestHistoryEntry, SavedRequest, Workspace } from '../../types/models';
import type { PostmanReport, PostmanSource, PostmanTarget } from '../../postmanReport';
import type { PostmanInput } from './postmanImport';
import { buildPostmanReport } from '../../postmanSummary';
import { mkRow } from '../../constants';
import type { TopView } from '../ui';
import { filesystemNameFromName, makeCollection, normalizeCollection, normalizeEnvironment, normalizeSavedRequest } from '../../normalizers';
import { normalizeCollectionDefaults } from '../../collectionDefaults';
import { downloadTextFile, safeFileName } from '../../utils';
import { requestsHaveExportSecrets } from '../../secretExport';
import { flattenedEnvironment } from '../../environmentInheritance';
import type { OpenApiExportFormat } from '../../openapi';
import type { DialogHeading, DialogOption, TransferFormat } from '../../types/dialog';

type ImportedCollectionDefaults = { variables?: KVRow[]; auth?: import('../../types/models').AuthState };
export type ImportDestination = { workspaceId: string; persistEpoch: number };
type ImportedRequests = { collectionId: string; requestCount: number };

export function normalizeSpecUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed.replace(/^\/+/, '')}`;
}

function headerValue(headers: Array<{ key: string; value: string }> | undefined, name: string): string {
  return headers?.find(header => header.key.toLowerCase() === name.toLowerCase())?.value ?? '';
}

export type UrlImportOptions = { skipTlsVerification?: boolean; keepInSync?: boolean };

export function looksLikeTlsCertificateError(message: string): boolean {
  return /x509|certificate|tls: failed to verify|unknown authority/i.test(message);
}

async function fetchImportDocument(url: string, options: UrlImportOptions = {}, accept = 'application/json, application/yaml, text/yaml, text/plain;q=0.9, */*;q=0.8'): Promise<{ body: string; contentType: string; url: string }> {
  const response = await sendHttpRequest({
    ...emptyHttpRequest(),
    requestId: `import-url-${Date.now()}`,
    method: 'GET',
    url,
    headers: [{
      key: 'Accept',
      value: accept,
      enabled: true,
      isFile: false,
      fileName: '',
      contentType: '',
    }],
    auth: emptyAuthConfig(),
    bodyType: 'none',
    followRedirects: true,
    maxRedirects: 10,
    timeoutMs: 30000,
    enableSSLVerification: !options.skipTlsVerification,
    encodeUrlAutomatically: true,
    disableCookieJar: true,
    wholeBody: true,
  });
  if (response.error && !(response.statusCode >= 400)) {
    if (!options.skipTlsVerification && looksLikeTlsCertificateError(response.error)) {
      throw new Error(`${response.error}. If you trust this server, import again with "Skip TLS certificate check" ticked.`);
    }
    throw new Error(response.error);
  }
  if (response.statusCode >= 400) {
    throw new Error(`That URL answered ${response.status || response.statusCode}.`);
  }
  return { body: response.body ?? '', contentType: headerValue(response.headers, 'content-type'), url: response.sentRequests?.at(-1)?.url || url };
}

const WSDL_ACCEPT = 'text/xml, application/wsdl+xml, application/xml;q=0.9, */*;q=0.8';

export function fileUrlFromPath(path: string): string {
  const normalized = path.replace(/\\/g, '/');
  return encodeURI(`file://${normalized.startsWith('/') ? '' : '/'}${normalized}`).replace(/[?#]/g, encodeURIComponent);
}

export function pathFromFileUrl(url: string): string {
  const path = decodeURIComponent(new URL(url).pathname);
  return /^\/[A-Za-z]:\//.test(path) ? path.slice(1) : path;
}

type WsdlOrigin = { base: string; load: (url: string) => Promise<string | { text: string; url: string }> };

function wsdlFileOrigin(filePath: string): WsdlOrigin | undefined {
  if (!filePath) return undefined;
  return {
    base: fileUrlFromPath(filePath),
    load: async url => {
      if (!url.startsWith('file:')) {
        const fetched = await fetchImportDocument(url, {}, WSDL_ACCEPT);
        return { text: fetched.body, url: fetched.url };
      }
      const file = await readImportFile(pathFromFileUrl(url));
      if (file.error) throw new Error(file.error);
      return file.content;
    },
  };
}

export type ImportedCollectionBundle = {
  id?: string;
  name: string;
  description: string;
  defaults?: Partial<CollectionDefaults>;
  folderPaths?: string[][];
  folderDefaults?: FolderDefaults[];
  requests: SavedRequest[];
  environments?: Environment[];
};

function fileSegmentForExport(name: string) {
  return safeFileName(name).replace(/\s+/g, '-') || 'collection';
}

type OnSaved = (collection: Collection, requests: SavedRequest[]) => Promise<void>;
type PostmanBatch = { destination: ImportDestination; sources: PostmanSource[]; selectedV3Folder?: boolean };

export type ImportExportHost = {
  postmanReports: Record<string, PostmanReport>;
  postmanReportOpen: string;
  postmanNotice: PostmanReport | null;
  postmanTarget: PostmanTarget | null;
  postmanImporting: string;
  addApiSpecFile: (path: string, options?: { name?: string; createCollections?: boolean }) => Promise<boolean>;
  requestsForStore: (requests: SavedRequest[]) => SavedRequest[];
  environmentsForStore: (environments: Environment[]) => Environment[];
  globalsForStore: () => KVRow[];
  ensureRequestExamples: (ids: string[]) => Promise<void>;
  ensureCollectionExamples: (collectionId: string) => Promise<void>;
  changeGlobalsEverywhere: (change: (rows: KVRow[]) => KVRow[]) => void;
  collectionImportSource: ImportSource;
  collectionImportToast: string;
  collectionImportSummary: string;
  collections: Collection[];
  folderCollapseState: Record<string, boolean>;
  folderCollapseKey: (collectionId: string, path: string[]) => string;
  requests: SavedRequest[];
  environments: Environment[];
  workspaces: Workspace[];
  activeWorkspaceId: string;
  requestStorePersistEpoch: number;
  activeEnvironmentId: string;
  openRequestIds: string[];
  requestHistory: RequestHistoryEntry[];
  topView: TopView;
  _postmanImportInput: HTMLInputElement | undefined;
  guardWorkspaceWritable: (action?: string) => boolean;
  closeFloatingMenus: () => void;
  openSelectDialog: (title: DialogHeading, message: string, options: DialogOption[], confirmLabel?: string, cancelLabel?: string) => Promise<string | false | null>;
  openAlertDialog: (title: DialogHeading, message: string) => Promise<void>;
  openPromptDialog: (title: DialogHeading, initialValue?: string, message?: string, placeholder?: string, confirmLabel?: string) => Promise<string | null>;
  persistActiveRequestNow: (forceDisk?: boolean) => Promise<void>;
  persistRequestStore: (nextRequests?: SavedRequest[], activeId?: string, nextOpenIds?: string[], nextWorkspaces?: Workspace[], nextCollections?: Collection[], workspaceId?: string, nextHistory?: RequestHistoryEntry[], nextEnvironments?: Environment[], nextActiveEnvId?: string) => Promise<boolean>;
  updateRequestDirtyState: (id: string) => void;
  applySavedRequest: (req: SavedRequest) => void;
  savedRequestIsRealtime: (req: SavedRequest) => boolean;
  savedRequestIsGraphQL: (req: SavedRequest) => boolean;
  stripBodyComments: (source: string, type: BodyType) => string;
  defaultWorkspaceParentForDialogs: () => Promise<string>;
  saveTextFile: (name: string, content: string) => Promise<boolean>;
  isRecord: (value: unknown) => value is Record<string, unknown>;
  importBrunoOpenCollectionFolder: () => Promise<void>;
  importBrunoFolderFiles: (root: string, result: CollectionTextFilesResult) => Promise<void>;
  importDroppedFolder: (path: string, batch: PostmanBatch) => Promise<boolean>;
  importCollectionFolder: (root: string, preloaded?: CollectionTextFilesResult, batch?: PostmanBatch) => Promise<void>;
  importCollectionPayload: (text: string, fileName: string, source: Exclude<ImportSource, 'postman'>, destination?: ImportDestination, filePath?: string) => Promise<number>;
  runCollectionFileImport: (text: string, fileName: string, source: ImportSource, destination?: ImportDestination, filePath?: string, batch?: PostmanBatch) => Promise<void>;
  importAsyncApiPayload: (text: string, fileName: string, filePath: string, destination: ImportDestination) => Promise<number>;
  importOpenCollectionFiles: (files: Array<{ path: string; content: string }>, fallbackName: string) => Promise<number>;
  importHarPayload: (payload: unknown, fileName: string) => Promise<number>;
  importWsdlPayload: (text: string, fileName: string, destination?: ImportDestination, origin?: WsdlOrigin) => Promise<number>;
  importWsdlFromUrl: (wsdlUrl: string, options?: UrlImportOptions) => Promise<number>;
  openWsdlUrlImport: () => Promise<void>;
  importRequestsPayload: (collectionName: string, buildRequests: (collectionId: string, collectionName: string) => SavedRequest[], collectionDefaults?: ImportedCollectionDefaults | (() => ImportedCollectionDefaults | undefined), destination?: ImportDestination, existingCollectionId?: string) => Promise<ImportedRequests>;
  importCollectionBundle: (bundle: ImportedCollectionBundle, destination?: ImportDestination, onSaved?: OnSaved) => Promise<number>;
  globalVariables: KVRow[];
  importHttpFilePayload: (text: string, fileName: string) => Promise<number>;
  importInsomniaPayload: (payload: unknown, fileName: string, destination?: ImportDestination) => Promise<number>;
  importOpenApiPayload: (payload: unknown, fileName: string, sourceUrl?: string, destination?: ImportDestination) => Promise<ImportedRequests>;
  importOpenApiFromUrl: (specUrl: string, options?: UrlImportOptions) => Promise<number>;
  openPromptWithToggleDialog: (title: DialogHeading, message: string, placeholder: string, confirmLabel: string, toggle: { label: string; hint?: string; checked?: boolean; warn?: boolean } | Array<{ label: string; hint?: string; checked?: boolean; warn?: boolean }>) => Promise<{ value: string; checked: boolean; checks: boolean[] } | null>;
  linkImportedOpenApiCollection: (collectionId: string, source: { url: string; skipTlsVerification?: boolean }, spec: unknown) => Promise<boolean>;
  openOpenApiUrlImport: () => Promise<void>;
  collectionWithInlineProfiles: (collection: Collection, requests: SavedRequest[]) => { collection: Collection; requests: SavedRequest[] };
  exportCollectionToOpenCollection: (collectionId: string) => Promise<void>;
  exportCollectionToPostman: (collectionId: string) => Promise<void>;
  exportCollectionToPostmanV3: (collectionId: string) => Promise<void>;
  exportCollectionToInsomnia: (collectionId: string) => Promise<void>;
  exportCollectionToOpenApi: (collectionId: string, format: OpenApiExportFormat) => Promise<void>;
  chooseCollectionSecretExportMode: (reqs: SavedRequest[], title: DialogHeading) => Promise<boolean | null>;
};

function importDestination(host: ImportExportHost): ImportDestination {
  return { workspaceId: host.activeWorkspaceId || host.workspaces[0]?.id || '', persistEpoch: host.requestStorePersistEpoch };
}

function requireImportDestination(host: ImportExportHost, destination: ImportDestination) {
  const current = importDestination(host);
  if (current.workspaceId !== destination.workspaceId || current.persistEpoch !== destination.persistEpoch) {
    throw new Error('The workspace changed during import. Open the intended workspace and try again.');
  }
  if (!destination.workspaceId) throw new Error('No workspace available');
  if (!host.guardWorkspaceWritable('Importing')) throw new Error('Kurlo could not write to the workspace.');
}

async function confirmImportedRequests(host: ImportExportHost, destination: ImportDestination, requests: SavedRequest[], write: Promise<boolean>) {
  const saved = await write;
  if (destination.persistEpoch !== host.requestStorePersistEpoch) throw new Error('The workspace changed during import.');
  if (saved) return;
  for (const request of requests) host.updateRequestDirtyState(request.id);
  throw new Error('Kurlo could not save the workspace.');
}

async function importEnvironments(host: ImportExportHost, imported: Environment[], destination: ImportDestination) {
  requireImportDestination(host, destination);
  await host.persistActiveRequestNow();
  requireImportDestination(host, destination);
  const environments = [...host.environments, ...imported.map(environment => normalizeEnvironment(environment, destination.workspaceId))];
  host.environments = environments;
  await confirmImportedRequests(host, destination, [], host.persistRequestStore(host.requests, undefined, host.openRequestIds, host.workspaces, host.collections, destination.workspaceId, host.requestHistory, environments, host.activeEnvironmentId));
}

function collapseImportedCollection(host: ImportExportHost, collection: Collection, requests: SavedRequest[]) {
  collection.collapsed = true;
  const next = { ...host.folderCollapseState };
  const paths = [
    ...(collection.folderPaths ?? []),
    ...(collection.folderDefaults ?? []).map(folder => folder.path),
    ...requests.map(request => request.folderPath ?? []),
  ];
  for (const path of paths) {
    for (let depth = 1; depth <= path.length; depth += 1) {
      next[host.folderCollapseKey(collection.id, path.slice(0, depth))] = true;
    }
  }
  host.folderCollapseState = next;
}

function finishPostmanBatch(host: ImportExportHost, batch: PostmanBatch) {
  if (!batch.sources.length) return;
  const { workspaceId, persistEpoch } = batch.destination;
  const current = importDestination(host);
  if (current.persistEpoch !== persistEpoch || current.workspaceId !== workspaceId) return;
  const report = buildPostmanReport(workspaceId, batch.sources, host.activeEnvironmentId);
  host.postmanReports = { ...host.postmanReports, [workspaceId]: report };
  host.postmanTarget = null;
  host.postmanNotice = null;
  if (report.issues.length || !report.saved) {
    host.postmanReportOpen = workspaceId;
    return;
  }
  host.postmanReportOpen = '';
  host.postmanNotice = report;
  setTimeout(() => {
    if (host.postmanNotice === report) host.postmanNotice = null;
  }, 6000);
}

async function runPostmanImport(host: ImportExportHost, input: PostmanInput, destination: ImportDestination, batch?: PostmanBatch) {
  host.postmanImporting = destination.workspaceId;
  host.postmanNotice = null;
  try {
    const { importPostmanSource } = await import('./postmanImport');
    const guard = () => requireImportDestination(host, destination);
    guard();
    const source = await importPostmanSource(host, input, destination, guard);
    if (batch) batch.sources.push(source);
    else finishPostmanBatch(host, { destination, sources: [source] });
  } catch {
    host.collectionImportToast = 'Import stopped. Check the workspace and try again.';
    setTimeout(() => { if (host.collectionImportToast.startsWith('Import stopped.')) host.collectionImportToast = ''; }, 3600);
  } finally {
    host.postmanImporting = '';
  }
}

function exportHeading(title: string, format?: TransferFormat): DialogHeading {
  return { title, direction: 'export', format };
}

export const importExportFeature = {
  async openPostmanImport(this: ImportExportHost) {
    if (!this.guardWorkspaceWritable('Importing')) return;
    this.closeFloatingMenus();
    const destination = importDestination(this);
    const source = await this.openSelectDialog({ title: 'Import collection', direction: 'import' }, 'Choose the source format to import:', [
      { value: 'postman', label: 'Postman collection', format: 'postman', description: 'Import a Postman v2.0/v2.1 collection, environment, or globals JSON file.' },
      { value: 'postman-v3', label: 'Postman v3 collection folder', format: 'postman', description: 'Import a Postman v12 collection folder with .request.yaml files, environments and globals.' },
      { value: 'openapi', label: 'OpenAPI / Swagger', format: 'openapi', description: 'Import OpenAPI 3.x or Swagger 2.0 JSON/YAML specs.' },
      { value: 'openapi-url', label: 'OpenAPI / Swagger from URL', format: 'openapi', description: 'Fetch a spec from a link — https://api.example.com/openapi.json' },
      { value: 'insomnia', label: 'Insomnia export', format: 'insomnia', description: 'Import an Insomnia v5 YAML or v4 JSON export with its folders and environments.' },
      { value: 'bruno', label: 'Bruno / OpenCollection', format: 'bruno', description: 'Import a Bruno collection folder with opencollection.yml or legacy .bru files.' },
      { value: 'wsdl', label: 'WSDL / SOAP', format: 'wsdl', description: 'Build SOAP 1.1 and 1.2 requests with sample envelopes from a WSDL 1.1 file.' },
      { value: 'wsdl-url', label: 'WSDL from URL', format: 'wsdl', description: 'Fetch a WSDL from a link — https://example.com/Service.svc?wsdl' },
      { value: 'asyncapi', label: 'AsyncAPI', format: 'asyncapi', description: 'Build Kafka, MQTT, NATS and RabbitMQ requests from an AsyncAPI 2.x or 3.x JSON/YAML document.' },
      { value: 'har', label: 'HAR from DevTools', format: 'har', description: 'Turn captured browser traffic into requests.' },
      { value: 'httpfile', label: '.http / .rest file', format: 'httpfile', description: 'Import a JetBrains HTTP Client or VS Code REST Client file.' },
    ], 'Import');
    if (!source) return;
    if (source === 'openapi-url') {
      await this.openOpenApiUrlImport();
      return;
    }
    if (source === 'wsdl-url') {
      await this.openWsdlUrlImport();
      return;
    }
    if (source === 'postman-v3') {
      const batch = { destination, sources: [], selectedV3Folder: true };
      const root = await openDirectoryDialog('Import Postman v3 collection folder');
      if (root) {
        await this.importCollectionFolder(root, undefined, batch);
        finishPostmanBatch(this, batch);
      }
      return;
    }
    this.collectionImportSource = source as ImportSource;
    if (this.collectionImportSource === 'bruno') {
      await this.importBrunoOpenCollectionFolder();
      return;
    }
    if (!hasNativeImportDialog()) {
      this._postmanImportInput?.click();
      return;
    }
    const importSource = this.collectionImportSource;
    const file = await chooseImportFile(importSource);
    if (file.error) {
      this.collectionImportToast = `Import failed: ${file.error}`;
      setTimeout(() => (this.collectionImportToast = ''), 3200);
      return;
    }
    if (file.path) await this.runCollectionFileImport(file.content, file.name, importSource, destination, file.path);
  },
  async importDroppedFiles(this: ImportExportHost, paths: string[]) {
    const destination = importDestination(this);
    const batch: PostmanBatch = { destination, sources: [] };
    for (const path of paths) {
      const file = await readImportFile(path);
      const name = file.name || path.split(/[\\/]/).pop() || path;
      if (file.error && await this.importDroppedFolder(path, batch)) continue;
      if (!file.error && isPostmanV3Document(name, file.content)) {
        await runPostmanImport(this, { single: true, files: [{ path: name, content: file.content }], name: name.replace(/\.request\.ya?ml$/i, '').replace(/\.ya?ml$/i, '') }, destination, batch);
        continue;
      }
      const source = file.error ? null : detectImportSource(name, file.content)
        ?? (/\.postman_(collection|environment|globals)\.json$/i.test(name) ? 'postman' : null);
      if (source === 'openapi' || source === 'asyncapi' || (!file.error && /\.proto$/i.test(name))) {
        await this.addApiSpecFile(file.path || path, { createCollections: true });
        continue;
      }
      if (!source) {
        this.collectionImportToast = file.error ? `Import failed: ${file.error}` : `Kurlo can't import ${name}`;
        setTimeout(() => (this.collectionImportToast = ''), 3200);
        continue;
      }
      await this.runCollectionFileImport(file.content, name, source, destination, file.path || path, batch);
    }
    finishPostmanBatch(this, batch);
  },
  async openOpenApiUrlImport(this: ImportExportHost) {
    if (!this.guardWorkspaceWritable('Importing')) return;
    const entered = await this.openPromptWithToggleDialog(
      { title: 'Import from URL', direction: 'import', format: 'openapi' },
      'Paste a link to an OpenAPI 3.x or Swagger 2.0 document. Kurlo fetches it and builds a collection from the paths it declares.',
      'https://api.example.com/openapi.json',
      'Import',
      [
        { label: 'Keep in sync with this URL', hint: 'Kurlo checks the spec every 15 minutes and asks before changing requests.', checked: true, warn: false },
        { label: 'Skip TLS certificate check', hint: 'For self-signed or internal certificates. Only use it for a server you trust.' },
      ],
    );
    if (!entered?.value.trim()) return;
    const [keepInSync = false, skipTlsVerification = false] = entered.checks;
    this.collectionImportToast = 'Fetching spec…';
    try {
      const count = await this.importOpenApiFromUrl(entered.value, { skipTlsVerification, keepInSync });
      this.collectionImportToast = this.collectionImportSummary
        || (count ? `Imported ${count} request${count === 1 ? '' : 's'}` : 'Imported empty collection');
      this.collectionImportSummary = '';
    } catch (err) {
      this.collectionImportToast = '';
      await this.openAlertDialog({ title: 'Import from URL failed', direction: 'import', format: 'openapi' }, err instanceof Error ? err.message : String(err));
      return;
    } finally {
      this.collectionImportSummary = '';
    }
    setTimeout(() => (this.collectionImportToast = ''), 3200);
  },
  async importOpenApiFromUrl(this: ImportExportHost, specUrl: string, options: UrlImportOptions = {}) {
    const destination = importDestination(this);
    requireImportDestination(this, destination);
    const url = normalizeSpecUrl(specUrl);
    if (!url) throw new Error('Enter a URL to import from.');
    const { parseOpenApiResponse, openApiNameFromUrl } = await import('../../openapi');
    const { body, contentType } = await fetchImportDocument(url, options);
    const spec = parseOpenApiResponse(body, contentType);
    requireImportDestination(this, destination);
    const { collectionId, requestCount } = await this.importOpenApiPayload(spec, openApiNameFromUrl(url), url, destination);
    if (options.keepInSync) {
      const linked = await this.linkImportedOpenApiCollection(collectionId, { url, skipTlsVerification: options.skipTlsVerification }, spec);
      if (!linked) throw new Error('The collection was imported, but Kurlo could not save its OpenAPI sync settings or spec snapshot.');
    }
    return requestCount;
  },
  async onPostmanImportFile(this: ImportExportHost, e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0]; input.value = ''; if (!file) return;
    const source = this.collectionImportSource;
    const destination = importDestination(this);
    await this.runCollectionFileImport(await file.text(), file.name, source, destination);
  },
  async runCollectionFileImport(this: ImportExportHost, text: string, fileName: string, source: ImportSource, destination = importDestination(this), filePath = '', batch?: PostmanBatch) {
    this.postmanNotice = null;
    if (source === 'postman') return runPostmanImport(this, { text, name: fileName }, destination, batch);
    try {
      this.collectionImportSummary = '';
      const count = await this.importCollectionPayload(text, fileName, source, destination, filePath);
      this.collectionImportToast = this.collectionImportSummary
        || (count ? `Imported ${count} request${count === 1 ? '' : 's'}` : 'Imported empty collection');
      this.collectionImportSummary = '';
    } catch (err) {
      this.collectionImportToast = `Import failed: ${err instanceof Error ? err.message : String(err)}`;
    } finally { setTimeout(() => (this.collectionImportToast = ''), 3200); }
  },
  async importCollectionPayload(this: ImportExportHost, text: string, fileName: string, source: Exclude<ImportSource, 'postman'>, destination = importDestination(this), filePath = '') {
    requireImportDestination(this, destination);
    if (source === 'asyncapi') return this.importAsyncApiPayload(text, fileName, filePath, destination);
    if (source === 'wsdl') return this.importWsdlPayload(text, fileName, destination, wsdlFileOrigin(filePath));
    if (source === 'bruno') {
      return this.importOpenCollectionFiles([{ path: fileName, content: text }], fileName.replace(/\.(bru|ya?ml)$/i, '') || 'Bruno Collection');
    }
    if (source === 'httpfile') return this.importHttpFilePayload(text, fileName);
    if (source === 'insomnia') return this.importInsomniaPayload(parseDocument(text), fileName, destination);
    if (source === 'har') return this.importHarPayload(JSON.parse(text) as unknown, fileName);
    const { parseOpenApiDocument } = await import('../../openapi');
    const spec = parseOpenApiDocument(text);
    const { requestCount } = await this.importOpenApiPayload(spec, fileName, '', destination);
    return requestCount;
  },
  async importDroppedFolder(this: ImportExportHost, path: string, batch: PostmanBatch) {
    const result = await readCollectionTextFiles(path);
    if (result.error || !(isPostmanV3Folder(result.files) || isBrunoFolder(result.files))) return false;
    await this.importCollectionFolder(path, result, batch);
    return true;
  },
  async importCollectionFolder(this: ImportExportHost, root: string, preloaded?: CollectionTextFilesResult, batch?: PostmanBatch) {
    const destination = batch?.destination ?? importDestination(this);
    if (!this.guardWorkspaceWritable('Importing')) return;
    const result = preloaded ?? await readCollectionTextFiles(root);
    const name = result.name || root.split(/[\\/]/).pop() || '';
    if (!result.error && (isPostmanV3Folder(result.files) || (batch?.selectedV3Folder && !isBrunoFolder(result.files)))) {
      await runPostmanImport(this, { files: result.files, name: name || 'Postman Collection' }, destination, batch);
      return;
    }
    await this.importBrunoFolderFiles(root, result);
  },
  async importBrunoOpenCollectionFolder(this: ImportExportHost) {
    if (!this.guardWorkspaceWritable('Importing')) return;
    const batch = { destination: importDestination(this), sources: [] };
    const root = await openDirectoryDialog('Import Bruno / OpenCollection folder');
    if (!root) return;
    await this.importCollectionFolder(root, undefined, batch);
    finishPostmanBatch(this, batch);
  },
  async importBrunoFolderFiles(this: ImportExportHost, root: string, result: CollectionTextFilesResult) {
    try {
      if (result.error) throw new Error(result.error);
      const count = await this.importOpenCollectionFiles(result.files, result.name || root.split(/[\\/]/).pop() || 'Bruno Collection');
      this.collectionImportToast = count ? `Imported ${count} Bruno request${count === 1 ? '' : 's'}` : 'Imported empty Bruno collection';
    } catch (err) {
      this.collectionImportToast = `Import failed: ${err instanceof Error ? err.message : String(err)}`;
    } finally {
      setTimeout(() => (this.collectionImportToast = ''), 3600);
    }
  },
  async importOpenCollectionFiles(this: ImportExportHost, files: Array<{ path: string; content: string }>, fallbackName: string) {
    if (!this.guardWorkspaceWritable('Importing')) return 0;
    const wsId = this.activeWorkspaceId || this.workspaces[0]?.id; if (!wsId) throw new Error('No workspace available');
    const collectionId = makeCollection(wsId, fallbackName || 'Bruno Collection').id;
    const { openCollectionBundleFromFiles } = await import('../../opencollection');
    return this.importCollectionBundle({ ...openCollectionBundleFromFiles(files, collectionId, fallbackName, wsId), id: collectionId });
  },
  async importCollectionBundle(this: ImportExportHost, bundle: ImportedCollectionBundle, destination = importDestination(this), onSaved?: OnSaved) {
    requireImportDestination(this, destination);
    await this.persistActiveRequestNow();
    requireImportDestination(this, destination);
    const wsId = destination.workspaceId;
    const collection = makeCollection(wsId, bundle.name);
    const collectionId = bundle.id || collection.id;
    const importedCollection = normalizeCollection({
      ...collection,
      id: collectionId,
      name: bundle.name,
      description: bundle.description,
      filesystemName: filesystemNameFromName(bundle.name, collectionId),
      folderPaths: bundle.folderPaths,
      defaults: normalizeCollectionDefaults(bundle.defaults),
      folderDefaults: bundle.folderDefaults,
    }, wsId);
    const importCollections = [...this.collections, importedCollection];
    const importedReqs = bundle.requests.map(req => normalizeSavedRequest({ ...req, collectionId: importedCollection.id, collection: importedCollection.name }, importCollections, wsId));
    const importedEnvs = (bundle.environments ?? []).map(env => normalizeEnvironment(env, wsId));
    collapseImportedCollection(this, importedCollection, importedReqs);
    const nextCols = [...this.collections, importedCollection];
    const nextReqs = [...this.requests, ...importedReqs];
    const nextEnvs = [...this.environments, ...importedEnvs];
    const first = importedReqs[0];
    const nextOpenIds = first ? [...new Set([...this.openRequestIds, first.id])] : this.openRequestIds;
    this.activeWorkspaceId = wsId; this.collections = nextCols; this.requests = nextReqs; this.environments = nextEnvs; this.openRequestIds = nextOpenIds;
    if (first) {
      this.applySavedRequest(first);
      this.topView = 'request';
    }
    await confirmImportedRequests(this, destination, importedReqs, this.persistRequestStore(nextReqs, first?.id, nextOpenIds, this.workspaces, nextCols, wsId, this.requestHistory, nextEnvs, this.activeEnvironmentId));
    await onSaved?.(importedCollection, importedReqs);
    return importedReqs.length;
  },
  async importAsyncApiPayload(this: ImportExportHost, text: string, fileName: string, filePath: string, destination: ImportDestination) {
    const { asyncApiCollectionName, asyncApiImport, parseAsyncApiDocument } = await import('../../asyncapi');
    const spec = parseAsyncApiDocument(text);
    const schemaPath = filePath ? (await inspectRequestFile(filePath))?.path || filePath : '';
    let variables: KVRow[] = [];
    const { requestCount } = await this.importRequestsPayload(asyncApiCollectionName(spec, fileName), (collectionId, name) => {
      const built = asyncApiImport(spec, collectionId, name, schemaPath);
      variables = built.variables;
      return built.requests;
    }, () => ({ variables }), destination);
    return requestCount;
  },
  async importWsdlPayload(this: ImportExportHost, text: string, fileName: string, destination = importDestination(this), origin?: WsdlOrigin) {
    const { loadWsdlImports, parseWsdlDocument, wsdlCollectionName, wsdlRequests } = await import('../../wsdl');
    const sources = origin ? await loadWsdlImports(text, origin.base, origin.load) : undefined;
    requireImportDestination(this, destination);
    const wsdl = parseWsdlDocument(text, sources);
    const { requestCount } = await this.importRequestsPayload(wsdlCollectionName(wsdl, fileName), (collectionId, name) => wsdlRequests(wsdl, collectionId, name), undefined, destination);
    if (wsdl.unresolvedImports) {
      this.collectionImportSummary = `Imported ${requestCount} request${requestCount === 1 ? '' : 's'} · ${wsdl.unresolvedImports} imported file${wsdl.unresolvedImports === 1 ? '' : 's'} not found, so some values are ?`;
    }
    return requestCount;
  },
  async importWsdlFromUrl(this: ImportExportHost, wsdlUrl: string, options: UrlImportOptions = {}) {
    const destination = importDestination(this);
    requireImportDestination(this, destination);
    const url = normalizeSpecUrl(wsdlUrl);
    if (!url) throw new Error('Enter a URL to import from.');
    const { wsdlNameFromUrl } = await import('../../wsdl');
    const { body, url: finalUrl } = await fetchImportDocument(url, options, WSDL_ACCEPT);
    requireImportDestination(this, destination);
    return this.importWsdlPayload(body, wsdlNameFromUrl(url), destination, {
      base: finalUrl,
      load: async location => {
        const fetched = await fetchImportDocument(location, options, WSDL_ACCEPT);
        return { text: fetched.body, url: fetched.url };
      },
    });
  },
  async openWsdlUrlImport(this: ImportExportHost) {
    if (!this.guardWorkspaceWritable('Importing')) return;
    const entered = await this.openPromptWithToggleDialog(
      { title: 'Import WSDL from URL', direction: 'import', format: 'wsdl' },
      'Paste a link to a WSDL 1.1 document. Kurlo fetches it and builds a SOAP request for every operation.',
      'https://example.com/Service.svc?wsdl',
      'Import',
      { label: 'Skip TLS certificate check', hint: 'For self-signed or internal certificates. Only use it for a server you trust.' },
    );
    if (!entered?.value.trim()) return;
    this.collectionImportToast = 'Fetching WSDL…';
    try {
      this.collectionImportSummary = '';
      const count = await this.importWsdlFromUrl(entered.value, { skipTlsVerification: entered.checked });
      this.collectionImportToast = this.collectionImportSummary || `Imported ${count} request${count === 1 ? '' : 's'}`;
    } catch (err) {
      this.collectionImportToast = '';
      await this.openAlertDialog({ title: 'Import from URL failed', direction: 'import', format: 'wsdl' }, err instanceof Error ? err.message : String(err));
      return;
    } finally {
      this.collectionImportSummary = '';
    }
    setTimeout(() => (this.collectionImportToast = ''), 3200);
  },
  async importHarPayload(this: ImportExportHost, payload: unknown, fileName: string) {
    const { harCollectionName, harRequestsFromLog } = await import('../../har');
    const collectionName = harCollectionName(payload, fileName);
    const { requestCount } = await this.importRequestsPayload(collectionName, (collectionId, name) => harRequestsFromLog(payload, collectionId, name));
    return requestCount;
  },
  async importRequestsPayload(this: ImportExportHost, collectionName: string, buildRequests: (collectionId: string, collectionName: string) => SavedRequest[], collectionDefaults?: ImportedCollectionDefaults | (() => ImportedCollectionDefaults | undefined), destination = importDestination(this), existingCollectionId = '') {
    requireImportDestination(this, destination);
    await this.persistActiveRequestNow();
    requireImportDestination(this, destination);
    const wsId = destination.workspaceId;
    const existing = existingCollectionId ? this.collections.find(c => c.id === existingCollectionId && c.workspaceId === wsId) : undefined;
    if (existingCollectionId && !existing) throw new Error('The destination collection is no longer available.');
    const collection = existing ?? makeCollection(wsId, collectionName);
    const builtRequests = buildRequests(collection.id, collection.name);
    const defaults = typeof collectionDefaults === 'function' ? collectionDefaults() : collectionDefaults;
    if (defaults?.variables?.length) {
      collection.defaults = { ...collection.defaults, variables: defaults.variables };
    }
    if (defaults?.auth) {
      collection.defaults = { ...collection.defaults, auth: defaults.auth };
    }
    const importCollections = existing ? this.collections : [...this.collections, collection];
    const importedReqs = builtRequests
      .map(req => normalizeSavedRequest(req, importCollections, wsId));
    if (!importedReqs.length) throw new Error('No requests found in import file');
    if (!existing) collapseImportedCollection(this, collection, importedReqs);
    const nextCols = importCollections; const nextReqs = [...this.requests, ...importedReqs];
    const first = importedReqs[0]; const nextOpenIds = [...new Set([...this.openRequestIds, first.id])];
    this.activeWorkspaceId = wsId; this.collections = nextCols; this.requests = nextReqs; this.openRequestIds = nextOpenIds;
    this.applySavedRequest(first); this.topView = 'request';
    await confirmImportedRequests(this, destination, importedReqs, this.persistRequestStore(nextReqs, first.id, nextOpenIds, this.workspaces, nextCols, wsId));
    return { collectionId: collection.id, requestCount: importedReqs.length };
  },
  async importInsomniaPayload(this: ImportExportHost, payload: unknown, fileName: string, destination = importDestination(this)) {
    const { insomniaV5Bundle, insomniaV5Environments, insomniaV5Kind, insomniaV5Name } = await import('../../insomniaV5');
    const kind = insomniaV5Kind(payload);
    if (kind === 'environment') {
      const environments = insomniaV5Environments(payload, destination.workspaceId, insomniaV5Name(payload, fileName));
      if (!environments.length) throw new Error('No variables found in this Insomnia environment');
      await importEnvironments(this, environments, destination);
      this.collectionImportSummary = `Imported ${environments.length} environment${environments.length === 1 ? '' : 's'}`;
      return 0;
    }
    if (kind === 'mock' || kind === 'mcpclient') throw new Error(`Kurlo can't import an Insomnia ${kind === 'mock' ? 'mock server' : 'MCP client'}. Export a collection instead`);
    if (kind) {
      const bundle = insomniaV5Bundle(payload, destination.workspaceId, fileName);
      if (!bundle.requests.length && !bundle.environments?.length) throw new Error('No requests found in import file');
      const count = await this.importCollectionBundle(bundle, destination);
      const environments = bundle.environments?.length ?? 0;
      if (environments) this.collectionImportSummary = `Imported ${count} request${count === 1 ? '' : 's'} and ${environments} environment${environments === 1 ? '' : 's'}`;
      return count;
    }
    const { insomniaCollectionName, insomniaRequestsFromResources } = await import('../../insomnia');
    const collectionName = insomniaCollectionName(payload, fileName);
    const { requestCount } = await this.importRequestsPayload(collectionName, (collectionId, name) => insomniaRequestsFromResources(payload, collectionId, name));
    return requestCount;
  },
  async importOpenApiPayload(this: ImportExportHost, payload: unknown, fileName: string, sourceUrl = '', destination = importDestination(this)) {
    const { openApiCollectionName, openApiImportFromSpec } = await import('../../openapi');
    const collectionName = openApiCollectionName(payload, fileName);
    let defaults: ImportedCollectionDefaults | undefined;
    return this.importRequestsPayload(
      collectionName,
      (collectionId, name) => {
        const imported = openApiImportFromSpec(payload, collectionId, name, sourceUrl);
        defaults = imported.defaults;
        return imported.requests;
      },
      () => defaults,
      destination,
    );
  },
  async importHttpFilePayload(this: ImportExportHost, text: string, fileName: string) {
    const { httpFileCollectionName, parseHttpFile } = await import('../../httpFile');
    const collectionName = httpFileCollectionName(fileName);
    const parsed = parseHttpFile(text, '', collectionName);
    const variables = parsed.variables.map(variable => ({ ...mkRow(), key: variable.key, value: variable.value, enabled: true }));
    const { requestCount } = await this.importRequestsPayload(
      collectionName,
      (collectionId, name) => parsed.requests.map(request => ({ ...request, collectionId, collection: name })),
      { variables },
    );
    return requestCount;
  },
  async buildCollectionDocs(this: ImportExportHost, collectionId: string, ids?: string[], linkBaseUrl?: string) {
    this.closeFloatingMenus();
    const epoch = this.requestStorePersistEpoch;
    const workspaceId = this.activeWorkspaceId;
    try {
      const selected = ids && new Set(ids);
      if (ids) await this.ensureRequestExamples(ids);
      else await this.ensureCollectionExamples(collectionId);
      if (epoch !== this.requestStorePersistEpoch || workspaceId !== this.activeWorkspaceId) return;
      const collection = this.collections.find(item => item.id === collectionId && item.workspaceId === workspaceId);
      if (!collection) return;
      const requests = this.requestsForStore(this.requests).filter(request => request.collectionId === collectionId && !request.isDraft && (!selected || selected.has(request.id)));
      if (selected && (!selected.size || requests.length !== selected.size)) throw new Error('The selected requests changed. Open the export again.');
      if (requests.some(requestExamplesPending)) throw new Error('Saved examples could not be loaded. Try building again.');
      const workspaceEnvs = this.environmentsForStore(this.environments).filter(env => env.workspaceId === workspaceId);
      const pins = collection.environmentIds ?? [];
      const included = new Set(pins.flatMap(id => environmentChain(workspaceEnvs, id).map(env => env.id)));
      const variables = (rows: KVRow[]) => rows.filter(row => row.key.trim()).map(({ key, value, description, enabled, secret }) => ({
        key, value: secret ? '' : value, description, enabled, secret,
      }));
      const environments = workspaceEnvs.filter(env => !pins.length || included.has(env.id))
        .map(({ id, name, workspaceId, parentId, protected: protectedEnv, values }) => ({
          id, name, workspaceId, parentId, protected: protectedEnv, values: variables(values),
        }));
      const inlined = this.collectionWithInlineProfiles(collection, requests);
      await exportCollectionDocs(JSON.stringify({ collection: selected ? { ...inlined.collection, folderPaths: [] } : inlined.collection, requests: inlined.requests, environments, globals: variables(this.globalsForStore()), linkBaseUrl }));
    } catch (error) {
      await this.openAlertDialog('Could not export collection documentation', String(error));
    }
  },
  async exportCollection(this: ImportExportHost, collectionId: string) {
    this.closeFloatingMenus();
    const format = await this.openSelectDialog(exportHeading('Export collection'), 'Choose the export format:', [
      { value: 'opencollection', label: 'OpenCollection YAML folder', format: 'opencollection', description: 'Export a Bruno v3-compatible folder with opencollection.yml and request .yml files.' },
      { value: 'postman', label: 'Postman collection v2.1', format: 'postman', description: 'Export a single Postman collection JSON file.' },
      { value: 'postman-v3', label: 'Postman collection v3 (YAML folder)', format: 'postman', description: 'Export a folder for Postman Local Files with native gRPC, GraphQL, and HTTP requests.' },
      { value: 'insomnia', label: 'Insomnia Export v4', format: 'insomnia', description: 'Export an Insomnia workspace JSON file with Kurlo request metadata.' },
      { value: 'openapi3', label: 'OpenAPI 3.0 JSON', format: 'openapi', description: 'Export HTTP requests as an OpenAPI document.' },
      { value: 'swagger2', label: 'Swagger 2.0 JSON', format: 'swagger', description: 'Export HTTP requests as a Swagger 2.0 document.' },
    ], 'Export');
    if (!format) return;
    if (format === 'opencollection') return this.exportCollectionToOpenCollection(collectionId);
    if (format === 'postman') return this.exportCollectionToPostman(collectionId);
    if (format === 'postman-v3') return this.exportCollectionToPostmanV3(collectionId);
    if (format === 'insomnia') return this.exportCollectionToInsomnia(collectionId);
    return this.exportCollectionToOpenApi(collectionId, format as OpenApiExportFormat);
  },
  async exportCollectionToOpenCollection(this: ImportExportHost, collectionId: string) {
    await this.ensureCollectionExamples(collectionId);
    const source = this.collections.find(c => c.id === collectionId); if (!source) return;
    const { collection: col, requests: reqs } = this.collectionWithInlineProfiles(source, this.requests.filter(r => r.collectionId === collectionId && !r.isDraft));
    const folderPaths = col.folderPaths ?? [];
    if (!reqs.length && !folderPaths.length) {
      await this.openAlertDialog(exportHeading('OpenCollection export skipped', 'opencollection'), 'This collection has no requests or folders to export.');
      return;
    }
    const includeSecrets = await this.chooseCollectionSecretExportMode(reqs, exportHeading('OpenCollection export', 'opencollection'));
    if (includeSecrets === null) return;
    const folderName = await this.openPromptDialog(exportHeading('OpenCollection folder', 'opencollection'), fileSegmentForExport(col.name), 'Kurlo will create this folder inside the parent directory you choose next.');
    if (!folderName) return;
    const parentDir = await openDirectoryDialog(`Choose parent folder for ${folderName}`, await this.defaultWorkspaceParentForDialogs());
    if (!parentDir) return;
    const targetRoot = `${parentDir.replace(/[\\/]$/, '')}/${safeFileName(folderName)}`;
    const envs = this.environments.filter(env => env.workspaceId === col.workspaceId);
    const { buildOpenCollectionFiles } = await import('../../opencollection');
    const files = buildOpenCollectionFiles(col.name, col.description ?? '', col.defaults, reqs, envs, (s, t) => this.stripBodyComments(s, t as BodyType), includeSecrets, folderPaths, col.folderDefaults ?? []);
    const error = await writeCollectionTextFiles(targetRoot, files);
    if (error) {
      this.collectionImportToast = 'OpenCollection export failed';
      setTimeout(() => (this.collectionImportToast = ''), 4200);
      await this.openAlertDialog(exportHeading('OpenCollection export failed', 'opencollection'), `${error}\n\nNo collection folder was written completely.`);
      return;
    }
    this.collectionImportToast = `Exported ${col.name} as OpenCollection`;
    setTimeout(() => (this.collectionImportToast = ''), 3000);
  },
  async exportCollectionToPostman(this: ImportExportHost, collectionId: string) {
    await this.ensureCollectionExamples(collectionId);
    const source = this.collections.find(c => c.id === collectionId); if (!source) return;
    const { collection: col, requests: reqs } = this.collectionWithInlineProfiles(source, this.requests.filter(r => r.collectionId === collectionId && !r.isDraft));
    if (!reqs.length) {
      await this.openAlertDialog(exportHeading('Postman export skipped', 'postman'), 'This collection has no requests to export.');
      return;
    }
    const includeSecrets = await this.chooseCollectionSecretExportMode(reqs, exportHeading('Postman collection export', 'postman'));
    if (includeSecrets === null) return;
    const { buildPostmanCollection } = await import('../../postman');
    const payload = buildPostmanCollection(col.name, col.description ?? '', reqs, (s, t) => this.stripBodyComments(s, t as BodyType), includeSecrets, col.defaults, col.folderDefaults ?? []);
    this.closeFloatingMenus();
    const name = `${safeFileName(col.name)}.postman_collection.json`;
    const content = JSON.stringify(payload, null, 2);
    const successToast = `Exported ${col.name}`;
    try {
      if (!(await this.saveTextFile(name, content))) return;
      this.collectionImportToast = successToast;
    } catch { downloadTextFile(name, content); this.collectionImportToast = successToast; }
    finally { setTimeout(() => (this.collectionImportToast = ''), 2600); }
  },
  async exportCollectionToPostmanV3(this: ImportExportHost, collectionId: string) {
    const { buildPostmanV3Files, isPostmanV3Exportable, postmanV3FolderName } = await import('../../postmanV3Export');
    const source = this.collections.find(c => c.id === collectionId);
    if (!source) return;
    const { collection: col, requests: reqs } = this.collectionWithInlineProfiles(source, this.requests.filter(req => req.collectionId === collectionId && !req.isDraft));
    const supported = reqs.filter(isPostmanV3Exportable);
    if (!supported.length) {
      await this.openAlertDialog(exportHeading('Postman v3 export skipped', 'postman'), 'This collection has no saved HTTP, SSE, GraphQL, or gRPC requests.');
      return;
    }
    const skipped = reqs.length - supported.length;
    if (skipped) {
      const choice = await this.openSelectDialog(exportHeading('Postman v3 export', 'postman'), `${skipped} request(s) use protocols this export does not support.`, [
        { value: 'supported', label: 'Export supported requests' },
      ], 'Continue', 'Cancel');
      if (!choice) return;
    }
    const scopes = [col.defaults, ...(col.folderDefaults ?? [])];
    const secretCandidates = [
      ...supported.map(req => ({
        ...req,
        headers: [...req.headers, ...(req.grpcMetadata ?? []), ...(req.pathParams ?? []), ...(req.vars ?? [])],
        examples: [],
      })),
      ...scopes.map(scope => ({
        ...supported[0], url: '', auth: scope.auth, params: [], formRows: [], examples: [], bodyContent: '',
        headers: [...scope.headers, ...('variables' in scope ? scope.variables : [])],
      })),
    ];
    const includeSecrets = await this.chooseCollectionSecretExportMode(secretCandidates, exportHeading('Postman v3 export', 'postman'));
    if (includeSecrets === null) return;
    const name = await this.openPromptDialog(exportHeading('Postman v3 folder', 'postman'), `${postmanV3FolderName(col.name)}-postman-v3`, 'Kurlo will create a new folder inside the parent directory you choose next.');
    if (!name?.trim()) return;
    const folderName = postmanV3FolderName(name);
    const parent = await openDirectoryDialog(`Choose parent folder for ${folderName}`, await this.defaultWorkspaceParentForDialogs());
    if (!parent) return;
    try {
      const files = buildPostmanV3Files(col, supported, (body, type) => this.stripBodyComments(body, type as BodyType), includeSecrets);
      const error = await writeNewCollectionTextFiles(parent, folderName, files);
      if (error) throw new Error(error);
      await this.openAlertDialog(exportHeading('Postman v3 folder exported', 'postman'), `In Postman, go to Workspaces → Local Files → Open Folder and select “${folderName}”.`);
    } catch (error) {
      await this.openAlertDialog(exportHeading('Postman v3 export failed', 'postman'), error instanceof Error ? error.message : String(error));
    }
  },
  async exportCollectionToInsomnia(this: ImportExportHost, collectionId: string) {
    await this.ensureCollectionExamples(collectionId);
    const source = this.collections.find(c => c.id === collectionId); if (!source) return;
    const { collection: col, requests: reqs } = this.collectionWithInlineProfiles(source, this.requests.filter(r => r.collectionId === collectionId && !r.isDraft));
    if (!reqs.length) {
      await this.openAlertDialog(exportHeading('Insomnia export skipped', 'insomnia'), 'This collection has no requests to export.');
      return;
    }
    const includeSecrets = await this.chooseCollectionSecretExportMode(reqs, exportHeading('Insomnia export', 'insomnia'));
    if (includeSecrets === null) return;
    const { buildInsomniaExport } = await import('../../insomnia');
    const payload = buildInsomniaExport(col.name, col.description ?? '', reqs, (s, t) => this.stripBodyComments(s, t as BodyType), includeSecrets);
    this.closeFloatingMenus();
    const name = `${safeFileName(col.name)}.insomnia.json`;
    const content = stringifyLosslessJson(payload, 2);
    try {
      if (!(await this.saveTextFile(name, content))) return;
      this.collectionImportToast = `Exported ${col.name}`;
    } catch { downloadTextFile(name, content); this.collectionImportToast = `Exported ${col.name}`; }
    finally { setTimeout(() => (this.collectionImportToast = ''), 2600); }
  },
  async exportCollectionToOpenApi(this: ImportExportHost, collectionId: string, format: OpenApiExportFormat) {
    await this.ensureCollectionExamples(collectionId);
    const source = this.collections.find(c => c.id === collectionId); if (!source) return;
    const { collection: col, requests: reqs } = this.collectionWithInlineProfiles(source, this.requests.filter(r => r.collectionId === collectionId && !r.isDraft));
    this.closeFloatingMenus();
    const label = format === 'swagger2' ? 'Swagger 2.0' : 'OpenAPI 3.0';
    const target = format === 'swagger2' ? 'swagger' : 'openapi';
    const exportableReqs = reqs.filter(req => !this.savedRequestIsRealtime(req) && !this.savedRequestIsGraphQL(req) && !['grpc', 'mcp', 'ai', 'kafka', 'mqtt', 'nats', 'amqp'].includes(req.requestType ?? 'http'));
    const skippedUnsupported = reqs.length - exportableReqs.length;
    if (!exportableReqs.length) {
      await this.openAlertDialog(exportHeading(`${label} export skipped`, target), `${label} export only supports HTTP and SSE requests. GraphQL, gRPC, MCP, AI and realtime requests are not written to the spec.`);
      return;
    }
    const includeSecrets = await this.chooseCollectionSecretExportMode(exportableReqs, exportHeading(`${label} export`, target));
    if (includeSecrets === null) return;
    const name = `${safeFileName(col.name)}.${format === 'swagger2' ? 'swagger' : 'openapi'}.json`;
    let content: string;
    try {
      const { buildOpenApiExport } = await import('../../openapi');
      const payload = buildOpenApiExport(format, col.name, col.description ?? '', exportableReqs, (s, t) => this.stripBodyComments(s, t as BodyType), includeSecrets);
      content = stringifyLosslessJson(payload, 2);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      this.collectionImportToast = `${label} export failed`;
      setTimeout(() => (this.collectionImportToast = ''), 4200);
      await this.openAlertDialog(exportHeading(`${label} export failed`, target), `${detail}\n\nNo file was written.`);
      return;
    }
    try {
      if (!(await this.saveTextFile(name, content))) return;
      this.collectionImportToast = skippedUnsupported
        ? `Exported ${col.name} as ${label}. Skipped ${skippedUnsupported} unsupported request${skippedUnsupported === 1 ? '' : 's'}`
        : `Exported ${col.name} as ${label}`;
    } catch {
      downloadTextFile(name, content);
      this.collectionImportToast = skippedUnsupported
        ? `Exported ${col.name} as ${label}. Skipped ${skippedUnsupported} unsupported request${skippedUnsupported === 1 ? '' : 's'}`
        : `Exported ${col.name} as ${label}`;
    }
    finally { setTimeout(() => (this.collectionImportToast = ''), 2600); }
  },
  async chooseCollectionSecretExportMode(this: ImportExportHost, reqs: SavedRequest[], title: DialogHeading): Promise<boolean | null> {
    if (!requestsHaveExportSecrets(reqs)) return false;
    const selected = await this.openSelectDialog(title, 'This collection contains values that look like secrets. Choose how to export it:', [
      { value: 'safe', label: 'Export without secret values' },
      { value: 'include', label: 'Include secret values' },
    ], 'Export', 'Cancel');
    if (!selected) return null;
    return selected === 'include';
  },
  async exportEnvironmentToPostman(this: ImportExportHost, environmentId: string) {
    const own = this.environments.find(e => e.id === environmentId); if (!own) return;
    const env = flattenedEnvironment(this.environments, own);
    const hasSecretValues = env.values.some(row => row.secret && row.value);
    let includeSecrets = false;
    if (hasSecretValues) {
      const selected = await this.openSelectDialog(exportHeading('Export environment', 'postman'), 'This environment contains secret values. Choose how to export it:', [
        { value: 'safe', label: 'Export without secret values' },
        { value: 'include', label: 'Include secret values' },
      ], 'Export', 'Cancel');
      if (!selected) return;
      includeSecrets = selected === 'include';
    }
    const { buildPostmanEnvironment } = await import('../../postman');
    const payload = buildPostmanEnvironment(env, includeSecrets);
    this.closeFloatingMenus();
    const name = `${safeFileName(env.name)}.postman_environment.json`;
    const content = JSON.stringify(payload, null, 2);
    try {
      if (!(await this.saveTextFile(name, content))) return;
      this.collectionImportToast = `Exported ${env.name}`;
    } catch { downloadTextFile(name, content); this.collectionImportToast = `Exported ${env.name}`; }
    finally { setTimeout(() => (this.collectionImportToast = ''), 2600); }
  },
};
