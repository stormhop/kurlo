import type {
  CodexStatus, CodexConnection, ClaudeStatus, ClaudeConnection, AppInfo, CertificateFileInfo, NetworkSettings, AuthConfig, CollectionTextFile, CollectionTextFilesResult, CookieJarEntry, CookieJarResult,
  CookieSyncConfig, CookieSyncStatus,
  DefaultWorkspaceLocationResult, DownloadResult, GitAuthConfigResult, GitBranchListResult,
  GitConflictFileResult, GitDiffResult, GitFileStatusResult, GitLogResult, GitOperationResult, GitTokenInfoResult,
  GitWorkspaceStatus, GrpcRequest, GrpcResponse, GrpcServiceDefinition, GrpcStreamSendResult, HttpRequest, HttpResponse,
  JWTBearerPreview, OAuth2TokenResponse, SaveRequestStoreResult, SocketIOEmitMessage, SocketIOEmitResult, UpdateCheckResult,
  UpdateInfo, WebSocketSendMessage, WebSocketSendResult, WorkspaceDiagnostic, WorkspaceOpenResult,
  RequestFileYAMLResult, WorkspaceYAMLFileResult, HistoryResponseResult, MockServerConfig, MockServerStatus, MockRequestLog, MockRequestRef, MockRoute,
  McpResponse, AiRequest, AiResponse, AgentMcpServer, AgentMcpServersState, AgentMcpTestResult, AgentWorkspaceNotes, AgentNotesSaveResult, AgentActivityEntry, AgentActivityFilter, AgentActivityList, GitPullRequestResult, AgentApproval, AgentChat, AgentChatSummary, AgentResult, AgentSendInput, AgentTurnResult, AiConnectionsState, AiConnectionInput, AiConnectionTestResult, AiLocalDiscovery, AiConnectState, LoadDataPreview, RequestFileInfo, LoadTest, LoadTestRequest, K6ExportResult, K6Info, LoadRunResult, LoadRunState, RunnerSecretCheck, RunnerSecretCheckResult, AmqpBroker, NatsDiscovery, NatsContext, NatsContextSettings,
} from './wire';
import {
  EMPTY_GIT_BRANCH_LIST, EMPTY_GIT_CONFLICT_FILE, EMPTY_GIT_LOG,
  EMPTY_GIT_OPERATION_RESULT, EMPTY_GIT_STATUS, EMPTY_WORKSPACE_OPEN_RESULT, EMPTY_MOCK_SERVER_STATUS,
  EMPTY_COOKIE_SYNC_STATUS,
} from './wire';

export * from './wire';

export async function getAppInfo(): Promise<AppInfo> {
  const app = window.go?.api?.App;
  if (!app?.AppInfo) {
    return { name: 'Kurlo', version: 'dev', runtime: 'browser', goVersion: 'unavailable', packaged: false, updatesDisabled: false, updatesDisabledSource: '', updateMirror: '', updateMirrorSource: '', updateMirrorError: '' };
  }
  return app.AppInfo();
}

export async function applyNetworkSettings(settings: NetworkSettings): Promise<CertificateFileInfo[]> {
  const app = window.go?.api?.App;
  if (!app?.ApplyNetworkSettings) return [];
  return (await app.ApplyNetworkSettings(settings)) ?? [];
}

export async function chooseCertificateFile(): Promise<string> {
  return (await window.go?.api?.App?.ChooseCertificateFile?.()) ?? '';
}

export async function getAppIcon(): Promise<string> {
  const app = window.go?.api?.App;
  return app?.AppIcon ? app.AppIcon() : localStorage.getItem('kurlo.appIcon') ?? 'classic';
}

export async function setAppIcon(id: string): Promise<string> {
  const app = window.go?.api?.App;
  if (app?.SetAppIcon) return app.SetAppIcon(id);
  localStorage.setItem('kurlo.appIcon', id);
  return '';
}

export async function diagnosticsReport(): Promise<string> {
  const app = window.go?.api?.App;
  if (!app?.DiagnosticsReport) return 'Kurlo (browser preview)\nDiagnostics are only available in the desktop app.\n';
  return app.DiagnosticsReport();
}

export async function logFilePath(): Promise<string> {
  const app = window.go?.api?.App;
  if (!app?.LogFilePath) return '';
  return app.LogFilePath();
}

export type BrowserExtensionResult = { path: string; version: string; browser: string; error?: string };

export async function installBrowserExtension(browser: 'chromium' | 'firefox'): Promise<BrowserExtensionResult> {
  const app = window.go?.api?.App;
  if (!app?.InstallBrowserExtension) return { path: '', version: '', browser, error: 'The extension can be set up from the desktop app.' };
  return app.InstallBrowserExtension(browser);
}

export async function openLogFolder(): Promise<string> {
  const app = window.go?.api?.App;
  if (!app?.OpenLogFolder) return 'The log folder is only available in the desktop app.';
  return app.OpenLogFolder();
}

export async function inspectNats(req: HttpRequest): Promise<NatsDiscovery> {
  const app = window.go?.api?.App;
  if (!app?.InspectNats) throw new Error('NATS connections require the desktop app');
  return app.InspectNats(req);
}

export async function inspectAmqp(req: HttpRequest): Promise<AmqpBroker> {
  const app = window.go?.api?.App;
  if (!app?.InspectAmqp) throw new Error('RabbitMQ connections require the desktop app');
  return app.InspectAmqp(req);
}

export async function listNatsContexts(): Promise<NatsContext[]> {
  return (await window.go?.api?.App?.ListNatsContexts?.()) ?? [];
}

export async function readNatsContext(name: string): Promise<NatsContextSettings> {
  const app = window.go?.api?.App;
  if (!app?.ReadNatsContext) throw new Error('nats CLI contexts require the desktop app');
  return app.ReadNatsContext(name);
}

export async function sendHttpRequest(req: HttpRequest): Promise<HttpResponse> {
  const app = window.go?.api?.App;
  if (!app?.SendRequest) {
    throw new Error('Wails bridge not available');
  }
  return app.SendRequest(req);
}

export async function sendHttpRequestToFile(req: HttpRequest, defaultName: string): Promise<DownloadResult> {
  const app = window.go?.api?.App;
  if (!app?.SendRequestToFile) {
    throw new Error('Wails bridge not available');
  }
  return app.SendRequestToFile(req, defaultName);
}

export async function sendGrpcRequest(req: GrpcRequest): Promise<GrpcResponse> {
  const app = window.go?.api?.App;
  if (!app?.SendGrpcRequest) {
    throw new Error('Wails bridge not available');
  }
  return app.SendGrpcRequest(req);
}

export async function preflightCollectionRunner(workspaceId: string, requests: RunnerSecretCheck[]): Promise<RunnerSecretCheckResult[]> {
  const app = window.go?.api?.App;
  if (!app?.PreflightCollectionRunner) throw new Error('Wails bridge not available');
  return app.PreflightCollectionRunner(workspaceId, requests);
}

export async function sendAiRequest(req: AiRequest): Promise<AiResponse> {
  const app = window.go?.api?.App;
  if (!app?.SendAiRequest) {
    throw new Error('Wails bridge not available');
  }
  return app.SendAiRequest(req);
}

export async function sendMcpRequest(req: HttpRequest): Promise<McpResponse> {
  const app = window.go?.api?.App;
  if (!app?.SendMcpRequest) {
    throw new Error('Wails bridge not available');
  }
  return app.SendMcpRequest(req);
}

export async function restartMcpServer(req: HttpRequest): Promise<string> {
  const app = window.go?.api?.App;
  if (!app?.RestartMcpServer) {
    throw new Error('Wails bridge not available');
  }
  return app.RestartMcpServer(req);
}

export async function grpcStreamSend(requestId: string, message: string): Promise<GrpcStreamSendResult> {
  return (await window.go?.api?.App?.GrpcStreamSend?.(requestId, message)) ?? { ok: false, sent: 0, error: 'Wails bridge not available' };
}

export async function grpcStreamEnd(requestId: string): Promise<GrpcStreamSendResult> {
  return (await window.go?.api?.App?.GrpcStreamEnd?.(requestId)) ?? { ok: false, sent: 0, error: 'Wails bridge not available' };
}

export async function grpcDiscover(req: GrpcRequest): Promise<GrpcServiceDefinition> {
  const app = window.go?.api?.App;
  if (!app?.GrpcDiscover) {
    throw new Error('Wails bridge not available');
  }
  return app.GrpcDiscover(req);
}

