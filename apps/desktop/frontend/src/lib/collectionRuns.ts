import type { CollectionRunnerResult, CollectionRunnerStatus } from './types/models';

export const LAST_RUN_RESULT_LIMIT = 500;

export type CollectionRunSettings = {
  iterations: number;
  delayMs: number;
  parallel: boolean;
  concurrency: number;
  includeTags: string;
  excludeTags: string;
  dataFileName: string;
};

export type CollectionRunRecord = {
  collectionId: string;
  title: string;
  startedAt: number;
  finishedAt: number;
  summary: CollectionRunSummary;
  results: CollectionRunnerResult[];
  settings?: CollectionRunSettings;
};

export type CollectionRunTally = { total: number; passed: number; failed: number; skipped: number };
export type CollectionRunSummary = CollectionRunTally & { testsPassed: number; testsTotal: number; stopped: number };
export type CollectionRunVerdict = 'running' | 'passed' | 'failed' | 'stopped' | 'completed';

export function collectionRunVerdict(summary: Pick<CollectionRunSummary, 'total' | 'passed' | 'failed'> & { stopped?: number }, running = false): CollectionRunVerdict {
  if (running) return 'running';
  if (summary.failed > 0) return 'failed';
  if ((summary.stopped ?? 0) > 0) return 'stopped';
  if (summary.passed > 0) return 'passed';
  return summary.total > 0 ? 'completed' : 'stopped';
}

export const COLLECTION_RUN_VERDICT_LABELS: Record<CollectionRunVerdict, string> = {
  running: 'Running',
  passed: 'Passed',
  failed: 'Failed',
  stopped: 'Stopped',
  completed: 'Completed',
};

const FINISHED_STATUSES: CollectionRunnerStatus[] = ['passed', 'failed', 'error', 'skipped'];
const STATUSES: CollectionRunnerStatus[] = ['queued', 'running', ...FINISHED_STATUSES];

function limitedResults(results: CollectionRunnerResult[]): CollectionRunnerResult[] {
  const indexes = new Set<number>();
  for (let index = 0; index < results.length && indexes.size < LAST_RUN_RESULT_LIMIT; index += 1) {
    if (results[index].status === 'failed' || results[index].status === 'error') indexes.add(index);
  }
  for (let index = 0; index < results.length && indexes.size < LAST_RUN_RESULT_LIMIT; index += 1) indexes.add(index);
  return results.filter((_, index) => indexes.has(index));
}

export function collectionRunRecord(collectionId: string, title: string, startedAt: number, finishedAt: number, results: CollectionRunnerResult[], settings?: CollectionRunSettings): CollectionRunRecord | null {
  if (!collectionId || !results.some(result => result.status !== 'skipped')) return null;
  const finished = results.map(result => (FINISHED_STATUSES.includes(result.status) ? result : { ...result, status: 'skipped' as const, stopped: true }));
  return {
    collectionId,
    title,
    startedAt,
    finishedAt,
    summary: summarizeResults(finished),
    results: limitedResults(finished).map(result => ({
      ...result,
      tests: result.tests?.map(test => ({ ...test })),
    })),
    ...(settings ? { settings: { ...settings } } : {}),
  };
}

export function summarizeResults(results: CollectionRunnerResult[]): CollectionRunSummary {
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  let stopped = 0;
  let testsPassed = 0;
  let testsTotal = 0;
  for (const result of results) {
    if (result.status === 'passed') passed += 1;
    else if (result.status === 'failed' || result.status === 'error') failed += 1;
    else {
      skipped += 1;
      if (result.stopped) stopped += 1;
    }
    testsPassed += result.testsPassed;
    testsTotal += result.testsTotal;
  }
  return { total: results.length, passed, failed, skipped, testsPassed, testsTotal, stopped };
}

export function tallyCollectionRun(record: CollectionRunRecord): CollectionRunTally {
  const { total, passed, failed, skipped } = record.summary;
  return { total, passed, failed, skipped };
}

