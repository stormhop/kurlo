import { backend, TestApp, httpResponse } from './support/appIntegration';
import { afterEach, describe, it, expect } from 'vitest';
import { emptyCollectionDefaults } from '../lib/collectionDefaults';
import { RUNNER_MAX_STEPS_PER_ITERATION, runnerNextRequest, runnerNextRequestIndex } from '../lib/stores/features/collectionRunner';
import type { HttpRequest, HttpResponse } from '../lib/backend';

type Route = (call: number) => { next?: string; failed?: boolean };

function flowRequest(id: string, name: string, requestType = 'http') {
  return {
    id,
    name,
    collectionId: 'flow',
    folderPath: [],
    requestType,
    method: 'GET',
    url: `https://example.test/${id}`,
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

function flowApp(names: [string, string][], routes: Record<string, Route>, onSend?: (id: string, app: any) => void) {
  const app = new TestApp() as TestApp & Record<string, any>;
  app.collections = [{ id: 'flow', name: 'Flow', folderPaths: [], defaults: emptyCollectionDefaults() }];
  app.activeWorkspaceId = 'workspace-test';
  app.requests = names.map(([id, name]) => flowRequest(id, name));
  const sent: string[] = [];
  const calls = new Map<string, number>();
  backend.sendHttpRequest.mockImplementation(async (req: HttpRequest): Promise<HttpResponse> => {
    const id = new URL(req.url.replace(/\{\{[^}]+\}\}/g, ''), 'https://example.test').pathname.slice(1);
    sent.push(id);
    const call = (calls.get(id) ?? 0) + 1;
    calls.set(id, call);
    onSend?.(id, app);
    const outcome = routes[id]?.(call) ?? {};
    const resp = httpResponse(200, { ok: true });
    resp.testResult = { tests: outcome.failed ? [{ name: 'check', passed: false, error: 'boom' }] : [] };
    if (outcome.next !== undefined) resp.testResult.nextRequest = outcome.next;
    return resp;
  });
  return { app, sent };
}

function sequence(app: any) {
  return app.collectionRunnerResults.map((result: any) => `${result.iteration}:${result.name}:${result.status}`);
}

afterEach(() => {
  backend.sendHttpRequest.mockReset();
});

describe('Collection Runner — setNextRequest', () => {
  it('repeats a request until it is ready, then jumps over the requests in between', async () => {
    const { app, sent } = flowApp(
      [['login', 'Login'], ['poll', 'Poll'], ['cleanup', 'Cleanup'], ['report', 'Report']],
      { poll: call => ({ next: call < 3 ? 'Poll' : 'Report' }) },
    );

    await app.startCollectionRunner('Flow', app.requests, { collectionId: 'flow' });

    expect(sent).toEqual(['login', 'poll', 'poll', 'poll', 'report']);
    expect(sequence(app)).toEqual(['1:Login:passed', '1:Poll:passed', '1:Poll:passed', '1:Poll:passed', '1:Report:passed']);
    expect(new Set(app.collectionRunnerResults.map((result: any) => result.runId)).size).toBe(5);
    expect(app.collectionRunnerSummary).toMatchObject({ total: 5, passed: 5, failed: 0, allPassed: true });
    expect(app.collectionLastRuns.flow?.results.map((result: any) => result.name)).toEqual(['Login', 'Poll', 'Poll', 'Poll', 'Report']);
  });

  it('jumps by request ID and starts every iteration from the first request', async () => {
    const { app, sent } = flowApp(
      [['first', 'First'], ['second', 'Second'], ['third', 'Third']],
      { first: () => ({ next: 'third' }) },
    );

    await app.startCollectionRunner('Flow', app.requests, { iterations: 2, collectionId: 'flow' });

    expect(sent).toEqual(['first', 'third', 'first', 'third']);
    expect(sequence(app)).toEqual(['1:First:passed', '1:Third:passed', '2:First:passed', '2:Third:passed']);
  });

  it('ends only the current iteration on null', async () => {
    const { app, sent } = flowApp(
      [['first', 'First'], ['second', 'Second']],
      { first: () => ({ next: '' }) },
    );

    await app.startCollectionRunner('Flow', app.requests, { iterations: 3, collectionId: 'flow' });

    expect(sent).toEqual(['first', 'first', 'first']);
    expect(sequence(app)).toEqual(['1:First:passed', '2:First:passed', '3:First:passed']);
  });

  it('fails the request whose script names a request that is not in the run', async () => {
    const { app, sent } = flowApp(
      [['first', 'First'], ['second', 'Second']],
      { first: () => ({ next: 'Lgoin' }) },
    );

    await app.startCollectionRunner('Flow', app.requests, { iterations: 2, collectionId: 'flow' });

    expect(sent).toEqual(['first', 'first']);
    expect(sequence(app)).toEqual(['1:First:failed', '2:First:failed']);
    expect(app.collectionRunnerResults[0].error).toBe('setNextRequest: no request named "Lgoin" in this run');
  });

  it('only reaches the requests that the runner can run', async () => {
    const { app, sent } = flowApp(
      [['first', 'First'], ['second', 'Second']],
      { first: () => ({ next: 'Socket' }) },
    );
    app.requests = [...app.requests, flowRequest('socket', 'Socket', 'ws')];

    await app.startCollectionRunner('Flow', app.requests, { collectionId: 'flow' });

    expect(sent).toEqual(['first']);
    expect(app.collectionRunnerResults[0]).toMatchObject({ status: 'failed', error: 'setNextRequest: no request named "Socket" in this run' });
  });

  it('keeps an assertion failure next to the setNextRequest error', async () => {
    const { app } = flowApp(
      [['first', 'First']],
      { first: () => ({ next: 'Missing', failed: true }) },
    );

    await app.startCollectionRunner('Flow', app.requests, { collectionId: 'flow' });

    expect(app.collectionRunnerResults[0]).toMatchObject({ status: 'failed', testsTotal: 1, testsPassed: 0 });
    expect(app.collectionRunnerResults[0].error).toContain('setNextRequest: no request named "Missing"');
  });

  it('runs every request once and says so when requests run in parallel', async () => {
    const { app, sent } = flowApp(
      [['first', 'First'], ['second', 'Second'], ['third', 'Third']],
      { first: () => ({ next: 'Third' }) },
    );

    await app.startCollectionRunner('Flow', app.requests, { parallel: true, concurrency: 2, collectionId: 'flow' });

    expect([...sent].sort()).toEqual(['first', 'second', 'third']);
    expect(app.collectionImportToast).toBe('setNextRequest is ignored when requests run in parallel');
  });

  it('stops a loop when the user presses Stop', async () => {
    const { app, sent } = flowApp(
      [['poll', 'Poll'], ['after', 'After']],
      { poll: () => ({ next: 'Poll' }) },
      (_id, current) => { if (sent.length === 4) current.stopCollectionRunner(); },
    );

    await app.startCollectionRunner('Flow', app.requests, { collectionId: 'flow' });

    expect(sent).toEqual(['poll', 'poll', 'poll', 'poll']);
    expect(app.collectionRunnerRunning).toBe(false);
    expect(sequence(app).slice(0, 4)).toEqual(['1:Poll:passed', '1:Poll:passed', '1:Poll:passed', '1:Poll:passed']);
    expect(sequence(app).slice(4)).toEqual(['1:After:skipped']);
  });
});

describe('Collection Runner — setNextRequest loop guard', () => {
  it('counts queued requests when a loop returns to the normal order at the limit', async () => {
    const { app, sent } = flowApp(
      [['poll', 'Poll'], ['after', 'After']],
      { poll: call => call < RUNNER_MAX_STEPS_PER_ITERATION ? { next: 'Poll' } : {} },
    );

    await app.startCollectionRunner('Flow', app.requests, { collectionId: 'flow' });

    expect(sent).toHaveLength(RUNNER_MAX_STEPS_PER_ITERATION);
    expect(sent).not.toContain('after');
    expect(app.collectionRunnerResults.at(-1)).toMatchObject({ status: 'failed', error: `setNextRequest: stopped the iteration after ${RUNNER_MAX_STEPS_PER_ITERATION} requests` });
  }, 30000);

  it('stops an endless loop after the per-iteration limit', async () => {
    const { app, sent } = flowApp(
      [['poll', 'Poll'], ['after', 'After']],
      { poll: () => ({ next: 'Poll' }) },
    );

    const started = performance.now();
    await app.startCollectionRunner('Flow', app.requests, { collectionId: 'flow' });

    expect(sent).toHaveLength(RUNNER_MAX_STEPS_PER_ITERATION);
    expect(sent.includes('after')).toBe(false);
    expect(app.collectionRunnerResults).toHaveLength(RUNNER_MAX_STEPS_PER_ITERATION);
    expect(app.collectionRunnerResults.at(-1)).toMatchObject({ status: 'failed', error: `setNextRequest: stopped the iteration after ${RUNNER_MAX_STEPS_PER_ITERATION} requests` });
    expect(performance.now() - started).toBeLessThan(20000);
  }, 30000);
});

describe('setNextRequest helpers', () => {
  it('prefers the test script target and keeps an explicit stop', () => {
    expect(runnerNextRequest(undefined)).toBeUndefined();
    expect(runnerNextRequest({ preRequestResult: { nextRequest: 'A' }, testResult: {} } as any)).toBe('A');
    expect(runnerNextRequest({ preRequestResult: { nextRequest: 'A' }, testResult: { nextRequest: '' } } as any)).toBe('');
  });

  it('matches an ID before the first request with that name', () => {
    const requests = [{ id: 'a', name: 'Same' }, { id: 'b', name: 'Same' }, { id: 'Same', name: 'Other' }];
    expect(runnerNextRequestIndex(requests, 'Same')).toBe(2);
    expect(runnerNextRequestIndex(requests, 'b')).toBe(1);
    expect(runnerNextRequestIndex(requests, 'Other')).toBe(2);
    expect(runnerNextRequestIndex(requests, 'missing')).toBe(-1);
  });
});