export async function cancelHttpRequest(requestId: string): Promise<void> {
  await window.go?.api?.App?.CancelRequest?.(requestId);
}

export async function listCookies(workspaceId: string): Promise<CookieJarEntry[]> {
  const app = window.go?.api?.App;
  if (!app?.ListCookies) return [];
  return app.ListCookies(workspaceId);
}

export async function upsertCookie(workspaceId: string, cookie: CookieJarEntry): Promise<CookieJarResult> {
  const app = window.go?.api?.App;
  if (!app?.UpsertCookie) return { cookies: [], error: 'Wails bridge not available' };
  return app.UpsertCookie(workspaceId, cookie);
}

export async function deleteCookie(workspaceId: string, cookie: CookieJarEntry): Promise<CookieJarResult> {
  const app = window.go?.api?.App;
  if (!app?.DeleteCookie) return { cookies: [], error: 'Wails bridge not available' };
  return app.DeleteCookie(workspaceId, cookie);
}

const COOKIE_SYNC_UNAVAILABLE: CookieSyncStatus = {
  ...EMPTY_COOKIE_SYNC_STATUS,
  error: 'Cookie sync is only available in the desktop app.',
};

export async function cookieSyncStatus(): Promise<CookieSyncStatus> {
  const app = window.go?.api?.App;
  if (!app?.CookieSyncStatus) return COOKIE_SYNC_UNAVAILABLE;
  return app.CookieSyncStatus();
}

export async function startCookieSync(config: CookieSyncConfig, workspaceId: string): Promise<CookieSyncStatus> {
  const app = window.go?.api?.App;
  if (!app?.StartCookieSync) return COOKIE_SYNC_UNAVAILABLE;
  return app.StartCookieSync(config, workspaceId);
}

export async function stopCookieSync(): Promise<CookieSyncStatus> {
  const app = window.go?.api?.App;
  if (!app?.StopCookieSync) return EMPTY_COOKIE_SYNC_STATUS;
  return app.StopCookieSync();
}

export async function setCookieSyncDomains(domains: string[]): Promise<CookieSyncStatus> {
  const app = window.go?.api?.App;
  if (!app?.SetCookieSyncDomains) return COOKIE_SYNC_UNAVAILABLE;
  return app.SetCookieSyncDomains(domains);
}

export async function setCookieSyncWorkspace(workspaceId: string): Promise<CookieSyncStatus> {
  const app = window.go?.api?.App;
  if (!app?.SetCookieSyncWorkspace) return EMPTY_COOKIE_SYNC_STATUS;
  return app.SetCookieSyncWorkspace(workspaceId);
}

export async function revokeCookieSyncPairing(): Promise<CookieSyncStatus> {
  const app = window.go?.api?.App;
  if (!app?.RevokeCookieSyncPairing) return COOKIE_SYNC_UNAVAILABLE;
  return app.RevokeCookieSyncPairing();
}

export async function approveCookieSyncPairing(requestId: string): Promise<CookieSyncStatus> {
  const app = window.go?.api?.App;
  if (!app?.ApproveCookieSyncPairing) return COOKIE_SYNC_UNAVAILABLE;
  return app.ApproveCookieSyncPairing(requestId);
}

export async function denyCookieSyncPairing(requestId: string): Promise<CookieSyncStatus> {
  const app = window.go?.api?.App;
  if (!app?.DenyCookieSyncPairing) return COOKIE_SYNC_UNAVAILABLE;
  return app.DenyCookieSyncPairing(requestId);
}

export async function clearCookies(workspaceId: string): Promise<CookieJarEntry[]> {
  const app = window.go?.api?.App;
  if (!app?.ClearCookies) return [];
  return app.ClearCookies(workspaceId);
}

export async function getEnvironment(): Promise<Record<string, string>> {
  const app = window.go?.api?.App;
  if (!app?.GetEnvironment) return {};
  return app.GetEnvironment();
}

export async function setEnvironment(values: Record<string, string>): Promise<void> {
  const app = window.go?.api?.App;
  if (!app?.SetEnvironment) return;
  await app.SetEnvironment(values);
}

export async function getGlobalVariables(): Promise<Record<string, string>> {
  const app = window.go?.api?.App;
  if (!app?.GetVariables) return {};
  return app.GetVariables();
}

export async function setGlobalVariables(values: Record<string, string>): Promise<void> {
  const app = window.go?.api?.App;
  if (!app?.SetVariables) return;
  await app.SetVariables(values);
}

const REQUEST_STORE_FALLBACK_KEY = 'kurlo.request.store.v1';

export async function loadRequestStore(): Promise<string> {
  const app = window.go?.api?.App;
  if (!app?.LoadRequestStore) {
    return localStorage.getItem(REQUEST_STORE_FALLBACK_KEY) ?? '';
  }
  return app.LoadRequestStore();
}

export async function loadWorkspace(): Promise<{ root?: string; payload: string; diagnostics: WorkspaceDiagnostic[]; revision?: number }> {
  const app = window.go?.api?.App;
  if (app?.LoadWorkspace) {
    const result = await app.LoadWorkspace();
    const revision = typeof result?.revision === 'number' && result.revision > 0 ? result.revision : undefined;
    return { root: result?.root, payload: result?.payload ?? '', diagnostics: Array.isArray(result?.diagnostics) ? result.diagnostics : [], revision };
  }
  const diagnostics = await loadWorkspaceDiagnostics();
  return { payload: await loadRequestStore(), diagnostics };
}

export async function loadRequestExamples(requestIds: string[]): Promise<Record<string, unknown[]>> {
  const app = window.go?.api?.App;
  if (!app?.LoadRequestExamples || requestIds.length === 0) return {};
  const result = await app.LoadRequestExamples(requestIds);
  return result && typeof result === 'object' ? result as Record<string, unknown[]> : {};
}

export async function loadWorkspaceDiagnostics(): Promise<WorkspaceDiagnostic[]> {
  const app = window.go?.api?.App;
  if (!app?.LoadWorkspaceDiagnostics) return [];
  const diagnostics = await app.LoadWorkspaceDiagnostics();
  return Array.isArray(diagnostics) ? diagnostics : [];
}

export async function getRequestFileYAML(root: string, id: string, pathHint: string): Promise<RequestFileYAMLResult> {
  return await window.go?.api?.App?.GetRequestFileYAML?.(root, id, pathHint) ?? { ok: false, id, path: '', content: '', revision: '', error: 'Open this request in the desktop app to edit its YAML.' };
}

export async function formatRequestFileYAML(content: string): Promise<RequestFileYAMLResult> {
  return await window.go?.api?.App?.FormatRequestFileYAML?.(content) ?? { ok: false, id: '', path: '', content: '', revision: '', error: 'The desktop app is unavailable.' };
}

export async function saveRequestFileYAML(root: string, id: string, content: string, revision: string, pathHint: string): Promise<RequestFileYAMLResult> {
  return await window.go?.api?.App?.SaveRequestFileYAML?.(root, id, content, revision, pathHint) ?? { ok: false, id, path: '', content: '', revision: '', error: 'The desktop app is unavailable.' };
}

export async function readWorkspaceYAMLFile(path: string): Promise<WorkspaceYAMLFileResult> {
  return (await window.go?.api?.App?.ReadWorkspaceYAMLFile?.(path)) ?? { ok: false, path, content: '', error: 'Wails bridge not available' };
}

export async function checkWorkspaceYAML(path: string, content: string): Promise<{ ok: boolean; line: number; message: string }> {
  return (await window.go?.api?.App?.CheckWorkspaceYAML?.(path, content)) ?? { ok: true, line: 0, message: '' };
}

export async function writeWorkspaceYAMLFile(path: string, content: string): Promise<WorkspaceOpenResult> {
  return (await window.go?.api?.App?.WriteWorkspaceYAMLFile?.(path, content)) ?? EMPTY_WORKSPACE_OPEN_RESULT;
}

export async function replaceRequestStore(payload: string): Promise<SaveRequestStoreResult> {
  const app = window.go?.api?.App;
  if (!app?.ReplaceRequestStoreWithError) return saveRequestStore(payload);
  const result = await app.ReplaceRequestStoreWithError(payload);
  return { ok: Boolean(result?.ok), error: result?.error ?? '', revision: result?.revision };
}

