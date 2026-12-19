import { backend, TestApp, httpResponse } from './support/appIntegration';
import { afterEach, describe, expect, it } from 'vitest';
import { emptyCollectionDefaults } from '../lib/collectionDefaults';
import { buildCollectionRunnerReportHtml } from '../lib/runnerReport';
import type { HttpRequest } from '../lib/backend';

function planRequest(id: string, method = 'POST') {
  return {
    id,
    name: id,
    collection: 'Shop',
    collectionId: 'shop',
    folderPath: [],
    requestType: 'http',
    method,
    url: `https://shop.test/${id}`,
    auth: { type: 'none', bearerToken: '', basicUser: '', basicPass: '', apiKeyName: '', apiKeyValue: '' },
    headers: [],
    params: [],
    pathParams: [],
    formRows: [],
    settings: { timeoutMs: 1000, scriptTimeoutMs: 1000, followRedirects: true },
    vars: [],
    preRequestScriptJs: '',
    testScriptJs: '',
    bodyContent: '',
    bodyType: 'none',
  } as any;
}

function shopApp() {
  const app = new TestApp() as TestApp & Record<string, any>;
  app.collections = [{ id: 'shop', workspaceId: 'workspace-test', name: 'Shop', folderPaths: [], defaults: emptyCollectionDefaults() }];
  app.activeWorkspaceId = 'workspace-test';
  app.requests = [planRequest('order'), planRequest('book')];
  app.collectionRunnerCollectionId = 'shop';
  const sent: string[] = [];
  backend.sendHttpRequest.mockImplementation(async (req: HttpRequest) => {
    sent.push(new URL(req.url).pathname.slice(1));
    return httpResponse(200, { ok: true });
  });
  return { app, sent };
}

function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

const pause = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));

afterEach(() => {
  backend.sendHttpRequest.mockReset();
  backend.preflightCollectionRunner.mockReset();
  backend.preflightCollectionRunner.mockImplementation(async (_workspaceId: string, requests: Array<{ requestId: string }>) => requests.map(request => ({ requestId: request.requestId, failures: [] })));
  backend.openFileDialog.mockReset();
  backend.openFileDialog.mockResolvedValue('');
  backend.readTextFile.mockReset();
  backend.readTextFile.mockResolvedValue('');
});

describe('Collection Runner plan', () => {
  it('keeps the selection while linked secrets are being checked', async () => {
    const { app, sent } = shopApp();
    app.selectAllCollectionRunnerRequests();
    const check = deferred<Array<{ requestId: string; failures: [] }>>();
    backend.preflightCollectionRunner.mockImplementation(async (_workspaceId: string, requests: Array<{ requestId: string }>) => {
      const results = requests.map(request => ({ requestId: request.requestId, failures: [] as [] }));
      await check.promise;
      return results;
    });
    const run = app.startCollectionRunnerFromSelection();
    await pause();
    expect(app.collectionRunnerPreflighting).toBe(true);
    app.toggleCollectionRunnerRequest('book');
    app.setCollectionRunnerIterations(3);
    expect(app.collectionRunnerSelectedRequestIds.has('book')).toBe(true);
    expect(app.collectionRunnerIterations).toBe(1);
    check.resolve([]);
    await run;
    expect(sent).toEqual(['order', 'book']);
  });

  it('sends nothing when the runner tab is closed during the check, even after it is reopened', async () => {
    const { app, sent } = shopApp();
    app.selectAllCollectionRunnerRequests();
    app.topView = 'runner';
    const check = deferred<void>();
    backend.preflightCollectionRunner.mockImplementation(async (_workspaceId: string, requests: Array<{ requestId: string }>) => {
      await check.promise;
      return requests.map(request => ({ requestId: request.requestId, failures: [] }));
    });
    const run = app.startCollectionRunnerFromSelection();
    await pause();
    app.closeCollectionRunnerTab();
    app.openCollectionRunner('shop');
    check.resolve();
    await run;
    expect(sent).toEqual([]);
    expect(app.collectionRunnerRunning).toBe(false);
  });

  it('asks for a new Run when the list changed before the run started', async () => {
    const { app, sent } = shopApp();
    app.selectAllCollectionRunnerRequests();
    app.topView = 'runner';
    app.persistActiveRequestNow = async () => {
      app.requests = app.requests.map((request: any) => (request.id === 'order' ? { ...request, method: 'PUT', url: 'https://shop.test/edited' } : request));
    };
    await app.startCollectionRunnerFromSelection();
    expect(sent).toEqual([]);
    expect(app.collectionImportToast).toContain('The requests changed');
    await app.startCollectionRunnerFromSelection();
    expect(sent).toEqual(['edited', 'book']);
  });

  it('stops waiting between requests as soon as Stop is pressed', async () => {
    const { app, sent } = shopApp();
    const run = app.startCollectionRunner('Shop', app.requests, { delayMs: 5000, collectionId: 'shop' });
    await vi_waitFor(() => sent.length === 1);
    const started = Date.now();
    app.stopCollectionRunner();
    await run;
    expect(Date.now() - started).toBeLessThan(1000);
    expect(sent).toEqual(['order']);
    expect(app.collectionRunnerResults.map((result: any) => [result.status, Boolean(result.stopped)])).toEqual([['passed', false], ['skipped', true]]);
    expect(app.collectionRunnerSummary).toMatchObject({ stopped: 1, allPassed: false });
  });
});

