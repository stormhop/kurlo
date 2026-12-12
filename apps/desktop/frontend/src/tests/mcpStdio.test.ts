import { TestApp, row } from './support/appIntegration';
import { describe, expect, it } from 'vitest';
import { normalizeSavedRequest } from '../lib/normalizers';
import { requestTabIds } from '../lib/requestEditorTabs';
import { resolveFormRequestTab } from '../lib/requestTabPreferences';
import { buildPostmanCollection, postmanRequestsFromItems } from '../lib/postman';

function stdioRequest(overrides: Record<string, unknown> = {}) {
  return normalizeSavedRequest({
    id: 'mcp-local',
    name: 'Local server',
    requestType: 'mcp',
    collectionId: 'col-1',
    collection: 'Tools',
    folderPath: [],
    url: '',
    mcpTransport: 'stdio',
    mcpCommand: 'npx -y {{package}}',
    mcpMethod: 'tools/call',
    mcpName: 'echo',
    mcpArguments: '{"text":"hi"}',
    mcpEnv: [
      row('API_TOKEN', '{{token}}'),
      { ...row('OFF', 'x'), enabled: false },
      row('', 'orphan value'),
    ],
    ...overrides,
  } as never, [{ id: 'col-1', name: 'Tools', folderPaths: [], workspaceId: 'workspace-main' } as never], 'workspace-main');
}

describe('stdio MCP request shape', () => {
  it('keeps only the stdio transport and its rows', () => {
    expect(stdioRequest().mcpTransport).toBe('stdio');
    expect(stdioRequest({ mcpTransport: ' STDIO ' }).mcpTransport).toBe('stdio');
    expect(stdioRequest({ mcpTransport: 'sse' }).mcpTransport).toBe('');
    expect(stdioRequest().mcpEnv?.map(item => item.key)).toEqual(['API_TOKEN', 'OFF', '']);
    expect(stdioRequest().requestTab).toBe('body');
  });

  it('sends the command and environment with variables resolved', () => {
    const app = new TestApp() as TestApp & Record<string, any>;
    const sent = app.savedRequestToRunnableMcpRequest(stdioRequest(), { package: '@scope/server', token: 't-123' }, [], [], 'run-1');
    expect(sent).toMatchObject({
      mcpTransport: 'stdio',
      mcpRequestId: 'mcp-local',
      mcpCommand: 'npx -y @scope/server',
      mcpMethod: 'tools/call',
      mcpName: 'echo',
      requestId: 'run-1',
    });
    expect(sent.mcpEnv).toEqual([{ key: 'API_TOKEN', value: 't-123', enabled: true, isFile: false, fileName: '', contentType: '' }]);
  });

  it('sends no command for an HTTP server', () => {
    const app = new TestApp() as TestApp & Record<string, any>;
    const sent = app.savedRequestToRunnableMcpRequest(stdioRequest({ mcpTransport: '', url: 'https://mcp.example.test' }), {}, [], [], 'run-2');
    expect(sent.mcpTransport).toBeUndefined();
    expect(sent.mcpCommand).toBeUndefined();
    expect(sent.url).toBe('https://mcp.example.test');
  });
});

describe('stdio MCP tabs', () => {
  it('trades Headers and Authorization for Environment', () => {
    const stdio = requestTabIds({ requestType: 'mcp', method: 'POST', kafkaConsume: false, mcpStdio: true });
    expect(stdio).toContain('environment');
    expect(stdio).not.toContain('headers');
    expect(stdio).not.toContain('auth');
    const http = requestTabIds({ requestType: 'mcp', method: 'POST', kafkaConsume: false });
    expect(http).toContain('headers');
    expect(http).not.toContain('environment');
  });

  it('restores the Environment tab only for a stdio request', () => {
    expect(resolveFormRequestTab('mcp', 'POST', 'environment', undefined, true)).toBe('environment');
    expect(resolveFormRequestTab('mcp', 'POST', 'environment')).toBe('body');
    expect(resolveFormRequestTab('mcp', 'POST', 'headers', undefined, true)).toBe('body');
  });
});

