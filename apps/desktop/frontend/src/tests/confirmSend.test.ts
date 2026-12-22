import { describe, expect, it, vi } from 'vitest';
import { backend, httpResponse, TestApp } from './support/appIntegration';
import { addressHost, requestCanChangeData } from '../lib/changingRequests';
import { normalizeEnvironment } from '../lib/normalizers';
import type { Environment, SavedRequest } from '../lib/types/models';

let count = 0;

async function appIn(method: string, url: string) {
  count += 1;
  const app = new TestApp() as TestApp & Record<string, any>;
  app.prompts.push('Shop');
  await app.createCollection();
  await app.createNewRequest(app.collections[0].id);
  app.url = url;
  app.method = method;
  await app.saveActiveRequest();
  const base = { workspaceId: app.activeWorkspaceId, filesystemName: '', values: [] };
  app.environments = [
    { ...base, id: `prod-${count}`, name: 'Production', confirmSend: true },
    { ...base, id: `eu-${count}`, name: 'Production EU', parentId: `prod-${count}` },
    { ...base, id: `dev-${count}`, name: 'Dev' },
  ] as Environment[];
  app.activeEnvironmentId = `prod-${count}`;
  const send = backend.sendHttpRequest;
  send.mockReset();
  send.mockImplementation(async () => httpResponse(200, { ok: true }));
  app.openConfirmWithToggleDialog = vi.fn(async () => ({ checked: false }));
  return { app, send };
}

describe('asking before a send that can change data', () => {
  it('tells reading requests from changing ones', () => {
    const request = (patch: Partial<SavedRequest>) => ({ method: 'GET', requestType: 'http', bodyContent: '', ...patch }) as SavedRequest;
    for (const method of ['GET', 'HEAD', 'OPTIONS', 'QUERY', 'SSE']) expect(requestCanChangeData(request({ method: method as never }))).toBe(false);
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'PURGE']) expect(requestCanChangeData(request({ method: method as never }))).toBe(true);
    expect(requestCanChangeData(request({ requestType: 'graphql', method: 'POST', bodyContent: JSON.stringify({ query: 'query { a }' }) }))).toBe(false);
    expect(requestCanChangeData(request({ requestType: 'graphql', method: 'POST', bodyContent: JSON.stringify({ query: 'mutation { a }' }) }))).toBe(true);
    expect(requestCanChangeData(request({ requestType: 'kafka', kafka: { mode: 'consume' } as never }))).toBe(false);
    expect(requestCanChangeData(request({ requestType: 'kafka', kafka: { mode: 'produce' } as never }))).toBe(true);
    expect(requestCanChangeData(request({ requestType: 'amqp', amqp: { mode: 'consume', source: 'queue', read: 'browse' } as never }))).toBe(false);
    expect(requestCanChangeData(request({ requestType: 'amqp', amqp: { mode: 'consume', source: 'queue', read: 'take' } as never }))).toBe(true);
    expect(addressHost('api.shop.test:8080/x')).toBe('api.shop.test');
    expect(addressHost('{{host}}/x')).toBe('');
  });

  it('asks and sends only after a yes', async () => {
    const { app, send } = await appIn('DELETE', 'https://api.shop.test/orders/1');
    app.openConfirmWithToggleDialog = vi.fn(async () => null);
    await app.runActiveRequest();
    expect(app.openConfirmWithToggleDialog).toHaveBeenCalledWith('Send in Production?', 'This DELETE request goes to api.shop.test and can change data.', 'Send', expect.stringContaining('Production'));
    expect(send).not.toHaveBeenCalled();
    app.openConfirmWithToggleDialog = vi.fn(async () => ({ checked: false }));
    await app.runActiveRequest();
    await app.runActiveRequest();
    expect(app.openConfirmWithToggleDialog).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('stops asking when told so, for that environment only', async () => {
    const { app, send } = await appIn('POST', 'https://api.shop.test/orders');
    app.openConfirmWithToggleDialog = vi.fn(async () => ({ checked: true }));
    await app.runActiveRequest();
    await app.runActiveRequest();
    expect(app.openConfirmWithToggleDialog).toHaveBeenCalledTimes(1);
    app.activeEnvironmentId = `eu-${count}`;
    await app.runActiveRequest();
    expect(app.openConfirmWithToggleDialog).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('stays quiet for reads, other environments and this computer', async () => {
    const { app, send } = await appIn('GET', 'https://api.shop.test/orders');
    await app.runActiveRequest();
    app.method = 'POST';
    app.url = 'http://localhost:8080/orders';
    await app.runActiveRequest();
    app.url = 'https://api.shop.test/orders';
    app.activeEnvironmentId = `dev-${count}`;
    await app.runActiveRequest();
    expect(app.openConfirmWithToggleDialog).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('asks once for a collection run', async () => {
    const { app, send } = await appIn('POST', 'https://api.shop.test/orders');
    const requests = [app.requests[0], { ...app.requests[0], id: 'read', method: 'GET' }];
    app.openConfirmWithToggleDialog = vi.fn(async () => null);
    await app.startCollectionRunner('Shop', requests);
    expect(app.openConfirmWithToggleDialog).toHaveBeenCalledWith('Run in Production?', '1 of 2 requests can change data. They go to api.shop.test.', 'Run', expect.any(String));
    expect(send).not.toHaveBeenCalled();
    app.openConfirmWithToggleDialog = vi.fn(async () => ({ checked: false }));
    await app.startCollectionRunner('Shop', requests);
    expect(app.openConfirmWithToggleDialog).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('keeps the setting in the environment file', () => {
    expect(normalizeEnvironment({ id: 'e', name: 'P', confirmSend: true }, 'w')).toMatchObject({ confirmSend: true });
    expect(normalizeEnvironment({ id: 'e', name: 'P' }, 'w')).not.toHaveProperty('confirmSend');
  });
});

describe('runner selection', () => {
  it('selects a folder at once and only the failed requests', async () => {
    const { app } = await appIn('GET', 'https://api.shop.test/orders');
    const saved = app.requests[0];
    app.requests = ['a', 'b', 'c'].map(id => ({ ...saved, id, name: id }));
    app.openCollectionRunner(app.collections[0].id);
    app.setCollectionRunnerRequestsSelected(['a', 'b'], false);
    expect([...app.collectionRunnerSelectedRequestIds]).toEqual(['c']);
    app.setCollectionRunnerRequestsSelected(['b'], true);
    expect([...app.collectionRunnerSelectedRequestIds].sort()).toEqual(['b', 'c']);
    app.collectionRunnerResults = [
      { requestId: 'a', status: 'failed' }, { requestId: 'a', status: 'error' }, { requestId: 'b', status: 'passed' }, { requestId: 'gone', status: 'failed' },
    ];
    app.selectFailedCollectionRunnerRequests();
    expect([...app.collectionRunnerSelectedRequestIds]).toEqual(['a']);
  });
});