export async function saveRequestStore(payload: string): Promise<SaveRequestStoreResult> {
  const app = window.go?.api?.App;
  if (app?.SaveRequestStoreWithError) {
    const result = await app.SaveRequestStoreWithError(payload);
    return { ok: Boolean(result?.ok), error: result?.error ?? '', revision: result?.revision };
  }
  if (!app?.SaveRequestStore) {
    localStorage.setItem(REQUEST_STORE_FALLBACK_KEY, payload);
    return { ok: true, error: '' };
  }
  const ok = await app.SaveRequestStore(payload);
  return { ok, error: ok ? '' : 'request store save failed' };
}

export async function saveRequestStoreDelta(payload: string): Promise<SaveRequestStoreResult> {
  const app = window.go?.api?.App;
  if (!app?.SaveRequestStoreDelta) return { ok: false, error: '', needFull: true };
  const result = await app.SaveRequestStoreDelta(payload);
  return { ok: Boolean(result?.ok), error: result?.error ?? '', revision: result?.revision, needFull: Boolean(result?.needFull), delta: Boolean(result?.delta), written: Array.isArray(result?.written) ? result.written : [] };
}

export type RequestStoreView = { activeId: string; activeWorkspaceId: string; openIds: string[] };

export async function saveRequestStoreView(view: RequestStoreView): Promise<SaveRequestStoreResult | null> {
  const app = window.go?.api?.App;
  if (!app?.SaveRequestStoreView) return null;
  const result = await app.SaveRequestStoreView(JSON.stringify(view));
  return { ok: Boolean(result?.ok), error: result?.error ?? '' };
}

export async function ackQuit(): Promise<void> {
  await window.go?.api?.App?.AckQuit?.();
}

export async function confirmQuit(): Promise<void> {
  await window.go?.api?.App?.ConfirmQuit?.();
}

export async function checkForUpdate(): Promise<UpdateCheckResult> {
  return (await window.go?.api?.App?.CheckForUpdate?.()) ?? { error: '' };
}

export async function applyUpdate(info: UpdateInfo): Promise<string> {
  return (await window.go?.api?.App?.ApplyUpdate?.(info)) ?? '';
}

export async function restartApp(): Promise<void> {
  await window.go?.api?.App?.RestartApp?.();
}

export async function cancelQuit(): Promise<void> {
  await window.go?.api?.App?.CancelQuit?.();
}

export async function clipboardSet(text: string): Promise<void> {
  await window.go?.api?.App?.ClipboardSet?.(text);
}

export async function clipboardGet(): Promise<string> {
  const app = window.go?.api?.App;
  if (app?.ClipboardGet) return (await app.ClipboardGet()) ?? '';
  return navigator.clipboard.readText();
}

export async function revealWorkspaceItem(kind: 'request' | 'collection', id: string): Promise<string> {
  const app = window.go?.api?.App;
  if (!app?.RevealWorkspaceItem) return 'Files can be shown from the desktop app.';
  return app.RevealWorkspaceItem(kind, id);
}

export async function openFileDialog(title: string): Promise<string> {
  return (await window.go?.api?.App?.OpenFileDialog?.(title)) ?? '';
}

export async function inspectRequestFile(path: string): Promise<RequestFileInfo | null> {
  const app = window.go?.api?.App;
  if (!app?.InspectRequestFile) return null;
  return app.InspectRequestFile(path);
}

export async function revealRequestFile(path: string): Promise<string> {
  const app = window.go?.api?.App;
  if (!app?.RevealRequestFile) return 'Files can be shown from the desktop app.';
  return app.RevealRequestFile(path);
}

export async function openDirectoryDialog(title: string, defaultDirectory = ''): Promise<string> {
  const app = window.go?.api?.App;
  if (defaultDirectory && app?.OpenDirectoryDialogWithDefault) {
    return (await app.OpenDirectoryDialogWithDefault(title, defaultDirectory)) ?? '';
  }
  return (await app?.OpenDirectoryDialog?.(title)) ?? '';
}

export type EnvFileImportResult = { path: string; values: Array<{ key: string; value: string }>; error: string };

export async function chooseEnvFileToImport(): Promise<EnvFileImportResult> {
  const app = window.go?.api?.App;
  if (!app?.ChooseEnvFileToImport) return { path: '', values: [], error: 'Importing a .env file needs the desktop app.' };
  const result = await app.ChooseEnvFileToImport();
  return { path: result?.path ?? '', values: result?.values ?? [], error: result?.error ?? '' };
}

export type ImportFileResult = { path: string; name: string; content: string; error: string };

export function hasNativeImportDialog(): boolean {
  return Boolean(window.go?.api?.App?.ChooseImportFile);
}

function importFileResult(result: Partial<ImportFileResult> | undefined): ImportFileResult {
  return { path: result?.path ?? '', name: result?.name ?? '', content: result?.content ?? '', error: result?.error ?? '' };
}

export async function chooseImportFile(source: string): Promise<ImportFileResult> {
  const app = window.go?.api?.App;
  if (!app?.ChooseImportFile) return importFileResult({ error: 'The import dialog needs the desktop app.' });
  return importFileResult(await app.ChooseImportFile(source));
}

export async function readImportFile(path: string): Promise<ImportFileResult> {
  const app = window.go?.api?.App;
  if (!app?.ReadImportFile) return importFileResult({ path, error: 'Importing dropped files needs the desktop app.' });
  return importFileResult(await app.ReadImportFile(path));
}

export async function readTextFile(path: string): Promise<string> {
  return (await window.go?.api?.App?.ReadTextFile?.(path)) ?? '';
}

export async function saveResponseBody(requestId: string, defaultName: string): Promise<{ savedPath: string; error?: string }> {
  const app = window.go?.api?.App;
  if (!app?.SaveResponseBody) return { savedPath: '', error: 'Saving binary responses is only available in the desktop app.' };
  return app.SaveResponseBody(requestId, defaultName);
}

export async function saveBase64File(defaultName: string, content: string): Promise<{ savedPath: string; error?: string }> {
  const app = window.go?.api?.App;
  if (!app?.SaveBase64File) return { savedPath: '', error: 'Saving images is only available in the desktop app.' };
  return app.SaveBase64File(defaultName, content);
}

export async function readResponseBodyPage(requestId: string, page: number, pageSize: number): Promise<{ body: string; page: number; pageCount: number; totalBytes: number; error?: string }> {
  const app = window.go?.api?.App;
  if (!app?.ReadResponseBodyPage) return { body: '', page: 0, pageCount: 1, totalBytes: 0, error: 'Reading paged responses is only available in the desktop app.' };
  return app.ReadResponseBodyPage(requestId, page, pageSize);
}

export async function readResponseBytes(requestId: string, offset: number, length: number): Promise<{ data: string; offset: number; totalBytes: number; error?: string }> {
  const app = window.go?.api?.App;
  if (!app?.ReadResponseBytes) return { data: '', offset: 0, totalBytes: 0, error: 'Viewing bytes is only available in the desktop app.' };
  return app.ReadResponseBytes(requestId, offset, length);
}

export async function copyPagedResponseBody(requestId: string): Promise<{ savedPath: string; error?: string }> {
  const app = window.go?.api?.App;
  if (!app?.CopyPagedResponseBody) return { savedPath: '', error: 'Copying paged responses is only available in the desktop app.' };
  return app.CopyPagedResponseBody(requestId);
}

export async function saveFileDialog(name: string, content: string): Promise<string> {
  return (await window.go?.api?.App?.SaveFileDialog?.(name, content)) ?? '';
}

export type OpenApiSpecFile = { content: string; exists: boolean; path: string; error?: string };

const NO_BRIDGE_SPEC: OpenApiSpecFile = { content: '', exists: false, path: '', error: 'OpenAPI sync is only available in the desktop app.' };

export async function docsRelativeLinkScopes(notes: Record<string, string[]>): Promise<string[]> {
  const app = window.go?.api?.App;
  if (!app?.DocsRelativeLinkScopes) throw new Error('Building collection documentation requires the desktop app.');
  return app.DocsRelativeLinkScopes(notes);
}

export async function exportCollectionDocs(payload: string): Promise<void> {
  const app = window.go?.api?.App;
  if (!app?.ExportCollectionDocs) throw new Error('Building collection documentation requires the desktop app.');
  await app.ExportCollectionDocs(payload);
}

export async function readOpenApiBaseSpec(collectionId: string): Promise<OpenApiSpecFile> {
  return (await window.go?.api?.App?.ReadOpenAPIBaseSpec?.(collectionId)) ?? NO_BRIDGE_SPEC;
}

