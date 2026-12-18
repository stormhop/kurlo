import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { backend, TestApp } from './support/appIntegration';
import { postmanInventory, collapsedFolders } from '../lib/postmanInventory';
import type { importExportFeature } from '../lib/stores/features/importExport';

function createApp() {
  return new TestApp() as TestApp & OmitThisParameterMethods<typeof importExportFeature>;
}

type OmitThisParameterMethods<T> = { [K in keyof T]: OmitThisParameter<T[K]> };

function json(item: unknown[], version = '2.1') {
  return JSON.stringify({ info: { name: 'Checkout', schema: `https://schema.getpostman.com/json/collection/v${version}.0/collection.json` }, item });
}

const get = (name: string) => ({ name, request: { url: 'https://example.test/items', method: 'GET' } });

function folder(paths: string[]) {
  return {
    root: '/tmp/work', name: 'work', error: '',
    files: paths.map(path => ({ path: `${path}.request.yaml`, content: '$kind: http-request\nurl: https://example.test\n' })),
  };
}

describe('Postman import report', () => {
  beforeEach(() => {
    backend.state.savedStores = [];
    backend.state.sentHttpRequests = [];
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.mocked(backend.readImportFile).mockReset();
    vi.mocked(backend.readCollectionTextFiles).mockReset();
  });

  it.each(['2.0', '2.1'])('keeps clean JSON v%s imports out of the way and links saved IDs', async version => {
    const app = createApp();
    await app.runCollectionFileImport(json([{ name: 'Empty', item: [] }, get('Billing / Orders')], version), 'a.json', 'postman');
    const report = app.postmanReports[app.activeWorkspaceId];
    expect(report).toMatchObject({ format: `Postman v${version} JSON`, issues: [], saved: true, headline: '1 of 1 request imported' });
    expect(report.sources[0].collections[0]).toMatchObject({ folders: [['Empty']], requests: [{ id: app.requests[0].id, name: 'Billing / Orders' }] });
    expect(app.postmanReportOpen).toBe('');
    expect(app.postmanNotice).toBe(report);
    expect(JSON.stringify(backend.state.savedStores)).not.toContain('postmanReport');
  });

  it('distinguishes an empty collection from a broken source and omits parser text', async () => {
    const app = createApp();
    await app.runCollectionFileImport(json([]), 'empty.json', 'postman');
    expect(app.postmanNotice?.headline).toBe('0 requests imported');
    await app.runCollectionFileImport('{"token": "private-token"', 'broken.json', 'postman');
    const report = app.postmanReports[app.activeWorkspaceId];
    expect(report).toMatchObject({ saved: false, headline: 'Nothing imported' });
    expect(JSON.stringify(report)).not.toContain('private-token');
    expect(app.postmanReportOpen).toBe(app.activeWorkspaceId);
    expect(app.collections).toHaveLength(1);
  });

  it('combines duplicate input names in one drop and keeps request paths distinct', async () => {
    const app = createApp();
    vi.mocked(backend.readImportFile).mockImplementation(async path => ({
      path, name: 'duplicate.json', error: '', content: json([
        { name: 'a/b', item: [get('Same')] }, { name: 'a', item: [{ name: 'b', item: [get('Same')] }] },
        { name: 'No URL', request: { method: 'GET' } },
      ]),
    }));
    await app.importDroppedFiles(['/a/duplicate.json', '/b/duplicate.json']);
    const report = app.postmanReports[app.activeWorkspaceId];
    expect(report.sources.map(source => source.name)).toEqual(['Checkout (1)', 'Checkout (2)']);
    expect(report.headline).toBe('4 of 6 requests imported');
    expect(report.issues).toHaveLength(2);
    const rows = postmanInventory(report)('Same', collapsedFolders(report));
    expect(rows.filter(row => row.type === 'request')).toHaveLength(4);
    expect(new Set(rows.map(row => row.key)).size).toBe(rows.length);
  });

  it('reports the final state of globals, blanks and overwrites without exposing values', async () => {
    const app = createApp();
    const send = (values: unknown[]) => app.runCollectionFileImport(JSON.stringify({ _postman_variable_scope: 'globals', values }), 'secret.json', 'postman');
    await send([{ key: 'known', value: 'before' }, { key: 'same', value: 'ok' }]);
    await send([{ key: ' known ', value: 'after' }, { key: 'same', value: 'ok' }, { key: 'new', value: 'first' }, { key: 'new', value: 'final' }, { key: '', value: 'ignored' }]);
    const report = app.postmanReports[app.activeWorkspaceId];
    expect(report.sources[0].globals.map(row => row.status)).toEqual(['Updated', 'Unchanged', 'Added']);
    expect(report.issues.map(issue => issue.kind).sort()).toEqual(['review', 'skipped']);
    expect(app.globalVariables.find(row => row.key === 'new')?.value).toBe('final');
    expect(report.summary).not.toMatch(/known|secret.json|ignored|after|before/);
  });

  it('counts inactive environment variables and only checks enabled references', async () => {
    const app = createApp();
    await app.runCollectionFileImport(JSON.stringify({ name: 'Sandbox', values: [
      { key: 'ignored', value: '{{vault:disabled-key}}', enabled: false },
      { key: 'token', value: '{{vault:user-key}}', type: 'secret' },
    ] }), 'staging.json', 'postman');
    const report = app.postmanReports[app.activeWorkspaceId];
    expect(report.sources[0].environments).toEqual([{ name: 'Sandbox', variables: 2, id: app.activeEnvironmentId, active: true, disabled: 1 }]);
    expect(report.issues).toHaveLength(1);
    expect(report.summary).not.toMatch(/Sandbox|staging|user-key|token/);
    expect(report.headline).toBe('2 variables imported');
  });

  it('does not write or publish anything in a workspace selected during a folder read', async () => {
    const app = createApp();
    vi.mocked(backend.readCollectionTextFiles).mockImplementationOnce(async () => {
      app.activeWorkspaceId = 'different';
      return folder(['Users']);
    });
    await app.importCollectionFolder('/work');
    expect(app.postmanReportOpen).toBe('');
    expect(backend.state.savedStores).toHaveLength(0);
    expect(app.requests).toHaveLength(0);
  });

  it('records only the confirmed part of a three-collection v3 import', async () => {
    const app = createApp();
    const input = folder(['A/List', 'B/Create', 'C/Update']);
    for (const name of ['A', 'B', 'C']) input.files.push({ path: `${name}/.resources/definition.yaml`, content: `$kind: collection\nname: ${name}\n` });
    vi.mocked(backend.saveRequestStore).mockResolvedValueOnce({ ok: true, error: '' }).mockResolvedValueOnce({ ok: false, error: 'private error text' });
    await app.importCollectionFolder('/work', input);
    const report = app.postmanReports[app.activeWorkspaceId];
    expect(report).toMatchObject({ headline: 'Import interrupted', issues: [{ kind: 'failed' }] });
    expect(report.sources[0]).toMatchObject({ unconfirmed: 1, notStarted: 1, collections: [{ name: 'A' }] });
    expect(app.requests.map(req => req.name)).toEqual(['List', 'Create']);
    expect(JSON.stringify(report)).not.toContain('private error text');
  });

  it('filters the last request in a large collection and skips values in the report', async () => {
    const app = createApp();
    const item = Array.from({ length: 20 }, (_, i) => ({ name: `Group ${i}`, item: Array.from({ length: 50 }, (_, j) => get(`Item ${i * 50 + j}`)) }));
    await app.runCollectionFileImport(json(item), 'large.json', 'postman');
    const report = app.postmanReports[app.activeWorkspaceId];
    const rows = postmanInventory(report)('item 999', collapsedFolders(report));
    expect(rows.map(row => row.type)).toEqual(['collection', 'folder', 'request']);
    expect(report.headline).toBe('1000 of 1000 requests imported');
    expect(backend.state.sentHttpRequests).toHaveLength(0);
    expect(JSON.stringify(report)).not.toContain('example.test');
  });

  it('distinguishes unsupported protocol imports, malformed example data and shared script drops', async () => {
    const app = createApp();
    const input = folder(['Health']);
    input.files.push(
      { path: '.resources/definition.yaml', content: '$kind: collection\nname: Mixed\nscripts:\n  - type: grpc:beforeInvoke\n    code: pm.variables.set("v", 1)' },
      { path: 'Hidden.example.yaml', content: '- not-a-mapping\n' },
      { path: 'Other.request.yaml', content: '$kind: custom-request\n' },
      { path: 'Missing.request.yaml', content: 'name: Missing\n' },
      ...['mqtt', 'kafka', 'llm', 'data'].map(kind => ({ path: `${kind}.request.yaml`, content: `$kind: ${kind}-request\n` })),
    );
    await app.importCollectionFolder('/work', input);
    const report = app.postmanReports[app.activeWorkspaceId];
    expect(report.headline).toBe('1 of 7 requests imported');
    expect(report.issues.filter(issue => issue.skippedRequest)).toHaveLength(6);
    expect(report.issues.filter(issue => !issue.skippedRequest).map(issue => issue.reason)).toEqual(['Unreadable YAML file', 'Unsupported script event']);
    expect(report.summary).not.toContain('not-a-mapping');
  });

  it('uses the owner of inherited auth and groups duplicate script calls at the correct level', async () => {
    const app = createApp();
    const data = {
      info: { name: 'Accounts' },
      auth: { type: 'ntlm' },
      event: [{ listen: 'test', script: { exec: ['pm.visualizer.set(1);', 'pm.visualizer.set(2);'] } }],
      item: [
        get('Inherited'),
        { ...get('Public'), request: { url: 'https://example.test', auth: { type: 'noauth' } } },
        { name: 'Child', auth: { type: 'basic' }, item: [get('Nested')] },
      ],
    };
    await app.runCollectionFileImport(JSON.stringify(data), 'accounts.json', 'postman');
    const report = app.postmanReports[app.activeWorkspaceId];
    expect(report.issues).toHaveLength(2);
    expect(report.issues.find(issue => issue.name.includes('NTLM'))?.related?.map(entry => entry.name)).toEqual(['Inherited']);
    const script = report.issues.find(issue => issue.name.includes('visualizer'));
    expect(script?.location).toContain('lines 1, 2');
    expect(script?.related).toHaveLength(3);
    expect(script?.actions?.[0].target).toMatchObject({ kind: 'collection', id: app.collections[0].id });
    expect(report.sources[0].collections[0].scripts).toBe(1);
  });

  it('reports the global limit and keeps keys private in a summary', async () => {
    const app = createApp();
    const values = Array.from({ length: 5001 }, (_, i) => ({ key: `private_${i}`, value: 'sample' }));
    await app.runCollectionFileImport(JSON.stringify({ _postman_variable_scope: 'globals', values }), 'private.json', 'postman');
    const report = app.postmanReports[app.activeWorkspaceId];
    expect(report.sources[0].globals).toHaveLength(5000);
    expect(report.issues).toMatchObject([{ kind: 'skipped', where: 'private_5000' }]);
    expect(report.summary).not.toContain('private');
  });

  it('keeps vault text in examples, notes and disabled rows out of effective fields', async () => {
    const app = createApp();
    await app.runCollectionFileImport(json([{
      name: 'Clean', request: {
        url: 'https://example.test', description: '{{vault:ignored}}',
        header: [{ key: 'X-Test', value: '{{vault:disabled-key}}', disabled: true }],
      },
      event: [{ listen: 'test', script: { exec: ['pm.execution.setNextRequest(null);'] } }],
      response: [{ name: 'Example', code: 200, body: '{{vault:example}}' }],
    }]), 'clean.json', 'postman');
    const report = app.postmanReports[app.activeWorkspaceId];
    expect(report.issues).toHaveLength(0);
    expect(JSON.stringify(report)).not.toContain('vault:');
  });

  it('stops a delayed batch after a store reload and leaves the next workspace alone', async () => {
    const app = createApp();
    const input = folder(['One', 'Two']);
    vi.mocked(backend.readCollectionTextFiles).mockImplementationOnce(async () => {
      app.requestStorePersistEpoch++;
      return input;
    });
    await app.importCollectionFolder('/work');
    expect(app.requests).toHaveLength(0);
    expect(app.postmanReports).toEqual({});
    expect(app.postmanImporting).toBe('');
  });

  it('keeps the previous report on cancellation and ignores other formats', async () => {
    const app = createApp();
    await app.runCollectionFileImport(json([get('Ping')]), 'initial.json', 'postman');
    const previous = app.postmanReports[app.activeWorkspaceId];
    await app.openPostmanImport();
    await app.runCollectionFileImport('GET https://example.test\n', 'request.http', 'httpfile');
    expect(app.postmanReports[app.activeWorkspaceId]).toBe(previous);
    expect(app.postmanNotice).toBeNull();
    expect(app.requests).toHaveLength(2);
  });


  it('coalesces repeated keys from multiple v3 globals files and marks the active environment', async () => {
    const app = createApp();
    const input = folder(['Health']);
    input.files.push(
      { path: 'a.globals.yaml', content: 'name: A\nvalues:\n  region: eu' },
      { path: 'b.globals.yaml', content: 'name: B\nvalues:\n  region: us' },
      { path: 'x.environment.yaml', content: 'name: A\nvalues:\n  currency: EUR' },
      { path: 'y.environment.yaml', content: 'name: B\nvalues:\n  currency: USD' },
    );
    await app.importCollectionFolder('/work', input);
    const report = app.postmanReports[app.activeWorkspaceId];
    expect(report.sources[0].globals).toEqual([{ key: 'region', status: 'Added' }]);
    expect(app.globalVariables.find(row => row.key === 'region')?.value).toBe('us');
    expect(report.sources[0].environments.map(env => env.active)).toEqual([false, true]);
  });
});