describe('Collection Runner data file', () => {
  it('blocks Run after a data file fails to load and keeps the manual iteration count', async () => {
    const { app, sent } = shopApp();
    app.selectAllCollectionRunnerRequests();
    app.topView = 'runner';
    backend.openFileDialog.mockResolvedValue('/data/items.csv');
    backend.readTextFile.mockResolvedValue('item\nA\nB\nC\n');
    await app.selectCollectionRunnerDataFile();
    expect(app.collectionRunnerRunIterations).toBe(3);
    backend.readTextFile.mockResolvedValue('item\n"unclosed\n');
    await app.selectCollectionRunnerDataFile();
    expect(app.collectionRunnerDataError).not.toBe('');
    expect(app.collectionRunnerRunIterations).toBe(1);
    await app.startCollectionRunnerFromSelection();
    expect(sent).toEqual([]);
    app.clearCollectionRunnerDataFile();
    await app.startCollectionRunnerFromSelection();
    expect(sent).toEqual(['order', 'book']);
  });

  it('keeps the last chosen file when an earlier read finishes later', async () => {
    const { app } = shopApp();
    const slow = deferred<string>();
    backend.openFileDialog.mockResolvedValueOnce('/data/one.csv').mockResolvedValueOnce('/data/two.csv');
    backend.readTextFile.mockImplementationOnce(() => slow.promise).mockResolvedValueOnce('item\nCURRENT\n');
    const first = app.selectCollectionRunnerDataFile();
    await pause();
    await app.selectCollectionRunnerDataFile();
    expect(app.collectionRunnerDataFileName).toBe('two.csv');
    slow.resolve('item\nOLD\n');
    await first;
    expect(app.collectionRunnerDataFileName).toBe('two.csv');
    expect(app.collectionRunnerDataRows).toEqual([{ item: 'CURRENT' }]);
    expect(app.collectionRunnerDataLoading).toBe(false);
  });
});

describe('Collection Runner report', () => {
  it('describes the run that happened, not the settings prepared for the next one', async () => {
    const { app } = shopApp();
    app.collectionRunnerDataFileName = 'january.csv';
    await app.startCollectionRunner('Shop', [app.requests[0]], { dataRows: [{ item: 'JAN-A' }, { item: 'JAN-B' }], collectionId: 'shop' });
    app.collectionRunnerDataFileName = 'february.csv';
    app.collectionRunnerDataRows = [{ item: 'FEB-X' }, { item: 'FEB-Y' }, { item: 'FEB-Z' }];
    app.collectionRunnerParallel = true;
    let html = '';
    app.saveTextFile = async (_name: string, content: string) => { html = content; return true; };
    await app.downloadCollectionRunnerReport();
    expect(html).toContain('january.csv (2 rows)');
    expect(html).toContain('JAN-A');
    expect(html).not.toContain('FEB-');
    expect(html).toContain('Sequential');
    expect(app.collectionLastRuns.shop.settings).toMatchObject({ iterations: 2, parallel: false, dataFileName: 'january.csv' });
    expect(JSON.stringify(app.collectionLastRuns.shop)).not.toContain('JAN-A');
  });

  it('reports a failure and a scripted skip without calling the run stopped', () => {
    const base = { runId: '', requestId: '', iteration: 1, name: '', method: 'GET', url: '', statusCode: 0, duration: 0, testsPassed: 0, testsTotal: 0, error: '' };
    const summary = (failed: number) => ({ total: 3, completed: 3, passed: 2 - failed, failed, skipped: 1, stopped: 0, testsPassed: 0, testsTotal: 0, duration: 1, allPassed: false });
    const html = (failed: number) => buildCollectionRunnerReportHtml({ title: 'Run', summary: summary(failed), results: [{ ...base, status: 'skipped' }], iterations: 1, delayMs: 0, parallel: false, includeTags: '', excludeTags: '' });
    expect(html(1)).toContain('>Failed</span>');
    expect(html(0)).toContain('>Passed</span>');
    expect(html(0)).not.toContain('Stopped');
  });
});

async function vi_waitFor(check: () => boolean) {
  for (let attempt = 0; attempt < 200 && !check(); attempt += 1) await pause(5);
}