export async function writeOpenApiBaseSpec(collectionId: string, content: string): Promise<string> {
  return (await window.go?.api?.App?.WriteOpenAPIBaseSpec?.(collectionId, content)) ?? NO_BRIDGE_SPEC.error!;
}

export async function deleteOpenApiBaseSpec(collectionId: string): Promise<string> {
  return (await window.go?.api?.App?.DeleteOpenAPIBaseSpec?.(collectionId)) ?? '';
}

export async function readOpenApiSourceFile(source: string): Promise<OpenApiSpecFile> {
  return (await window.go?.api?.App?.ReadOpenAPISourceFile?.(source)) ?? NO_BRIDGE_SPEC;
}

export type ApiSpecLocation = { repo: string; follow: string; branch: string; path: string; version: string; protoPaths?: string[] };
export type ApiSpecCandidate = { path: string; file?: string; kind: string; title?: string; version?: string; formatVersion?: string; operations: number; webhooks?: number; refFiles: number; referencedBy: number; services?: number; messages?: number; protocols?: string[]; error?: string };
export type ApiSpecRepoInfo = { repo: string; defaultBranch: string; branch: string; tag?: string; commit: string; branches: string[]; tags: string[]; candidates: ApiSpecCandidate[]; fetchedAt: number; truncated?: boolean; error?: string };
export type ApiSpecVersion = { version: string; commit: string; date: string; latest?: boolean; note?: string };
export type ApiSpecVersionsResult = { follow: string; versions: ApiSpecVersion[]; head: string; fetchedAt: number; error?: string };
export type ApiSpecReadResult = { kind?: string; content: string; title: string; version: string; ref: string; commit: string; date: string; files: string[]; warnings?: string[]; fetchedAt: number; error?: string };

const NO_BRIDGE_API_SPECS = 'Specs from Git are only available in the desktop app.';

function emptyApiSpecRead(error: string): ApiSpecReadResult {
  return { content: '', title: '', version: '', ref: '', commit: '', date: '', files: [], fetchedAt: 0, error };
}

export async function inspectApiSpecRepo(repo: string, branch: string, tag: string, fetch: boolean, protoPaths: string[] = []): Promise<ApiSpecRepoInfo> {
  const result = await window.go?.api?.App?.InspectAPISpecRepo?.(repo, branch, tag, fetch, protoPaths) as ApiSpecRepoInfo | undefined;
  if (!result) return { repo, defaultBranch: '', branch: '', commit: '', branches: [], tags: [], candidates: [], fetchedAt: 0, error: NO_BRIDGE_API_SPECS };
  return { ...result, branches: result.branches ?? [], tags: result.tags ?? [], candidates: result.candidates ?? [] };
}

export async function fetchApiSpecRepo(repo: string): Promise<{ fetchedAt: number; error?: string }> {
  const result = await window.go?.api?.App?.FetchAPISpecRepo?.(repo);
  if (!result) return { fetchedAt: 0, error: NO_BRIDGE_API_SPECS };
  return { fetchedAt: result.fetchedAt ?? 0, ...(result.error ? { error: result.error } : {}) };
}

export async function listApiSpecVersions(location: ApiSpecLocation): Promise<ApiSpecVersionsResult> {
  const result = await window.go?.api?.App?.ListAPISpecVersions?.(location) as ApiSpecVersionsResult | undefined;
  if (!result) return { follow: location.follow, versions: [], head: '', fetchedAt: 0, error: NO_BRIDGE_API_SPECS };
  return { ...result, versions: result.versions ?? [] };
}

export async function readApiSpec(location: ApiSpecLocation): Promise<ApiSpecReadResult> {
  const result = await window.go?.api?.App?.ReadAPISpec?.(location) as ApiSpecReadResult | undefined;
  if (!result) return emptyApiSpecRead(NO_BRIDGE_API_SPECS);
  return { ...result, files: result.files ?? [] };
}

export type SpecSchemaDetails = { type: string; messages?: string[]; example: string };

export async function describeSpecSchema(path: string, message: string, topic: string, specs: HttpRequest['specs']): Promise<SpecSchemaDetails> {
  const app = window.go?.api?.App;
  if (!app?.DescribeSpecSchema) throw new Error('Schemas from Specs require the desktop app.');
  return app.DescribeSpecSchema(path, message, topic, specs ?? {});
}

export async function readProtoSpecText(name: string, content: string): Promise<ApiSpecReadResult> {
  const result = await window.go?.api?.App?.ReadProtoSpecText?.(name, content) as ApiSpecReadResult | undefined;
  return result ? { ...result, files: result.files ?? [] } : emptyApiSpecRead('Reading .proto specs is only available in the desktop app.');
}

export async function readApiSpecFile(source: string, protoPaths: string[] = []): Promise<ApiSpecReadResult> {
  const result = await window.go?.api?.App?.ReadAPISpecFile?.(source, protoPaths) as ApiSpecReadResult | undefined;
  if (result) return { ...result, files: result.files ?? [] };
  const legacy = await readOpenApiSourceFile(source);
  return { ...emptyApiSpecRead(legacy.error ?? ''), content: legacy.content, ...(legacy.error ? {} : { error: undefined }) };
}

export type ApiSpecFilePath = { path: string; relative: string; exists: boolean; isDir?: boolean; error?: string };
export type ApiSpecFolderInfo = { path: string; candidates: ApiSpecCandidate[]; truncated?: boolean; error?: string };

export async function resolveApiSpecFilePath(source: string): Promise<ApiSpecFilePath | undefined> {
  return (await window.go?.api?.App?.ResolveAPISpecFilePath?.(source)) as ApiSpecFilePath | undefined;
}

export async function inspectApiSpecFolder(source: string): Promise<ApiSpecFolderInfo> {
  const result = await window.go?.api?.App?.InspectAPISpecFolder?.(source) as ApiSpecFolderInfo | undefined;
  if (!result) return { path: source, candidates: [], error: 'Reading a folder of specs is only available in the desktop app.' };
  return { ...result, candidates: result.candidates ?? [] };
}

export async function readCollectionTextFiles(root: string): Promise<CollectionTextFilesResult> {
  return (await window.go?.api?.App?.ReadCollectionTextFiles?.(root)) ?? { root, name: '', files: [], error: 'Wails bridge not available' };
}

export async function writeCollectionTextFiles(root: string, files: CollectionTextFile[]): Promise<string> {
  return (await window.go?.api?.App?.WriteCollectionTextFiles?.(root, files)) ?? 'Wails bridge not available';
}

export async function writeNewCollectionTextFiles(parent: string, name: string, files: CollectionTextFile[]): Promise<string> {
  return (await window.go?.api?.App?.WriteNewCollectionTextFiles?.(parent, name, files)) ?? 'Wails bridge not available';
}

export async function defaultWorkspaceLocation(): Promise<DefaultWorkspaceLocationResult> {
  return (await window.go?.api?.App?.DefaultWorkspaceLocation?.()) ?? { path: '', error: 'Wails bridge not available' };
}

export async function setDefaultWorkspaceLocation(path: string): Promise<DefaultWorkspaceLocationResult> {
  return (await window.go?.api?.App?.SetDefaultWorkspaceLocation?.(path)) ?? { path, error: 'Wails bridge not available' };
}


export async function gitStatus(): Promise<GitWorkspaceStatus> {
  return (await window.go?.api?.App?.GitStatus?.()) ?? EMPTY_GIT_STATUS;
}

export async function gitStatusFiles(paths: string[] | null): Promise<GitFileStatusResult | null> {
  const app = window.go?.api?.App;
  if (!app?.GitStatusFiles) return null;
  return (await app.GitStatusFiles(paths as string[])) ?? null;
}

export async function gitDiff(path: string): Promise<GitDiffResult> {
  return (await window.go?.api?.App?.GitDiff?.(path)) ?? { path, diff: '', stagedDiff: '', unstagedDiff: '', binary: false, truncated: false, error: 'Wails bridge not available' };
}

export async function gitOutgoingChanges(): Promise<GitDiffResult> {
  return (await window.go?.api?.App?.GitOutgoingChanges?.()) ?? { path: 'Outgoing changes', diff: '', stagedDiff: '', unstagedDiff: '', binary: false, truncated: false, error: 'Wails bridge not available' };
}

