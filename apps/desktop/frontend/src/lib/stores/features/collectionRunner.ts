import { cancelHttpRequest, openFileDialog, preflightCollectionRunner, readTextFile, sendGrpcRequest, sendHttpRequest } from '../../backend';
import { environmentValuesAfterChanges, type EnvironmentChanges } from './environments';
import { globalValuesAfterChanges, type GlobalVariableChanges } from './globals';
import type { RunnableHttpOptions, RunnableIteration } from './requestSerialization';
import { clampConcurrency, DEFAULT_RUNNER_CONCURRENCY, forEachWithConcurrency } from '../../concurrency';
import type { GrpcRequest, HttpRequest, HttpResponse, LinkedSecretFailure, RunnerSecretCheck } from '../../backend';
import type { Collection, CollectionRunnerResult, GrpcResponse, RequestType, SavedRequest } from '../../types/models';
import type { RunnerDataRow } from '../../runnerData';
import { refreshLinkedRequestTokens } from './requestExecution';
import { downloadTextFile, requestTabLabel, requestTransportLabel } from '../../utils';
import type { TopView } from '../ui';
import { OAuth2ProfileError } from '../../oauth2Profiles';
import { collectionRunRecord, collectionRunVerdict, summarizeResults, type CollectionRunRecord, type CollectionRunSettings } from '../../collectionRuns';

const REQUEST_CANCELED_ERROR = 'Request canceled';
export const RUNNER_MAX_STEPS_PER_ITERATION = 10000;

type RunnerScriptOutcome = { nextRequest?: string };
type RunnerResponse = EnvironmentChanges & GlobalVariableChanges & { preRequestResult?: RunnerScriptOutcome; testResult?: RunnerScriptOutcome };

export function runnerNextRequest(resp: RunnerResponse | undefined): string | undefined {
  return resp?.testResult?.nextRequest ?? resp?.preRequestResult?.nextRequest;
}

export function runnerNextRequestIndex(requests: Pick<SavedRequest, 'id' | 'name'>[], next: string): number {
  const byId = requests.findIndex(request => request.id === next);
  return byId >= 0 ? byId : requests.findIndex(request => request.name === next);
}

type CollectionRunnerHost = {
  collections: Collection[];
  requests: SavedRequest[];
  activeWorkspaceId: string;
  activeRequestId: string;
  activeEnvironmentId: string;
  topView: TopView;
  collectionImportToast: string;
  collectionRunnerOpen: boolean;
  collectionRunnerCollectionId: string;
  collectionRunnerSelectedRequestIds: Set<string>;
  collectionRunnerDelayMs: number;
  collectionRunnerIncludeTags: string;
  collectionRunnerExcludeTags: string;
  collectionRunnerIterations: number;
  collectionRunnerDataFileName: string;
  collectionRunnerDataRows: RunnerDataRow[];
  collectionRunnerDataError: string;
  collectionRunnerDataLoading: boolean;
  collectionRunnerParallel: boolean;
  collectionRunnerConcurrency: number;
  collectionRunnerTitle: string;
  collectionRunnerRunning: boolean;
  collectionRunnerPreflighting: boolean;
  collectionRunnerPreflightFailures: { requestId: string; name: string; failures: LinkedSecretFailure[] }[];
  collectionRunnerResults: CollectionRunnerResult[];
  collectionLastRuns: Record<string, CollectionRunRecord>;
  collectionRunnerShowingLastRun: boolean;
  persistRequestStore: () => Promise<unknown>;
  showCollectionLastRun: (collectionId: string) => void;
  collectionRunnerStartedAt: number;
  collectionRunnerFinishedAt: number;
  collectionRunnerCancelRequested: boolean;
  collectionRunnerActiveRequestId: string;
  collectionRunnerActiveRequestIds: Set<string>;
  collectionRunnerCollections: Collection[];
  collectionRunnerEffectiveCollectionId: string;
  collectionRunnerSelectableRequests: SavedRequest[];
  collectionRunnerSelectedRequests: SavedRequest[];
  collectionRunnerRunIterations: number;
  activeCollectionId: () => string;
  closeFloatingMenus: () => void;
  normalizeRequestTypeValue: (value: unknown, url?: string) => RequestType;
  savedRequestIsRunnerSkipped: (req: Pick<SavedRequest, 'requestType' | 'url' | 'method' | 'bodyContent'>) => boolean;
  persistActiveRequestNow: (forceDisk?: boolean) => Promise<void>;
  guardWorkspaceWritable: (action?: string) => boolean;
  folderPathMatches: (path?: string[], prefix?: string[]) => boolean;
  headerValidationErrorForRequest: (req: SavedRequest, envValues?: Record<string, string>, iterationData?: Record<string, string>) => string;
  savedRequestToRunnableHttpRequest: (req: SavedRequest, envValues?: Record<string, string>, secretValues?: string[], secretKeys?: string[], requestId?: string, options?: RunnableHttpOptions) => HttpRequest;
  savedRequestToRunnableGrpcRequest: (req: SavedRequest, envValues?: Record<string, string>, secretValues?: string[], secretKeys?: string[], requestId?: string, globals?: Record<string, string>, run?: RunnableIteration) => GrpcRequest;
  activeEnvironmentValues: () => Record<string, string>;
  globalVariableValues: () => Record<string, string>;
  activeSecretEnvironmentValues: () => string[];
  activeSecretEnvironmentKeys: () => string[];
  applyEnvironmentChangesFromResponse: (changes: EnvironmentChanges, environmentId: string) => Promise<void>;
  applyGlobalVariableChangesFromResponse: (changes: GlobalVariableChanges) => Promise<boolean>;
  applyCollectionVariableUpdates: (
    req: Pick<SavedRequest, 'collectionId'>,
    updates: Record<string, string> | undefined,
    removed: string[] | undefined,
  ) => Promise<boolean>;
  refreshCookieJar: (silent?: boolean, persistAfterRefresh?: boolean, workspaceId?: string) => Promise<void>;
  requestsById: Map<string, SavedRequest>;
  askPromptValues: (requests: SavedRequest[]) => Promise<boolean>;
  confirmChangingSend: (requests: SavedRequest[]) => Promise<boolean>;
  ensureValidOAuth2TokenForRequest: (req: SavedRequest, values?: Record<string, string>, iterationData?: Record<string, string>) => Promise<SavedRequest>;
  requestForEditing: (id: string) => SavedRequest | undefined;
  saveTextFile: (name: string, content: string) => Promise<boolean>;
  collectionRunnerDefaultCollectionId: () => string;
  collectionRunnerFilterTokens: (value: string) => string[];
  collectionRunnerRequestTags: (req: SavedRequest) => string[];
  ensureCollectionRunnerCollection: (collectionId?: string) => string;
  openCollectionRunner: (collectionId?: string, selectedRequestIds?: string[]) => void;
  closeCollectionRunnerTab: () => void;
  selectAllCollectionRunnerRequests: () => void;
  clearCollectionRunnerDataFile: () => void;
  stopCollectionRunner: () => void;
  startCollectionRunner: (title: string, requests: SavedRequest[], options?: { delayMs?: number; iterations?: number; parallel?: boolean; concurrency?: number; dataRows?: RunnerDataRow[]; collectionId?: string }) => Promise<void>;
  runnerResultShell: (req: SavedRequest, status?: CollectionRunnerResult['status'], runId?: string, iteration?: number) => CollectionRunnerResult;
  runnerResultFromResponse: (req: SavedRequest, resp: HttpResponse, runId: string, iteration: number) => CollectionRunnerResult;
  runnerResultFromGrpcResponse: (req: SavedRequest, resp: GrpcResponse, runId: string, iteration: number) => CollectionRunnerResult;
  buildCollectionRunnerSummary: () => { total: number; completed: number; passed: number; failed: number; skipped: number; stopped: number; testsPassed: number; testsTotal: number; duration: number; allPassed: boolean };
  updateCollectionRunnerResult: (runId: string, patch: Partial<CollectionRunnerResult>) => void;
  waitForCollectionRunnerDelay: (ms: number) => Promise<void>;
  executeCollectionRunnerRequest: (req: SavedRequest, runId: string, iteration: number, envValues: Record<string, string>, secretValues: string[], secretKeys: string[], dataRow?: RunnerDataRow, context?: RunnerRequestContext) => Promise<RunnerResponse | undefined>;
};