describe('stdio MCP requests in Postman collections', () => {
  it('round-trips the call, the command and the environment', () => {
    const request = stdioRequest({ mcpProtocolVersion: '2025-06-18' });
    const exported = buildPostmanCollection('Tools', '', [request], value => value);
    const [imported] = postmanRequestsFromItems(exported.item, 'col-2', 'Tools', undefined);
    expect(imported).toMatchObject({
      requestType: 'mcp',
      url: '',
      mcpTransport: 'stdio',
      mcpCommand: 'npx -y {{package}}',
      mcpMethod: 'tools/call',
      mcpName: 'echo',
      mcpProtocolVersion: '2025-06-18',
    });
    expect(JSON.parse(imported.mcpArguments ?? '')).toEqual({ text: 'hi' });
    expect(imported.mcpEnv?.filter(item => item.key).map(item => [item.key, item.value, item.enabled])).toEqual([['API_TOKEN', '{{token}}', true], ['OFF', 'x', false]]);
  });

  it('keeps an HTTP MCP call, which the export used to drop', () => {
    const request = stdioRequest({ mcpTransport: '', mcpCommand: '', mcpEnv: [], url: 'https://mcp.example.test/mcp' });
    const exported = buildPostmanCollection('Tools', '', [request], value => value);
    const [imported] = postmanRequestsFromItems(exported.item, 'col-2', 'Tools', undefined);
    expect(imported).toMatchObject({ url: 'https://mcp.example.test/mcp', mcpMethod: 'tools/call', mcpName: 'echo' });
    expect(imported.mcpTransport ?? '').toBe('');
    expect(JSON.parse(imported.mcpArguments ?? '')).toEqual({ text: 'hi' });
  });

  it('does not export the value of a secret environment row', () => {
    const request = stdioRequest({ mcpEnv: [{ ...row('API_TOKEN', 'raw-secret'), secret: true }] });
    const json = JSON.stringify(buildPostmanCollection('Tools', '', [request], value => value));
    expect(json).not.toContain('raw-secret');
    expect(json).toContain('API_TOKEN');
  });
});

describe('stdio MCP request in the editor', () => {
  it('saves the command and environment and restores them when the request opens again', async () => {
    const { backend } = await import('./support/appIntegration');
    backend.state.savedStores = [];
    const app = new TestApp() as TestApp & Record<string, any>;
    app.prompts.push('Local tools');
    await app.createCollection();
    const collection = app.collections[0];

    await app.createNewRequest(collection.id, 'mcp');
    const id = app.activeRequestId;
    app.setRequestHeaderName('Weather server');
    app.mcpTransport = 'stdio';
    app.mcpCommand = 'uvx weather-mcp --units metric';
    app.mcpEnv = [{ ...row('WEATHER_TOKEN', '{{token}}') }, { ...row('', '') }];
    await app.saveActiveRequest();

    const saved = backend.state.savedStores.at(-1)?.requests.find(request => request.id === id);
    expect(saved).toMatchObject({ requestType: 'mcp', mcpTransport: 'stdio', mcpCommand: 'uvx weather-mcp --units metric' });
    expect(saved?.mcpEnv?.map(item => [item.key, item.value])).toEqual([['WEATHER_TOKEN', '{{token}}']]);
    expect(app.dirtyRequestIdList).not.toContain(id);

    await app.createNewRequest(collection.id);
    expect(app.mcpCommand).toBe('');
    expect(app.mcpTransport).toBe('');

    app.fillRequestEditor(app.requests.find(request => request.id === id)!);
    expect(app.mcpTransport).toBe('stdio');
    expect(app.mcpCommand).toBe('uvx weather-mcp --units metric');
    expect(app.mcpEnv.filter(item => item.key).map(item => item.value)).toEqual(['{{token}}']);
    expect(app.requestTab).toBe('body');
  });

  it('treats a missing and an empty transport as the same saved request', async () => {
    const { requestDirtyFingerprint } = await import('../lib/manualSave');
    const base = stdioRequest({ mcpTransport: '', mcpCommand: '', mcpEnv: [] });
    const { mcpTransport: _t, mcpCommand: _c, mcpEnv: _e, ...bare } = base;
    expect(requestDirtyFingerprint(bare as never)).toBe(requestDirtyFingerprint(base));
    expect(requestDirtyFingerprint({ ...base, mcpCommand: 'node server.js' })).not.toBe(requestDirtyFingerprint(base));
    const withIds = stdioRequest();
    const renumbered = { ...withIds, mcpEnv: withIds.mcpEnv?.map((item, index) => ({ ...item, id: 9000 + index })) };
    expect(requestDirtyFingerprint(renumbered)).toBe(requestDirtyFingerprint(withIds));
  });
});