export async function gitCommitLog(limit = 50): Promise<GitLogResult> {
  return (await window.go?.api?.App?.GitCommitLog?.(limit)) ?? EMPTY_GIT_LOG;
}

export async function gitCommitLogPage(limit = 100, offset = 0): Promise<GitLogResult> {
  const page = await window.go?.api?.App?.GitCommitLogPage?.(limit, offset);
  if (page) return page;
  const fallback = await gitCommitLog(limit + Math.max(0, offset));
  const commits = fallback.commits.slice(offset, offset + limit);
  return {
    ...fallback,
    commits,
    limit,
    offset,
    hasMore: fallback.commits.length > offset + limit,
  };
}

export async function gitCommitDiff(commit: string): Promise<GitDiffResult> {
  return (await window.go?.api?.App?.GitCommitDiff?.(commit)) ?? { path: 'Commit diff', diff: '', stagedDiff: '', unstagedDiff: '', binary: false, truncated: false, error: 'Wails bridge not available' };
}

export async function gitConflictFile(path: string): Promise<GitConflictFileResult> {
  return (await window.go?.api?.App?.GitConflictFile?.(path)) ?? EMPTY_GIT_CONFLICT_FILE;
}

export async function gitResolveConflictFile(path: string, resolution: string, content = ''): Promise<GitOperationResult> {
  return (await window.go?.api?.App?.GitResolveConflictFile?.(path, resolution, content)) ?? EMPTY_GIT_OPERATION_RESULT;
}

export async function gitContinueOperation(message = ''): Promise<WorkspaceOpenResult> {
  return (await window.go?.api?.App?.GitContinueOperation?.(message)) ?? EMPTY_WORKSPACE_OPEN_RESULT;
}

export async function gitAbortOperation(): Promise<WorkspaceOpenResult> {
  return (await window.go?.api?.App?.GitAbortOperation?.()) ?? EMPTY_WORKSPACE_OPEN_RESULT;
}

export async function gitStashWorkspace(message: string): Promise<WorkspaceOpenResult> {
  return (await window.go?.api?.App?.GitStashWorkspace?.(message)) ?? EMPTY_WORKSPACE_OPEN_RESULT;
}

export async function gitStashPopWorkspace(ref = ''): Promise<WorkspaceOpenResult> {
  return (await window.go?.api?.App?.GitStashPopWorkspace?.(ref)) ?? EMPTY_WORKSPACE_OPEN_RESULT;
}

export async function gitFetchWorkspace(): Promise<GitWorkspaceStatus> {
  return (await window.go?.api?.App?.GitFetchWorkspace?.()) ?? EMPTY_GIT_STATUS;
}

export async function gitPullWorkspace(strategy = 'ff'): Promise<WorkspaceOpenResult> {
  const app = window.go?.api?.App;
  if (app?.GitPullWorkspaceWithStrategy) return app.GitPullWorkspaceWithStrategy(strategy);
  return (await app?.GitPullWorkspace?.()) ?? EMPTY_WORKSPACE_OPEN_RESULT;
}

export async function gitPullBranch(branchName: string): Promise<GitOperationResult> {
  return (await window.go?.api?.App?.GitPullBranch?.(branchName)) ?? EMPTY_GIT_OPERATION_RESULT;
}

export async function gitInitWorkspace(): Promise<GitOperationResult> {
  return (await window.go?.api?.App?.GitInitWorkspace?.()) ?? EMPTY_GIT_OPERATION_RESULT;
}

export async function gitAddRemote(remoteName: string, remoteUrl: string): Promise<GitOperationResult> {
  return (await window.go?.api?.App?.GitAddRemote?.(remoteName, remoteUrl)) ?? EMPTY_GIT_OPERATION_RESULT;
}

export async function gitTestRemote(remoteNameOrUrl: string): Promise<GitOperationResult> {
  return (await window.go?.api?.App?.GitTestRemote?.(remoteNameOrUrl)) ?? EMPTY_GIT_OPERATION_RESULT;
}

export async function gitTokenInfo(remoteOrHost: string): Promise<GitTokenInfoResult> {
  return (await window.go?.api?.App?.GitTokenInfo?.(remoteOrHost)) ?? { host: '', hasToken: false, username: '' };
}

export async function gitStoreToken(remoteOrHost: string, username: string, token: string): Promise<GitOperationResult> {
  return (await window.go?.api?.App?.GitStoreToken?.(remoteOrHost, username, token)) ?? EMPTY_GIT_OPERATION_RESULT;
}

export async function gitClearToken(remoteOrHost: string): Promise<GitOperationResult> {
  return (await window.go?.api?.App?.GitClearToken?.(remoteOrHost)) ?? EMPTY_GIT_OPERATION_RESULT;
}

export async function gitSetSshKey(workspaceRoot: string, keyPath: string): Promise<GitOperationResult> {
  return (await window.go?.api?.App?.GitSetSshKey?.(workspaceRoot, keyPath)) ?? EMPTY_GIT_OPERATION_RESULT;
}

export async function gitAuthConfig(workspaceRoot: string): Promise<GitAuthConfigResult> {
  return (await window.go?.api?.App?.GitAuthConfig?.(workspaceRoot)) ?? { method: '', sshKeyPath: '' };
}

export async function gitSshUrlFor(remoteUrl: string): Promise<string> {
  return (await window.go?.api?.App?.GitSshUrlFor?.(remoteUrl)) ?? '';
}

export async function gitRemoteUrl(remoteName: string): Promise<string> {
  return (await window.go?.api?.App?.GitRemoteUrl?.(remoteName)) ?? '';
}

export async function gitSetRemoteUrl(remoteName: string, remoteUrl: string): Promise<GitOperationResult> {
  return (await window.go?.api?.App?.GitSetRemoteUrl?.(remoteName, remoteUrl)) ?? EMPTY_GIT_OPERATION_RESULT;
}

export async function gitListBranches(): Promise<GitBranchListResult> {
  return (await window.go?.api?.App?.GitBranches?.()) ?? EMPTY_GIT_BRANCH_LIST;
}

export async function gitCheckoutBranch(branchName: string): Promise<WorkspaceOpenResult> {
  return (await window.go?.api?.App?.GitCheckoutBranch?.(branchName)) ?? EMPTY_WORKSPACE_OPEN_RESULT;
}

export async function gitCreateBranch(branchName: string, startPoint = ''): Promise<WorkspaceOpenResult> {
  return (await window.go?.api?.App?.GitCreateBranch?.(branchName, startPoint)) ?? EMPTY_WORKSPACE_OPEN_RESULT;
}

export async function gitCreateTrackingBranch(branchName: string, startPoint = ''): Promise<WorkspaceOpenResult> {
  const app = window.go?.api?.App;
  return (await app?.GitCreateTrackingBranch?.(branchName, startPoint))
    ?? (await app?.GitCreateBranch?.(branchName, startPoint))
    ?? EMPTY_WORKSPACE_OPEN_RESULT;
}

export async function gitDeleteBranch(branchName: string, remote = false, force = false): Promise<GitOperationResult> {
  return (await window.go?.api?.App?.GitDeleteBranch?.(branchName, remote, force)) ?? EMPTY_GIT_OPERATION_RESULT;
}

export async function gitRenameBranch(branchName: string, newName: string, remote = false): Promise<GitOperationResult> {
  return (await window.go?.api?.App?.GitRenameBranch?.(branchName, newName, remote)) ?? EMPTY_GIT_OPERATION_RESULT;
}

export async function gitStageWorkspaceFiles(): Promise<GitOperationResult> {
  return (await window.go?.api?.App?.GitStageWorkspaceFiles?.()) ?? EMPTY_GIT_OPERATION_RESULT;
}

export async function gitCommitWorkspace(message: string): Promise<GitOperationResult> {
  return (await window.go?.api?.App?.GitCommitWorkspace?.(message)) ?? EMPTY_GIT_OPERATION_RESULT;
}

export async function gitCommitWorkspaceFiles(paths: string[], message: string): Promise<GitOperationResult> {
  return (await window.go?.api?.App?.GitCommitWorkspaceFiles?.(paths, message)) ?? EMPTY_GIT_OPERATION_RESULT;
}

export async function gitPushWorkspace(remoteName: string): Promise<GitOperationResult> {
  return (await window.go?.api?.App?.GitPushWorkspace?.(remoteName)) ?? EMPTY_GIT_OPERATION_RESULT;
}