type RunnerRequestContext = { globals?: Record<string, string>; iterationCount?: number; workspaceId?: string };

type RunnerRunSnapshot = { startedAt: number; settings: CollectionRunSettings; dataRows: RunnerDataRow[] };
type RunnerControl = { dataFileRead: number; delayWakers: Set<() => void>; lastRun?: RunnerRunSnapshot };
const runnerControls = new WeakMap<object, RunnerControl>();

function runnerControl(host: object): RunnerControl {
  let control = runnerControls.get(host);
  if (!control) {
    control = { dataFileRead: 0, delayWakers: new Set() };
    runnerControls.set(host, control);
  }
  return control;
}

export function runnerPlanKey(requests: Pick<SavedRequest, 'id' | 'url' | 'method' | 'requestType' | 'name'>[]) {
  return JSON.stringify(requests.map(request => [request.id, requestTransportLabel(request as SavedRequest), request.url]));
}

const runnerResultIndexes = new WeakMap<CollectionRunnerResult[], Map<string, number>>();

function runnerResultIndex(results: CollectionRunnerResult[], runId: string): number {
  let indexes = runnerResultIndexes.get(results);
  if (!indexes) {
    indexes = new Map(results.map((result, index) => [result.runId, index]));
    runnerResultIndexes.set(results, indexes);
  }
  const index = indexes.get(runId);
  if (index !== undefined && results[index]?.runId === runId) return index;
  return results.findIndex(result => result.runId === runId);
}

function spliceRunnerResults(results: CollectionRunnerResult[], start: number, deleteCount: number, items: CollectionRunnerResult[]) {
  const removed = results.splice(start, deleteCount, ...items);
  const indexes = runnerResultIndexes.get(results);
  if (!indexes) return;
  for (const result of removed) indexes.delete(result.runId);
  for (let index = start; index < results.length; index += 1) indexes.set(results[index].runId, index);
}

function runnerPlanLocked(host: Pick<CollectionRunnerHost, 'collectionRunnerRunning' | 'collectionRunnerPreflighting'>) {
  return host.collectionRunnerRunning || host.collectionRunnerPreflighting;
}