function normalizeSummary(value: unknown, results: CollectionRunnerResult[]): CollectionRunSummary {
  const fallback = summarizeResults(results);
  if (!value || typeof value !== 'object') return fallback;
  const raw = value as Record<string, unknown>;
  const keys = ['total', 'passed', 'failed', 'skipped', 'testsPassed', 'testsTotal'] as const;
  if (!keys.every(key => typeof raw[key] === 'number' && Number.isSafeInteger(raw[key]) && raw[key] >= fallback[key])) return fallback;
  const summary = { ...Object.fromEntries(keys.map(key => [key, raw[key]])), stopped: fallback.stopped } as CollectionRunSummary;
  if (summary.passed + summary.failed + summary.skipped !== summary.total || summary.testsPassed > summary.testsTotal) return fallback;
  if (typeof raw.stopped === 'number' && Number.isSafeInteger(raw.stopped) && raw.stopped >= fallback.stopped && raw.stopped <= summary.skipped) summary.stopped = raw.stopped;
  return summary;
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function stringOr(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function normalizeResult(value: unknown): CollectionRunnerResult | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const status = STATUSES.includes(raw.status as CollectionRunnerStatus) ? raw.status as CollectionRunnerStatus : 'skipped';
  const tests = Array.isArray(raw.tests)
    ? raw.tests
      .filter((test): test is Record<string, unknown> => Boolean(test) && typeof test === 'object')
      .map(test => ({ name: stringOr(test.name), passed: test.passed === true, ...(typeof test.error === 'string' ? { error: test.error } : {}) }))
    : undefined;
  return {
    runId: stringOr(raw.runId),
    requestId: stringOr(raw.requestId),
    iteration: numberOr(raw.iteration, 1),
    name: stringOr(raw.name),
    method: stringOr(raw.method),
    url: stringOr(raw.url),
    status: FINISHED_STATUSES.includes(status) ? status : 'skipped',
    statusCode: numberOr(raw.statusCode, 0),
    duration: numberOr(raw.duration, 0),
    testsPassed: numberOr(raw.testsPassed, 0),
    testsTotal: numberOr(raw.testsTotal, 0),
    error: stringOr(raw.error),
    ...(tests ? { tests } : {}),
    ...(raw.stopped === true ? { stopped: true } : {}),
  };
}

function normalizeSettings(value: unknown): CollectionRunSettings | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const raw = value as Record<string, unknown>;
  return {
    iterations: Math.max(1, Math.floor(numberOr(raw.iterations, 1))),
    delayMs: Math.max(0, Math.floor(numberOr(raw.delayMs, 0))),
    parallel: raw.parallel === true,
    concurrency: Math.max(1, Math.floor(numberOr(raw.concurrency, 1))),
    includeTags: stringOr(raw.includeTags),
    excludeTags: stringOr(raw.excludeTags),
    dataFileName: stringOr(raw.dataFileName),
  };
}

export function normalizeCollectionRuns(value: unknown, collectionIds: Set<string>): Record<string, CollectionRunRecord> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const runs: Record<string, CollectionRunRecord> = {};
  for (const [collectionId, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!collectionIds.has(collectionId) || !raw || typeof raw !== 'object') continue;
    const record = raw as Record<string, unknown>;
    const results = Array.isArray(record.results)
      ? record.results.map(normalizeResult).filter((result): result is CollectionRunnerResult => Boolean(result))
      : [];
    if (!results.length) continue;
    runs[collectionId] = {
      collectionId,
      title: stringOr(record.title),
      startedAt: numberOr(record.startedAt, 0),
      finishedAt: numberOr(record.finishedAt, 0),
      summary: normalizeSummary(record.summary, results),
      results: limitedResults(results),
    };
    const settings = normalizeSettings(record.settings);
    if (settings) runs[collectionId].settings = settings;
  }
  return runs;
}

export function relativeTime(timestamp: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - timestamp) / 1000));
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return days === 1 ? 'yesterday' : `${days} days ago`;
  return new Date(timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: new Date(timestamp).getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric' });
}