export async function gitForcePushWorkspace(remoteName: string): Promise<GitOperationResult> {
  return (await window.go?.api?.App?.GitForcePushWorkspace?.(remoteName)) ?? EMPTY_GIT_OPERATION_RESULT;
}

export async function gitDiscardWorkspaceFile(path: string): Promise<WorkspaceOpenResult> {
  return (await window.go?.api?.App?.GitDiscardWorkspaceFile?.(path)) ?? EMPTY_WORKSPACE_OPEN_RESULT;
}

export async function gitDiscardWorkspaceFiles(paths: string[]): Promise<WorkspaceOpenResult> {
  return (await window.go?.api?.App?.GitDiscardWorkspaceFiles?.(paths)) ?? EMPTY_WORKSPACE_OPEN_RESULT;
}

export async function gitDiscardWorkspaceChanges(): Promise<WorkspaceOpenResult> {
  return (await window.go?.api?.App?.GitDiscardWorkspaceChanges?.()) ?? EMPTY_WORKSPACE_OPEN_RESULT;
}

export async function gitCloneWorkspace(remoteUrl: string, parentDir: string, directoryName = '', initMode = 'empty'): Promise<WorkspaceOpenResult> {
  const app = window.go?.api?.App;
  if (app?.GitCloneWorkspaceWithMode) return app.GitCloneWorkspaceWithMode(remoteUrl, parentDir, directoryName, initMode);
  return (await app?.GitCloneWorkspace?.(remoteUrl, parentDir, directoryName)) ?? EMPTY_WORKSPACE_OPEN_RESULT;
}

export async function gitCloneWorkspaceWithAuth(remoteUrl: string, parentDir: string, directoryName = '', initMode = 'empty', sshKeyPath = '', overwrite = false): Promise<WorkspaceOpenResult> {
  const app = window.go?.api?.App;
  if (app?.GitCloneWorkspaceWithAuth) return app.GitCloneWorkspaceWithAuth(remoteUrl, parentDir, directoryName, initMode, sshKeyPath, overwrite);
  return gitCloneWorkspace(remoteUrl, parentDir, directoryName, initMode);
}

export async function openWorkspaceRoot(path: string): Promise<WorkspaceOpenResult> {
  return (await window.go?.api?.App?.OpenWorkspaceRoot?.(path)) ?? { ...EMPTY_WORKSPACE_OPEN_RESULT, root: path };
}

export async function useLocalWorkspaceStore(): Promise<WorkspaceOpenResult> {
  return (await window.go?.api?.App?.UseLocalWorkspaceStore?.()) ?? EMPTY_WORKSPACE_OPEN_RESULT;
}

export async function createLocalWorkspaceRoot(parentDir: string, directoryName: string, initMode = 'empty'): Promise<WorkspaceOpenResult> {
  return (await window.go?.api?.App?.CreateLocalWorkspaceRoot?.(parentDir, directoryName, initMode)) ?? EMPTY_WORKSPACE_OPEN_RESULT;
}

export async function saveWorkspaceSecrets(values: Record<string, string>): Promise<WorkspaceOpenResult> {
  return (await window.go?.api?.App?.SaveWorkspaceSecrets?.(values)) ?? EMPTY_WORKSPACE_OPEN_RESULT;
}

export async function fetchOAuth2Token(auth: AuthConfig): Promise<OAuth2TokenResponse | null> {
  return (await window.go?.api?.App?.FetchOAuth2Token?.(auth)) ?? null;
}

export async function previewJWTBearer(auth: AuthConfig): Promise<JWTBearerPreview | null> {
  return (await window.go?.api?.App?.PreviewJWTBearer?.(auth)) ?? null;
}

export async function authorizeOAuth2(auth: AuthConfig): Promise<OAuth2TokenResponse | null> {
  return (await window.go?.api?.App?.AuthorizeOAuth2?.(auth)) ?? null;
}

export async function authorizeOAuth2Device(auth: AuthConfig): Promise<OAuth2TokenResponse | null> {
  return (await window.go?.api?.App?.AuthorizeOAuth2Device?.(auth)) ?? null;
}

export async function refreshOAuth2Token(auth: AuthConfig): Promise<OAuth2TokenResponse | null> {
  return (await window.go?.api?.App?.RefreshOAuth2Token?.(auth)) ?? null;
}

export async function sseConnect(sessionId: string, req: HttpRequest): Promise<void> {
  await window.go?.api?.App?.SSEConnect?.(sessionId, req);
}

export async function sseDisconnect(sessionId: string): Promise<void> {
  await window.go?.api?.App?.SSEDisconnect?.(sessionId);
}

export async function webSocketConnect(sessionId: string, req: HttpRequest): Promise<void> {
  await window.go?.api?.App?.WebSocketConnect?.(sessionId, req);
}

export async function webSocketDisconnect(sessionId: string): Promise<void> {
  await window.go?.api?.App?.WebSocketDisconnect?.(sessionId);
}

export async function webSocketSend(sessionId: string, msg: WebSocketSendMessage): Promise<WebSocketSendResult> {
  return (await window.go?.api?.App?.WebSocketSend?.(sessionId, msg)) ?? { ok: false, error: 'Wails bridge not available' };
}

export async function socketIOConnect(sessionId: string, req: HttpRequest): Promise<void> {
  await window.go?.api?.App?.SocketIOConnect?.(sessionId, req);
}

export async function socketIODisconnect(sessionId: string): Promise<void> {
  await window.go?.api?.App?.SocketIODisconnect?.(sessionId);
}

export async function socketIOEmit(sessionId: string, msg: SocketIOEmitMessage): Promise<SocketIOEmitResult> {
  return (await window.go?.api?.App?.SocketIOEmit?.(sessionId, msg)) ?? { ok: false, error: 'Wails bridge not available' };
}

export async function saveHistoryResponse(id: string, payload: string): Promise<HistoryResponseResult> {
  return (await window.go?.api?.App?.SaveHistoryResponse?.(id, payload)) ?? { stored: false, truncated: false };
}

export async function loadHistoryResponse(id: string): Promise<HistoryResponseResult> {
  return (await window.go?.api?.App?.LoadHistoryResponse?.(id)) ?? { stored: false, truncated: false };
}

export async function pruneHistoryResponses(keepIds: string[]): Promise<string> {
  return (await window.go?.api?.App?.PruneHistoryResponses?.(keepIds)) ?? '';
}

export async function storedHistoryResponseIds(): Promise<string[]> {
  return (await window.go?.api?.App?.StoredHistoryResponseIDs?.()) ?? [];
}

export async function clearHistoryResponses(): Promise<string> {
  return (await window.go?.api?.App?.ClearHistoryResponses?.()) ?? '';
}

export async function exportLoadTestK6(payload: string, inlineSecrets: boolean, folder = false): Promise<K6ExportResult> {
  const app = window.go?.api?.App;
  const generate = folder ? app?.ExportLoadTestK6Files : app?.ExportLoadTestK6;
  if (!generate) {
    return { script: '', fileName: '', warnings: [], steps: [], error: 'Exporting to k6 is only available in the desktop app.' };
  }
  return generate(payload, inlineSecrets);
}

const EMPTY_LOAD_RUN_STATE: LoadRunState = {
  running: false, stopping: false, loadTestId: '', collectionId: '', startedAt: 0, plannedMs: 0, dashboardUrl: '', k6Version: '',
  progress: { elapsedMs: 0, vus: 0, maxVUs: 0, iterations: 0, interrupted: 0 },
};

export function emptyLoadRunState(): LoadRunState {
  return { ...EMPTY_LOAD_RUN_STATE, progress: { ...EMPTY_LOAD_RUN_STATE.progress } };
}

export async function k6Info(path: string): Promise<K6Info> {
  const app = window.go?.api?.App;
  if (!app?.K6Info) return { found: false, path: '', version: '', error: 'k6 runs only in the desktop app.' };
  return app.K6Info(path);
}

export async function startLoadRun(payload: string, k6Path: string): Promise<LoadRunState> {
  const app = window.go?.api?.App;
  if (!app?.StartLoadRun) return { ...emptyLoadRunState(), error: 'k6 runs only in the desktop app.' };
  return app.StartLoadRun(payload, k6Path);
}

export async function stopLoadRun(): Promise<LoadRunState> {
  return (await window.go?.api?.App?.StopLoadRun?.()) ?? emptyLoadRunState();
}

export async function loadRunStatus(): Promise<LoadRunState> {
  return (await window.go?.api?.App?.LoadRunStatus?.()) ?? emptyLoadRunState();
}