export const collectionRunnerFeature = {
  collectionRunnerDefaultCollectionId(this: CollectionRunnerHost) {
    return this.activeCollectionId() || this.collectionRunnerCollections[0]?.id || '';
  },
  collectionRunnerFilterTokens(this: CollectionRunnerHost, value: string) {
    return value.split(',').map(token => token.trim().toLowerCase()).filter(Boolean);
  },
  collectionRunnerRequestTags(this: CollectionRunnerHost, req: SavedRequest) {
    const tags = [
      ...req.folderPath,
      requestTransportLabel(req),
      this.normalizeRequestTypeValue(req.requestType, req.url),
    ];
    return [...new Set(tags.map(tag => tag.trim()).filter(Boolean))];
  },
  collectionRunnerRequestMatchesFilters(this: CollectionRunnerHost, req: SavedRequest) {
    const searchable = [
      requestTabLabel(req),
      req.url,
      req.collection,
      ...this.collectionRunnerRequestTags(req),
    ].join(' ').toLowerCase();
    const include = this.collectionRunnerFilterTokens(this.collectionRunnerIncludeTags);
    const exclude = this.collectionRunnerFilterTokens(this.collectionRunnerExcludeTags);
    return (!include.length || include.some(token => searchable.includes(token)))
      && (!exclude.length || exclude.every(token => !searchable.includes(token)));
  },
  ensureCollectionRunnerCollection(this: CollectionRunnerHost, collectionId = '') {
    const nextCollectionId = collectionId || this.collectionRunnerEffectiveCollectionId || this.collectionRunnerDefaultCollectionId();
    this.collectionRunnerCollectionId = nextCollectionId;
    return nextCollectionId;
  },
  openCollectionRunner(this: CollectionRunnerHost, collectionId = '', selectedRequestIds?: string[]) {
    this.closeFloatingMenus();
    if (this.topView !== 'runner') void this.persistActiveRequestNow();
    const previousCollectionId = this.collectionRunnerCollectionId;
    const nextCollectionId = this.ensureCollectionRunnerCollection(collectionId);
    const collectionChanged = previousCollectionId !== nextCollectionId;
    this.collectionRunnerOpen = true;
    this.topView = 'runner';
    this.collectionRunnerTitle = this.collections.find(collection => collection.id === nextCollectionId)?.name || 'Collection runner';
    if (!this.collectionRunnerRunning && (collectionChanged || !this.collectionRunnerResults.length)) this.showCollectionLastRun(nextCollectionId);
    if (selectedRequestIds) {
      const allowedIds = new Set(this.collectionRunnerSelectableRequests.map(request => request.id));
      this.collectionRunnerSelectedRequestIds = new Set(selectedRequestIds.filter(id => allowedIds.has(id)));
    } else if (collectionChanged || !this.collectionRunnerSelectedRequestIds.size) {
      this.selectAllCollectionRunnerRequests();
    }
  },
  closeCollectionRunnerTab(this: CollectionRunnerHost) {
    if (this.collectionRunnerRunning || this.collectionRunnerPreflighting) this.stopCollectionRunner();
    this.collectionRunnerOpen = false;
    if (this.topView === 'runner') {
      if (this.activeRequestId) this.topView = 'request';
      else this.topView = 'overview';
    }
  },
  setCollectionRunnerCollection(this: CollectionRunnerHost, collectionId: string) {
    if (runnerPlanLocked(this)) return;
    this.collectionRunnerCollectionId = collectionId;
    this.collectionRunnerTitle = this.collections.find(collection => collection.id === collectionId)?.name || 'Collection runner';
    this.collectionRunnerSelectedRequestIds = new Set();
    this.showCollectionLastRun(collectionId);
    this.selectAllCollectionRunnerRequests();
  },
  showCollectionLastRun(this: CollectionRunnerHost, collectionId: string) {
    if (this.collectionRunnerRunning) return;
    const record = this.collectionLastRuns[collectionId];
    this.collectionRunnerResults = record ? record.results.map(result => ({ ...result })) : [];
    this.collectionRunnerStartedAt = record?.startedAt ?? 0;
    this.collectionRunnerFinishedAt = record?.finishedAt ?? 0;
    this.collectionRunnerShowingLastRun = Boolean(record);
  },
  setCollectionRunnerDelayMs(this: CollectionRunnerHost, value: string | number) {
    if (runnerPlanLocked(this)) return;
    this.collectionRunnerDelayMs = Math.max(0, Math.floor(Number(value) || 0));
  },
  setCollectionRunnerIterations(this: CollectionRunnerHost, value: string | number) {
    if (runnerPlanLocked(this)) return;
    this.collectionRunnerIterations = Math.max(1, Math.floor(Number(value) || 1));
  },
  async selectCollectionRunnerDataFile(this: CollectionRunnerHost) {
    if (runnerPlanLocked(this)) return;
    const path = await openFileDialog('Select runner data file');
    if (!path || runnerPlanLocked(this)) return;
    const control = runnerControl(this);
    const read = ++control.dataFileRead;
    this.collectionRunnerDataLoading = true;
    try {
      const text = await readTextFile(path);
      const { parseRunnerDataFile } = await import('../../runnerData');
      const rows = parseRunnerDataFile(text, path);
      if (read !== control.dataFileRead) return;
      this.collectionRunnerDataFileName = path.split(/[\\/]/).pop() || 'runner-data';
      this.collectionRunnerDataRows = rows;
      this.collectionRunnerDataError = rows.length ? '' : 'Runner data file has no rows.';
    } catch (error) {
      if (read !== control.dataFileRead) return;
      this.collectionRunnerDataRows = [];
      this.collectionRunnerDataFileName = '';
      this.collectionRunnerDataError = error instanceof Error ? error.message : String(error);
    } finally {
      if (read === control.dataFileRead) this.collectionRunnerDataLoading = false;
    }
  },
  clearCollectionRunnerDataFile(this: CollectionRunnerHost) {
    if (runnerPlanLocked(this)) return;
    runnerControl(this).dataFileRead += 1;
    this.collectionRunnerDataLoading = false;
    this.collectionRunnerDataFileName = '';
    this.collectionRunnerDataRows = [];
    this.collectionRunnerDataError = '';
  },
  setCollectionRunnerIncludeTags(this: CollectionRunnerHost, value: string) {
    if (runnerPlanLocked(this)) return;
    this.collectionRunnerIncludeTags = value;
  },
  setCollectionRunnerExcludeTags(this: CollectionRunnerHost, value: string) {
    if (runnerPlanLocked(this)) return;
    this.collectionRunnerExcludeTags = value;
  },
  setCollectionRunnerParallel(this: CollectionRunnerHost, value: boolean) {
    if (runnerPlanLocked(this)) return;
    this.collectionRunnerParallel = value;
  },
  setCollectionRunnerConcurrency(this: CollectionRunnerHost, value: string | number) {
    if (runnerPlanLocked(this)) return;
    this.collectionRunnerConcurrency = clampConcurrency(value);
  },
  selectAllCollectionRunnerRequests(this: CollectionRunnerHost) {
    if (runnerPlanLocked(this)) return;
    this.collectionRunnerSelectedRequestIds = new Set(this.collectionRunnerSelectableRequests.map(request => request.id));
  },
  deselectAllCollectionRunnerRequests(this: CollectionRunnerHost) {
    if (runnerPlanLocked(this)) return;
    this.collectionRunnerSelectedRequestIds = new Set();
  },
  toggleCollectionRunnerRequest(this: CollectionRunnerHost, requestId: string) {
    if (runnerPlanLocked(this)) return;
    const next = new Set(this.collectionRunnerSelectedRequestIds);
    if (next.has(requestId)) next.delete(requestId);
    else next.add(requestId);
    this.collectionRunnerSelectedRequestIds = next;
  },
  setCollectionRunnerRequestsSelected(this: CollectionRunnerHost, requestIds: string[], selected: boolean) {
    if (runnerPlanLocked(this)) return;
    const next = new Set(this.collectionRunnerSelectedRequestIds);
    for (const id of requestIds) {
      if (selected) next.add(id);
      else next.delete(id);
    }
    this.collectionRunnerSelectedRequestIds = next;
  },
  selectFailedCollectionRunnerRequests(this: CollectionRunnerHost) {
    if (runnerPlanLocked(this)) return;
    const failed = new Set(this.collectionRunnerResults.filter(result => result.status === 'failed' || result.status === 'error').map(result => result.requestId));
    this.collectionRunnerSelectedRequestIds = new Set(this.collectionRunnerSelectableRequests.filter(request => failed.has(request.id)).map(request => request.id));
  },
  resetCollectionRunner(this: CollectionRunnerHost) {
    if (runnerPlanLocked(this)) return;
    this.collectionRunnerDelayMs = 0;
    this.collectionRunnerIncludeTags = '';
    this.collectionRunnerExcludeTags = '';
    this.collectionRunnerIterations = 1;
    this.clearCollectionRunnerDataFile();
    this.collectionRunnerParallel = false;
    this.collectionRunnerConcurrency = DEFAULT_RUNNER_CONCURRENCY;
    this.collectionRunnerResults = [];
    this.collectionRunnerShowingLastRun = false;
    this.selectAllCollectionRunnerRequests();
  },
  async startCollectionRunnerFromSelection(this: CollectionRunnerHost) {
    if (runnerPlanLocked(this)) return;
    if (this.collectionRunnerDataLoading) return;
    if (this.collectionRunnerDataError) {
      this.collectionImportToast = 'Fix or remove the runner data file before running';
      setTimeout(() => (this.collectionImportToast = ''), 3200);
      return;
    }
    const shownPlan = runnerPlanKey(this.collectionRunnerSelectedRequests);
    this.openCollectionRunner(this.collectionRunnerEffectiveCollectionId);
    await this.persistActiveRequestNow();
    if (runnerPlanKey(this.collectionRunnerSelectedRequests) !== shownPlan) {
      this.collectionImportToast = 'The requests changed. Check the list and press Run again.';
      setTimeout(() => (this.collectionImportToast = ''), 3200);
      return;
    }
    await this.startCollectionRunner(
      this.collections.find(collection => collection.id === this.collectionRunnerEffectiveCollectionId)?.name || 'Collection runner',
      this.collectionRunnerSelectedRequests,
      {
        delayMs: this.collectionRunnerDelayMs,
        iterations: this.collectionRunnerRunIterations,
        dataRows: this.collectionRunnerDataRows,
        parallel: this.collectionRunnerParallel,
        concurrency: this.collectionRunnerConcurrency,
        collectionId: this.collectionRunnerEffectiveCollectionId,
      },
    );
  },
  runnerResultShell(this: CollectionRunnerHost, req: SavedRequest, status: CollectionRunnerResult['status'] = 'queued', runId = req.id, iteration = 1): CollectionRunnerResult {
    return {
      runId,
      requestId: req.id,
      iteration,
      name: requestTabLabel(req),
      method: requestTransportLabel(req),
      url: req.url,
      status,
      statusCode: 0,
      duration: 0,
      testsPassed: 0,
      testsTotal: 0,
      error: '',
      tests: [],
    };
  },
  runnerResultFromResponse(this: CollectionRunnerHost, req: SavedRequest, resp: HttpResponse, runId: string, iteration: number): CollectionRunnerResult {
    const tests = [...(resp.preRequestResult?.tests ?? []), ...(resp.testResult?.tests ?? [])];
    const testsPassed = tests.filter(test => test.passed).length;
    const testsTotal = tests.length;
    const scriptError = resp.preRequestResult?.error || resp.testResult?.error || '';
    const testFailed = testsTotal > 0 && testsPassed !== testsTotal;
    const statusExpected = Boolean(resp.testResult?.tests?.length) && !testFailed;
    const error = resp.error || scriptError || (resp.statusCode >= 400 && !statusExpected ? resp.status : '');
    if (resp.skipped) {
      return {
        ...this.runnerResultShell(req, 'skipped', runId, iteration),
        error: '',
      };
    }
    return {
      ...this.runnerResultShell(req, 'queued', runId, iteration),
      status: error || testFailed ? 'failed' : 'passed',
      statusCode: resp.statusCode,
      duration: resp.duration,
      testsPassed,
      testsTotal,
      error,
      tests: tests.map(test => ({ name: test.name, passed: test.passed, error: test.error })),
    };
  },
  runnerResultFromGrpcResponse(this: CollectionRunnerHost, req: SavedRequest, resp: GrpcResponse, runId: string, iteration: number): CollectionRunnerResult {
    const tests = [...(resp.preRequestResult?.tests ?? []), ...(resp.testResult?.tests ?? [])];
    const testsPassed = tests.filter(test => test.passed).length;
    const testsTotal = tests.length;
    const scriptError = resp.preRequestResult?.error || resp.testResult?.error || '';
    const testFailed = testsTotal > 0 && testsPassed !== testsTotal;
    const grpcError = resp.grpcCode && resp.grpcCode !== 'OK' ? `gRPC ${resp.grpcCode}${resp.grpcMessage ? `: ${resp.grpcMessage}` : ''}` : '';
    const error = resp.error || scriptError || grpcError;
    if (resp.skipped) return { ...this.runnerResultShell(req, 'skipped', runId, iteration), error: '' };
    return {
      ...this.runnerResultShell(req, 'queued', runId, iteration),
      status: error || testFailed ? 'failed' : 'passed',
      statusCode: resp.grpcCode === 'OK' ? 200 : 0,
      duration: resp.duration,
      testsPassed,
      testsTotal,
      error,
      tests: tests.map(test => ({ name: test.name, passed: test.passed, error: test.error })),
    };
  },
  buildCollectionRunnerSummary(this: CollectionRunnerHost) {
    const record = this.collectionRunnerShowingLastRun ? this.collectionLastRuns[this.collectionRunnerCollectionId] : undefined;
    if (record) {
      return {
        ...record.summary,
        completed: record.summary.total,
        duration: record.finishedAt - record.startedAt,
        allPassed: collectionRunVerdict(record.summary) === 'passed',
      };
    }
    const results = this.collectionRunnerResults;
    const completed = results.filter(result => ['passed', 'failed', 'error', 'skipped'].includes(result.status)).length;
    const tally = summarizeResults(results.filter(result => result.status !== 'queued' && result.status !== 'running'));
    const summary = { ...tally, total: results.length, skipped: results.filter(result => result.status === 'skipped').length };
    const duration = (this.collectionRunnerFinishedAt || Date.now()) - this.collectionRunnerStartedAt;
    return { ...summary, completed, duration: this.collectionRunnerStartedAt ? duration : 0, allPassed: completed === results.length && collectionRunVerdict(summary) === 'passed' };
  },
  updateCollectionRunnerResult(this: CollectionRunnerHost, runId: string, patch: Partial<CollectionRunnerResult>) {
    const results = this.collectionRunnerResults;
    const index = runnerResultIndex(results, runId);
    if (index < 0) return;
    results[index] = { ...results[index], ...patch };
  },
  async downloadCollectionRunnerReport(this: CollectionRunnerHost) {
    if (!this.collectionRunnerResults.length) return;
    const generatedAt = new Date();
    const { buildCollectionRunnerReportHtml, collectionRunnerReportFileName } = await import('../../runnerReport');
    const lastRun = runnerControl(this).lastRun;
    const live = lastRun && lastRun.startedAt === this.collectionRunnerStartedAt ? lastRun : undefined;
    const record = this.collectionRunnerShowingLastRun ? this.collectionLastRuns[this.collectionRunnerCollectionId] : undefined;
    const settings = live?.settings ?? (record?.startedAt === this.collectionRunnerStartedAt ? record.settings : undefined);
    const html = buildCollectionRunnerReportHtml({
      title: this.collectionRunnerTitle || 'Collection runner',
      generatedAt,
      summary: this.buildCollectionRunnerSummary(),
      results: this.collectionRunnerResults,
      iterations: settings?.iterations ?? Math.max(1, ...this.collectionRunnerResults.map(result => result.iteration)),
      delayMs: settings?.delayMs ?? 0,
      parallel: settings?.parallel ?? false,
      concurrency: settings?.concurrency,
      includeTags: settings?.includeTags ?? '',
      excludeTags: settings?.excludeTags ?? '',
      dataFileName: settings?.dataFileName ?? '',
      dataRows: live?.dataRows ?? [],
      settingsKnown: Boolean(settings),
      dataRowsKept: Boolean(live),
    });
    const fileName = collectionRunnerReportFileName(this.collectionRunnerTitle || 'collection-runner', generatedAt);
    try {
      if (!(await this.saveTextFile(fileName, html))) return;
      this.collectionImportToast = 'Downloaded runner report';
    } catch {
      downloadTextFile(fileName, html);
      this.collectionImportToast = 'Downloaded runner report';
    } finally {
      setTimeout(() => (this.collectionImportToast = ''), 2200);
    }
  },
  async runCollection(this: CollectionRunnerHost, collectionId: string) {
    if (!this.guardWorkspaceWritable('Running collections')) return;
    this.closeFloatingMenus();
    await this.persistActiveRequestNow();
    this.openCollectionRunner(collectionId);
  },
  async runFolder(this: CollectionRunnerHost, collectionId: string, folderPath: string[]) {
    if (!this.guardWorkspaceWritable('Running folders')) return;
    this.closeFloatingMenus();
    await this.persistActiveRequestNow();
    const collection = this.collections.find(candidate => candidate.id === collectionId);
    if (!collection) return;
    const requests = this.requests.filter(request => !request.isDraft && request.collectionId === collectionId && this.folderPathMatches(request.folderPath ?? [], folderPath));
    this.openCollectionRunner(collectionId, requests.map(request => request.id));
    this.collectionRunnerTitle = `${collection.name} / ${folderPath.join(' / ')}`;
  },
  waitForCollectionRunnerDelay(this: CollectionRunnerHost, ms: number) {
    const wakers = runnerControl(this).delayWakers;
    return new Promise<void>(resolve => {
      const wake = () => {
        clearTimeout(timer);
        wakers.delete(wake);
        resolve();
      };
      const timer = setTimeout(wake, ms);
      wakers.add(wake);
      if (this.collectionRunnerCancelRequested) wake();
    });
  },
  async executeCollectionRunnerRequest(
    this: CollectionRunnerHost,
    req: SavedRequest,
    runId: string,
    iteration: number,
    envValues: Record<string, string>,
    secretValues: string[],
    secretKeys: string[],
    dataRow: RunnerDataRow = {},
    context: RunnerRequestContext = {},
  ) {
    if (this.collectionRunnerCancelRequested) {
      this.updateCollectionRunnerResult(runId, { status: 'skipped', stopped: true });
      return;
    }
    this.updateCollectionRunnerResult(runId, { status: 'running' });
    const runnerRequestId = `runner-${runId}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    this.collectionRunnerActiveRequestId = runnerRequestId;
    this.collectionRunnerActiveRequestIds.add(runnerRequestId);
    try {
      req = { ...req, auth: this.requestForEditing(req.id)?.auth ?? req.auth };
      const iterationRun: RunnableIteration = {
        iterationData: Object.keys(dataRow).length ? { ...dataRow } : undefined,
        iteration,
        iterationCount: context.iterationCount,
      };
      try { req = await this.ensureValidOAuth2TokenForRequest(req, envValues, dataRow); } catch (error) {
        if (error instanceof OAuth2ProfileError) {
          this.updateCollectionRunnerResult(runId, { status: 'error', error: error.message });
          return;
        }
      }
      if (this.collectionRunnerCancelRequested) {
        this.updateCollectionRunnerResult(runId, { status: 'skipped', error: '', stopped: true });
        return;
      }
      if (this.normalizeRequestTypeValue(req.requestType, req.url) === 'grpc') {
        if (!(req.grpcMethod ?? '').trim()) {
          this.updateCollectionRunnerResult(runId, { status: 'error', error: 'Select a gRPC method before running this request' });
          return;
        }
        const resp = await sendGrpcRequest(this.savedRequestToRunnableGrpcRequest(req, envValues, secretValues, secretKeys, runnerRequestId, context.globals, iterationRun));
        if (this.collectionRunnerCancelRequested && resp.error === REQUEST_CANCELED_ERROR) {
          this.updateCollectionRunnerResult(runId, { status: 'skipped', error: '', stopped: true });
        } else {
          this.updateCollectionRunnerResult(runId, this.runnerResultFromGrpcResponse(req, resp, runId, iteration));
          try {
            await this.applyCollectionVariableUpdates(req, resp.collectionVariableUpdates, resp.collectionVariablesRemoved);
          } catch {}
        }
        return resp;
      } else {
        const headerError = this.headerValidationErrorForRequest(req, envValues, dataRow);
        if (headerError) {
          this.updateCollectionRunnerResult(runId, { status: 'error', error: headerError });
          return;
        }
        const serialized = this.savedRequestToRunnableHttpRequest(req, envValues, secretValues, secretKeys, runnerRequestId, {
          deferTemplates: true,
          globals: context.globals,
          workspaceId: context.workspaceId,
          ...iterationRun,
        });
        await refreshLinkedRequestTokens(this, serialized);
        const resp = await sendHttpRequest(serialized);
        if (this.collectionRunnerCancelRequested && resp.error === REQUEST_CANCELED_ERROR) {
          this.updateCollectionRunnerResult(runId, { status: 'skipped', error: '', stopped: true });
        } else {
          this.updateCollectionRunnerResult(runId, this.runnerResultFromResponse(req, resp, runId, iteration));
          try {
            await this.applyCollectionVariableUpdates(req, resp.collectionVariableUpdates, resp.collectionVariablesRemoved);
          } catch {}
        }
        return resp;
      }
    } catch (error) {
      this.updateCollectionRunnerResult(runId, { status: 'error', error: error instanceof Error ? error.message : String(error) });
    } finally {
      this.collectionRunnerActiveRequestIds.delete(runnerRequestId);
      if (this.collectionRunnerActiveRequestId === runnerRequestId) this.collectionRunnerActiveRequestId = '';
    }
  },
  async startCollectionRunner(this: CollectionRunnerHost, title: string, requests: SavedRequest[], options: { delayMs?: number; iterations?: number; parallel?: boolean; concurrency?: number; dataRows?: RunnerDataRow[]; collectionId?: string } = {}) {
    if (this.collectionRunnerRunning || this.collectionRunnerPreflighting) return;
    if (!requests.length) {
      this.collectionImportToast = 'No requests to run';
      setTimeout(() => (this.collectionImportToast = ''), 2200);
      return;
    }
    const runnableRequests = requests.filter(request => !this.savedRequestIsRunnerSkipped(request));
    const skippedRealtimeRequests = requests.filter(request => this.savedRequestIsRunnerSkipped(request));
    if (!runnableRequests.length) {
      this.collectionImportToast = 'No runnable requests to run. Realtime, MQTT, GraphQL subscription, MCP and AI requests are skipped.';
      setTimeout(() => (this.collectionImportToast = ''), 3200);
      return;
    }
    if (!await this.askPromptValues(runnableRequests) || !await this.confirmChangingSend(runnableRequests)) return;
    const dataRows = options.dataRows ?? [];
    const iterations = Math.max(1, dataRows.length || Math.floor(Number(options.iterations) || 1));
    const delayMs = Math.max(0, Math.floor(Number(options.delayMs) || 0));
    const runs = Array.from({ length: iterations }, (_, iterationIndex) => runnableRequests.map((request, requestIndex) => ({
      request,
      iteration: iterationIndex + 1,
      runId: `${request.id}:${iterationIndex + 1}:${requestIndex}`,
    }))).flat();
    const workspaceId = this.activeWorkspaceId;
    const environmentId = this.activeEnvironmentId;
    const collectionId = this.collectionRunnerCollectionId;
    const topView = this.topView;
    const initialEnvValues = this.activeEnvironmentValues();
    const initialGlobals = this.globalVariableValues();
    const secretValues = this.activeSecretEnvironmentValues();
    const secretKeys = this.activeSecretEnvironmentKeys();
    const preflightRunById = new Map<string, (typeof runs)[number]>();
    const preflightByKey = new Map<string, RunnerSecretCheck>();
    runs.forEach(run => {
      const dataRow = dataRows[run.iteration - 1] ?? {};
      const key = `${run.request.id}:${dataRows.length ? JSON.stringify(dataRow) : 'default'}`;
      if (preflightByKey.has(key)) return;
      const requestId = `preflight-${preflightByKey.size}`;
      preflightRunById.set(requestId, run);
      const iterationRun: RunnableIteration = {
        iterationData: Object.keys(dataRow).length ? { ...dataRow } : undefined,
        iteration: run.iteration,
        iterationCount: iterations,
      };
      const request = { ...run.request, auth: this.requestForEditing(run.request.id)?.auth ?? run.request.auth };
      if (this.normalizeRequestTypeValue(request.requestType, request.url) === 'grpc') {
        preflightByKey.set(key, { requestId, grpc: this.savedRequestToRunnableGrpcRequest(request, initialEnvValues, secretValues, secretKeys, requestId, initialGlobals, iterationRun) });
        return;
      }
      preflightByKey.set(key, { requestId, http: this.savedRequestToRunnableHttpRequest(request, initialEnvValues, secretValues, secretKeys, requestId, {
        deferTemplates: true,
        globals: initialGlobals,
        workspaceId,
        ...iterationRun,
      }) });
    });
    const preflightRequests = [...preflightByKey.values()];
    this.collectionRunnerCancelRequested = false;
    this.collectionRunnerPreflightFailures = [];
    this.collectionRunnerPreflighting = true;
    try {
      const preflightResults = await preflightCollectionRunner(workspaceId, preflightRequests);
      if (this.collectionRunnerCancelRequested || this.activeWorkspaceId !== workspaceId || this.activeEnvironmentId !== environmentId || this.collectionRunnerCollectionId !== collectionId || this.topView !== topView) return;
      const failures = preflightResults
        .filter(result => result.failures.length)
        .map(result => {
          const run = preflightRunById.get(result.requestId);
          return { requestId: run?.request.id ?? result.requestId, name: run ? requestTabLabel(run.request) : result.requestId, failures: result.failures };
        });
      if (failures.length) {
        this.collectionRunnerPreflightFailures = failures;
        return;
      }
    } catch (error) {
      if (this.collectionRunnerCancelRequested) return;
      if (this.activeWorkspaceId !== workspaceId || this.activeEnvironmentId !== environmentId || this.collectionRunnerCollectionId !== collectionId || this.topView !== topView) return;
      this.collectionRunnerPreflightFailures = [{ requestId: '', name: 'Preflight', failures: [{ provider: '', path: '', kind: 'preflight-error', message: error instanceof Error ? error.message : String(error) }] }];
      return;
    } finally {
      this.collectionRunnerPreflighting = false;
    }
    if (this.collectionRunnerCancelRequested) return;
    this.collectionRunnerOpen = true;
    this.topView = 'runner';
    this.collectionRunnerTitle = title;
    this.collectionRunnerResults = runs.map(run => this.runnerResultShell(run.request, 'queued', run.runId, run.iteration));
    this.collectionRunnerStartedAt = Date.now();
    const runSettings: CollectionRunSettings = {
      iterations,
      delayMs,
      parallel: Boolean(options.parallel),
      concurrency: clampConcurrency(options.concurrency ?? this.collectionRunnerConcurrency),
      includeTags: this.collectionRunnerIncludeTags,
      excludeTags: this.collectionRunnerExcludeTags,
      dataFileName: dataRows.length ? this.collectionRunnerDataFileName : '',
    };
    runnerControl(this).lastRun = { startedAt: this.collectionRunnerStartedAt, settings: runSettings, dataRows: dataRows.map(row => ({ ...row })) };
    this.collectionRunnerFinishedAt = 0;
    this.collectionRunnerShowingLastRun = false;
    this.collectionRunnerRunning = true;
    this.collectionRunnerCancelRequested = false;
    this.collectionRunnerActiveRequestId = '';
    this.collectionRunnerActiveRequestIds = new Set();
    let envValues = initialEnvValues;
    let globals = initialGlobals;
    let ignoredNextRequest = false;
    const executeRun = async (run: (typeof runs)[number]) => {
      const changes = await this.executeCollectionRunnerRequest(run.request, run.runId, run.iteration, envValues, secretValues, secretKeys, dataRows[run.iteration - 1] ?? {}, { globals, iterationCount: iterations, workspaceId });
      if (changes) {
        envValues = environmentValuesAfterChanges(envValues, changes);
        globals = globalValuesAfterChanges(globals, changes);
        try { await this.applyEnvironmentChangesFromResponse(changes, environmentId); } catch {}
        try { await this.applyGlobalVariableChangesFromResponse(changes); } catch {}
      }
      return runnerNextRequest(changes);
    };
    const failRun = (runId: string, problem: string) => {
      const current = this.collectionRunnerResults[runnerResultIndex(this.collectionRunnerResults, runId)];
      this.updateCollectionRunnerResult(runId, { status: 'failed', error: current?.error ? `${current.error}; ${problem}` : problem });
    };
    const stepsByIteration = new Map<number, number>();
    const stepLimit = Math.max(RUNNER_MAX_STEPS_PER_ITERATION, runnableRequests.length);
    const limitError = `setNextRequest: stopped the iteration after ${stepLimit} requests`;
    const followNextRequest = (index: number, next: string) => {
      const run = runs[index];
      let end = index + 1;
      while (end < runs.length && runs[end].iteration === run.iteration) end += 1;
      let inserted: typeof runs = [];
      if (next !== '') {
        const target = runnerNextRequestIndex(runnableRequests, next);
        const steps = stepsByIteration.get(run.iteration) ?? 0;
        if (target < 0) failRun(run.runId, `setNextRequest: no request named "${next}" in this run`);
        else if (steps >= stepLimit) failRun(run.runId, limitError);
        else inserted = runnableRequests.slice(target).map((request, offset) => ({
          request,
          iteration: run.iteration,
          runId: `${request.id}:${run.iteration}:${target + offset}:${steps}`,
        }));
      }
      const at = runnerResultIndex(this.collectionRunnerResults, run.runId) + 1;
      runs.splice(index + 1, end - index - 1, ...inserted);
      spliceRunnerResults(this.collectionRunnerResults, at, end - index - 1, inserted.map(item => this.runnerResultShell(item.request, 'queued', item.runId, item.iteration)));
    };
    if (skippedRealtimeRequests.length) {
      this.collectionImportToast = `Skipped ${skippedRealtimeRequests.length} request${skippedRealtimeRequests.length === 1 ? '' : 's'} that can't run here`;
      setTimeout(() => (this.collectionImportToast = ''), 3200);
    }
    if (options.parallel) {
      const concurrency = clampConcurrency(options.concurrency ?? this.collectionRunnerConcurrency);
      for (let iteration = 1; iteration <= iterations; iteration += 1) {
        const batch = runs.filter(run => run.iteration === iteration);
        if (this.collectionRunnerCancelRequested) {
          for (const run of batch) this.updateCollectionRunnerResult(run.runId, { status: 'skipped', stopped: true });
          continue;
        }
        await forEachWithConcurrency(batch, concurrency, async run => {
          if ((await executeRun(run)) !== undefined) ignoredNextRequest = true;
        });
        if (delayMs > 0 && iteration < iterations && !this.collectionRunnerCancelRequested) {
          await this.waitForCollectionRunnerDelay(delayMs);
        }
      }
    } else {
      for (let index = 0; index < runs.length; index += 1) {
        const run = runs[index];
        if (this.collectionRunnerCancelRequested) {
          this.updateCollectionRunnerResult(run.runId, { status: 'skipped', stopped: true });
          continue;
        }
        if (delayMs > 0 && index > 0) {
          await this.waitForCollectionRunnerDelay(delayMs);
          if (this.collectionRunnerCancelRequested) {
            this.updateCollectionRunnerResult(run.runId, { status: 'skipped', stopped: true });
            continue;
          }
        }
        const steps = (stepsByIteration.get(run.iteration) ?? 0) + 1;
        stepsByIteration.set(run.iteration, steps);
        const next = await executeRun(run);
        if (this.collectionRunnerCancelRequested) continue;
        if (next !== undefined) followNextRequest(index, next);
        else if (steps >= stepLimit && runs[index + 1]?.iteration === run.iteration) {
          failRun(run.runId, limitError);
          followNextRequest(index, '');
        }
      }
    }
    if (ignoredNextRequest) {
      this.collectionImportToast = 'setNextRequest is ignored when requests run in parallel';
      setTimeout(() => (this.collectionImportToast = ''), 3200);
    }
    this.collectionRunnerFinishedAt = Date.now();
    this.collectionRunnerRunning = false;
    void this.refreshCookieJar(true, true, workspaceId);
    const record = options.collectionId
      ? collectionRunRecord(options.collectionId, title, this.collectionRunnerStartedAt, this.collectionRunnerFinishedAt, this.collectionRunnerResults, runSettings)
      : null;
    if (record) {
      this.collectionLastRuns = { ...this.collectionLastRuns, [record.collectionId]: record };
      try { await this.persistRequestStore(); } catch {}
    }
  },
  stopCollectionRunner(this: CollectionRunnerHost) {
    this.collectionRunnerCancelRequested = true;
    for (const wake of [...runnerControl(this).delayWakers]) wake();
    if (this.collectionRunnerPreflighting) return;
    for (const requestId of this.collectionRunnerActiveRequestIds) void cancelHttpRequest(requestId);
    if (this.collectionRunnerActiveRequestId) void cancelHttpRequest(this.collectionRunnerActiveRequestId);
  },
  closeCollectionRunner(this: CollectionRunnerHost) {
    this.closeCollectionRunnerTab();
  },
};