export async function loadRunLog(): Promise<string[]> {
  return (await window.go?.api?.App?.LoadRunLog?.()) ?? [];
}

export async function lastLoadRun(collectionId: string, loadTestId: string): Promise<LoadRunResult | null> {
  const result = await window.go?.api?.App?.LastLoadRun?.(collectionId, loadTestId);
  return result?.loadTestId ? result : null;
}

export async function loadRunSummaryJSON(collectionId: string, loadTestId: string): Promise<string> {
  return (await window.go?.api?.App?.LoadRunSummaryJSON?.(collectionId, loadTestId)) ?? '';
}

export async function openLoadRunReport(collectionId: string, loadTestId: string): Promise<string> {
  return (await window.go?.api?.App?.OpenLoadRunReport?.(collectionId, loadTestId)) ?? 'Reports open only in the desktop app.';
}

export async function loadTestTargets(payload: string): Promise<string[]> {
  return (await window.go?.api?.App?.LoadTestTargets?.(payload)) ?? [];
}

export async function validateLoadTest(test: LoadTest, requests: LoadTestRequest[]): Promise<string[]> {
  return (await window.go?.api?.App?.ValidateLoadTest?.(test, requests)) ?? [];
}

export async function startMockServer(config: MockServerConfig): Promise<MockServerStatus> {
  const app = window.go?.api?.App;
  if (!app?.StartMockServer) {
    return { ...EMPTY_MOCK_SERVER_STATUS, error: 'The mock server is only available in the desktop app.' };
  }
  return app.StartMockServer(config);
}

export async function loadMockRoutes(refs: MockRequestRef[]): Promise<MockRoute[]> {
  const app = window.go?.api?.App;
  if (!app?.LoadMockRoutes || refs.length === 0) return [];
  const routes = await app.LoadMockRoutes(refs);
  return Array.isArray(routes) ? routes : [];
}

export async function stopMockServer(): Promise<MockServerStatus> {
  const app = window.go?.api?.App;
  if (!app?.StopMockServer) return EMPTY_MOCK_SERVER_STATUS;
  return app.StopMockServer();
}

export async function mockServerStatus(): Promise<MockServerStatus> {
  const app = window.go?.api?.App;
  if (!app?.MockServerStatus) return EMPTY_MOCK_SERVER_STATUS;
  return app.MockServerStatus();
}

export async function mockServerLog(): Promise<MockRequestLog[]> {
  const app = window.go?.api?.App;
  if (!app?.MockServerLog) return [];
  return app.MockServerLog();
}

export async function previewLoadTestData(path: string): Promise<LoadDataPreview> {
  return (await window.go?.api?.App?.PreviewLoadTestData?.(path)) ?? { path, columns: [], rows: [], total: 0, error: 'Test data preview is only available in the desktop app.' };
}

export async function saveLoadTestK6Folder(payload: string, inlineSecrets: boolean, parent: string): Promise<string> {
  return (await window.go?.api?.App?.SaveLoadTestK6Folder?.(payload, inlineSecrets, parent)) ?? 'Folder export is only available in the desktop app.';
}

const AI_DESKTOP_ONLY = 'AI connections are only available in the desktop app.';

export async function aiConnections(): Promise<AiConnectionsState> {
  return (await window.go?.api?.App?.AiConnections?.()) ?? { connections: [], error: AI_DESKTOP_ONLY };
}

export async function saveAiConnection(input: AiConnectionInput): Promise<AiConnectionsState> {
  return (await window.go?.api?.App?.SaveAiConnection?.(input)) ?? { connections: [], error: AI_DESKTOP_ONLY };
}

export async function removeAiConnection(id: string): Promise<AiConnectionsState> {
  return (await window.go?.api?.App?.RemoveAiConnection?.(id)) ?? { connections: [], error: AI_DESKTOP_ONLY };
}

export async function setDefaultAiConnection(id: string): Promise<AiConnectionsState> {
  return (await window.go?.api?.App?.SetDefaultAiConnection?.(id)) ?? { connections: [], error: AI_DESKTOP_ONLY };
}

export async function testAiConnection(input: AiConnectionInput): Promise<AiConnectionTestResult> {
  return (await window.go?.api?.App?.TestAiConnection?.(input)) ?? { ok: false, models: [], error: AI_DESKTOP_ONLY };
}

export async function discoverLocalAiServers(): Promise<AiLocalDiscovery> {
  return (await window.go?.api?.App?.DiscoverLocalAiServers?.()) ?? { servers: [] };
}

export type AiSignInKind = 'openrouter' | 'routerai';

export async function startAiConnect(kind: AiSignInKind): Promise<AiConnectState> {
  return (await window.go?.api?.App?.StartAiConnect?.(kind)) ?? { status: 'failed', authUrl: '', error: AI_DESKTOP_ONLY };
}

export async function cancelAiConnect(): Promise<AiConnectState> {
  return (await window.go?.api?.App?.CancelAiConnect?.()) ?? { status: 'cancelled', authUrl: '' };
}

export async function reopenAiConnect(): Promise<AiConnectState> {
  return (await window.go?.api?.App?.ReopenAiConnect?.()) ?? { status: 'idle', authUrl: '' };
}

export async function aiConnectStatus(): Promise<AiConnectState> {
  return (await window.go?.api?.App?.AiConnectStatus?.()) ?? { status: 'idle', authUrl: '' };
}

export function onAiConnect(callback: (state: AiConnectState) => void): () => void {
  return window.runtime?.EventsOn?.<AiConnectState>('ai:connect', callback) ?? (() => {});
}

const AGENT_DESKTOP_ONLY = 'The agent is only available in the desktop app.';

export async function sendAgentMessage(input: AgentSendInput): Promise<AgentTurnResult> {
  const app = window.go?.api?.App;
  if (!app?.SendAgentMessage) throw new Error(AGENT_DESKTOP_ONLY);
  return app.SendAgentMessage(input);
}

export async function stopAgent(chatId: string, turnId = ''): Promise<void> {
  const app = window.go?.api?.App;
  if (turnId && app?.StopAgentTurn) await app.StopAgentTurn(turnId);
  else if (chatId) await app?.StopAgent?.(chatId);
}

export async function agentChats(workspaceId: string): Promise<AgentChatSummary[]> {
  return (await window.go?.api?.App?.AgentChats?.(workspaceId)) ?? [];
}

export async function agentChatPage(id: string, before = -1): Promise<AgentChat> {
  const app = window.go?.api?.App;
  if (app?.AgentChatPage) return app.AgentChatPage(id, before);
  const { agentHistoryPage } = await import('./agentHistory');
  return agentHistoryPage(await agentChat(id), before);
}

export async function agentAttachmentData(chatId: string, workspaceId: string, attachmentId: string): Promise<string> {
  const app = window.go?.api?.App;
  if (!app?.AgentAttachmentData) throw new Error(AGENT_DESKTOP_ONLY);
  return app.AgentAttachmentData(chatId, workspaceId, attachmentId);
}

export async function agentChat(id: string): Promise<AgentChat> {
  const app = window.go?.api?.App;
  if (!app?.AgentChat) throw new Error(AGENT_DESKTOP_ONLY);
  return app.AgentChat(id);
}

export async function deleteAgentChat(id: string): Promise<AgentResult> {
  return (await window.go?.api?.App?.DeleteAgentChat?.(id)) ?? { ok: false, error: AGENT_DESKTOP_ONLY };
}

export async function setAgentChatArchived(id: string, workspaceId: string, archived: boolean): Promise<AgentChatSummary> {
  const app = window.go?.api?.App;
  if (!app?.SetAgentChatArchived) throw new Error(AGENT_DESKTOP_ONLY);
  return app.SetAgentChatArchived(id, workspaceId, archived);
}

export async function exportAgentChat(id: string, workspaceId: string): Promise<string> {
  const app = window.go?.api?.App;
  if (!app?.ExportAgentChat) throw new Error(AGENT_DESKTOP_ONLY);
  return app.ExportAgentChat(id, workspaceId);
}

export async function renameAgentChat(id: string, title: string): Promise<AgentResult> {
  return (await window.go?.api?.App?.RenameAgentChat?.(id, title)) ?? { ok: false, error: AGENT_DESKTOP_ONLY };
}

export async function branchAgentChat(id: string, workspaceId: string, before: number): Promise<AgentChat> {
  const app = window.go?.api?.App;
  if (!app?.BranchAgentChat) throw new Error(AGENT_DESKTOP_ONLY);
  return app.BranchAgentChat(id, workspaceId, before);
}

export async function compactAgentChat(id: string, workspaceId: string): Promise<AgentChat> {
  const app = window.go?.api?.App;
  if (!app?.CompactAgentChat) throw new Error(AGENT_DESKTOP_ONLY);
  return app.CompactAgentChat(id, workspaceId);
}

export async function agentWorkspaceNotes(): Promise<AgentWorkspaceNotes> {
  return (await window.go?.api?.App?.AgentWorkspaceNotes?.()) ?? { path: '', exists: false, content: '', templates: [] };
}

export async function saveAgentWorkspaceNotes(content: string, base: string, baseExists: boolean): Promise<AgentNotesSaveResult> {
  const app = window.go?.api?.App;
  if (!app?.SaveAgentWorkspaceNotes) return { ok: false, error: AGENT_DESKTOP_ONLY, notes: { path: '', exists: false, content: '', templates: [] } };
  return app.SaveAgentWorkspaceNotes(content, base, baseExists);
}

export async function agentMcpServers(): Promise<AgentMcpServersState> {
  return (await window.go?.api?.App?.AgentMcpServers?.()) ?? { servers: [], error: AGENT_DESKTOP_ONLY };
}

export async function saveAgentMcpServer(server: AgentMcpServer): Promise<AgentMcpServersState> {
  return (await window.go?.api?.App?.SaveAgentMcpServer?.(server)) ?? { servers: [], error: AGENT_DESKTOP_ONLY };
}

export async function deleteAgentMcpServer(id: string): Promise<AgentMcpServersState> {
  return (await window.go?.api?.App?.DeleteAgentMcpServer?.(id)) ?? { servers: [], error: AGENT_DESKTOP_ONLY };
}

export async function signInAgentMcpServer(id: string): Promise<AgentMcpServersState> {
  return (await window.go?.api?.App?.SignInAgentMcpServer?.(id)) ?? { servers: [], error: AGENT_DESKTOP_ONLY };
}

export async function cancelAgentMcpSignIn(id: string): Promise<void> {
  await window.go?.api?.App?.CancelAgentMcpSignIn?.(id);
}

export async function signOutAgentMcpServer(id: string): Promise<AgentMcpServersState> {
  return (await window.go?.api?.App?.SignOutAgentMcpServer?.(id)) ?? { servers: [], error: AGENT_DESKTOP_ONLY };
}

export async function testAgentMcpServer(server: AgentMcpServer): Promise<AgentMcpTestResult> {
  return (await window.go?.api?.App?.TestAgentMcpServer?.(server)) ?? { ok: false, tools: [], error: AGENT_DESKTOP_ONLY };
}

export async function answerAgentApproval(id: string, decision: 'allow' | 'allow_chat' | 'reject'): Promise<AgentResult> {
  return (await window.go?.api?.App?.AnswerAgentApproval?.(id, decision)) ?? { ok: false, error: AGENT_DESKTOP_ONLY };
}

export async function agentActivity(filter: Partial<AgentActivityFilter> = {}): Promise<AgentActivityList> {
  const app = window.go?.api?.App;
  if (!app?.AgentActivity) return { entries: [], enabled: true, error: AGENT_DESKTOP_ONLY };
  return app.AgentActivity({ workspaceId: '', allWorkspaces: false, client: '', tool: '', since: 0, until: 0, limit: 0, ...filter });
}

export async function agentActivityEntry(id: string): Promise<AgentActivityEntry> {
  const app = window.go?.api?.App;
  if (!app?.AgentActivityEntry) throw new Error(AGENT_DESKTOP_ONLY);
  return app.AgentActivityEntry(id);
}

export async function revertAgentActivity(id: string, path = ''): Promise<AgentActivityEntry> {
  const app = window.go?.api?.App;
  if (!app?.RevertAgentActivity) throw new Error(AGENT_DESKTOP_ONLY);
  return app.RevertAgentActivity(id, path);
}

export async function setAgentActivityEnabled(enabled: boolean): Promise<AgentResult> {
  return (await window.go?.api?.App?.SetAgentActivityEnabled?.(enabled)) ?? { ok: false, error: AGENT_DESKTOP_ONLY };
}

export async function clearAgentActivity(): Promise<AgentResult> {
  return (await window.go?.api?.App?.ClearAgentActivity?.()) ?? { ok: false, error: AGENT_DESKTOP_ONLY };
}

export async function gitPullRequestUrl(): Promise<GitPullRequestResult> {
  const app = window.go?.api?.App;
  if (!app?.GitPullRequestURL) return { url: '', branch: '', base: '', error: 'Pull request links are only available in the desktop app.' };
  return app.GitPullRequestURL();
}

export async function agentPendingApprovals(chatId: string): Promise<AgentApproval[]> {
  return (await window.go?.api?.App?.AgentPendingApprovals?.(chatId)) ?? [];
}

export function onAgentEvent<T>(name: string, callback: (payload: T) => void): () => void {
  return window.runtime?.EventsOn?.<T>(name, callback) ?? (() => {});
}

export async function codexStatus(path = ''): Promise<CodexStatus> {
  const app = window.go?.api?.App;
  if (!app?.CodexStatus) return { installed: false, connected: false, authenticated: false, path: '', version: '', account: '', authType: '', model: '', models: [], authUrl: '', waiting: false, error: 'Codex is only available in the desktop app.' };
  return app.CodexStatus(path);
}

export async function connectCodex(input: CodexConnection): Promise<CodexStatus> {
  const app = window.go?.api?.App;
  if (!app?.ConnectCodex) throw new Error(AGENT_DESKTOP_ONLY);
  return app.ConnectCodex(input);
}

export async function startCodexLogin(path: string): Promise<CodexStatus> {
  const app = window.go?.api?.App;
  if (!app?.StartCodexLogin) throw new Error(AGENT_DESKTOP_ONLY);
  return app.StartCodexLogin(path);
}

export async function cancelCodexLogin(): Promise<void> {
  await window.go?.api?.App?.CancelCodexLogin?.();
}

export async function removeCodexConnection(): Promise<AgentResult> {
  return (await window.go?.api?.App?.RemoveCodexConnection?.()) ?? { ok: false, error: AGENT_DESKTOP_ONLY };
}

export const emptyClaudeStatus = (error = ''): ClaudeStatus => ({ installed: false, connected: false, authenticated: false, path: '', version: '', account: '', authMethod: '', model: '', models: [], ...(error ? { error } : {}) });

export async function claudeCodeStatus(path = ''): Promise<ClaudeStatus> {
  const app = window.go?.api?.App;
  if (!app?.ClaudeCodeStatus) return emptyClaudeStatus('Claude Code is only available in the desktop app.');
  return app.ClaudeCodeStatus(path);
}

export async function connectClaudeCode(input: ClaudeConnection): Promise<ClaudeStatus> {
  const app = window.go?.api?.App;
  if (!app?.ConnectClaudeCode) throw new Error(AGENT_DESKTOP_ONLY);
  return app.ConnectClaudeCode(input);
}

export async function removeClaudeCodeConnection(): Promise<AgentResult> {
  return (await window.go?.api?.App?.RemoveClaudeCodeConnection?.()) ?? { ok: false, error: AGENT_DESKTOP_ONLY };
}

export async function signInClaudeCode(path = ''): Promise<AgentResult> {
  const app = window.go?.api?.App;
  if (!app?.SignInClaudeCode) return { ok: false, error: 'Claude Code sign-in is only available in the desktop app.' };
  return app.SignInClaudeCode(path);
}

export async function cancelClaudeCodeSignIn(): Promise<void> {
  await window.go?.api?.App?.CancelRequest?.('claude-code-sign-in');
}

export async function performanceStatus(): Promise<import('./wire').PerformanceSample> {
  const app = window.go?.api?.App;
  if (app?.PerformanceStatus) return app.PerformanceStatus();
  return { sampledAt: Date.now(), intervalMs: 0, mainPid: 0, mainUptimeSeconds: 0, totalCpuPercent: null, totalMemoryBytes: null, processes: [], sensorLimited: true };
}

export async function startPerformanceStream(intervalMs = 1000): Promise<void> {
  await window.go?.api?.App?.StartPerformanceStream?.(intervalMs);
}

export async function stopPerformanceStream(): Promise<void> {
  await window.go?.api?.App?.StopPerformanceStream?.();
}
