import { backend, TestApp, settleMicrotasks, row } from './support/appIntegration';
import { describe, it, vi, expect } from 'vitest';
import { normalizeRequestExample } from '../lib/examples';
import { type SavedRequest } from '../lib/types/models';
import { normalizeSavedRequest } from '../lib/normalizers';
import { kafkaConfig } from '../lib/kafka';
import { mqttConfig } from '../lib/mqtt';

describe('creating a request', () => {
  it('starts from the saved default settings instead of the open tab', async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value), removeItem: (key: string) => void store.delete(key) });
    try {
      backend.state.savedStores = [];
      const app = new TestApp() as TestApp & Record<string, any>;
      app.prompts.push('Orders');
      await app.createCollection();
      app.autosave = false;
      await app.createDraftRequest();
      app.applyRequestSettings({ ...app.currentRequestSettings(), enableSSLVerification: false, proxyUrl: 'http://127.0.0.1:9999', hostOverrides: 'a.test=10.0.0.5', compressRequestBody: true });
      const clean = { enableSSLVerification: true, proxyUrl: '', hostOverrides: '', compressRequestBody: false, timeoutMs: 30000 };

      await app.createDraftRequest();
      expect(app.requestsById.get(app.activeRequestId)?.settings).toMatchObject(clean);
      expect(app.currentRequestSettings()).toMatchObject(clean);

      store.set('kurlo.request.settings.v1', JSON.stringify({ timeoutMs: 1234 }));
      app.applyRequestSettings({ ...app.currentRequestSettings(), enableSSLVerification: false });
      await app.createNewRequest(app.collections[0].id);
      expect(app.requestsById.get(app.activeRequestId)?.settings).toMatchObject({ ...clean, timeoutMs: 1234 });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps a request added to a collection as a draft until Save in manual mode', async () => {
    backend.state.savedStores = [];
    const app = new TestApp() as TestApp & Record<string, any>;
    app.prompts.push('Orders');
    await app.createCollection();
    const collection = app.collections[0];
    app.autosave = false;
    const selectDialog = vi.spyOn(app, 'openSelectDialog');

    await app.createNewRequest(collection.id);
    const id = app.activeRequestId;
    expect(app.requestsById.get(id)).toMatchObject({ isDraft: true, collectionId: '' });
    expect(backend.state.savedStores.at(-1)?.requests.find(request => request.id === id && request.collectionId)).toBeUndefined();

    app.url = 'https://api.example.test/orders';
    await app.saveActiveRequest();
    expect(selectDialog).not.toHaveBeenCalled();
    expect(app.requestsById.get(id)).toMatchObject({ isDraft: false, collectionId: collection.id, url: 'https://api.example.test/orders' });
    expect(backend.state.savedStores.at(-1)?.requests.find(request => request.id === id)?.collectionId).toBe(collection.id);

    app.prompts.push('Auth');
    await app.createFolderInCollection(collection.id);
    await app.createRequestInFolder(collection.id, ['Auth']);
    const folderDraftId = app.activeRequestId;
    expect(app.requestsById.get(folderDraftId)?.isDraft).toBe(true);
    await app.saveActiveRequest();
    expect(app.requestsById.get(folderDraftId)).toMatchObject({ isDraft: false, collectionId: collection.id, folderPath: ['Auth'] });
    expect(selectDialog).not.toHaveBeenCalled();
  });

  it('asks before closing a draft only after it was edited', async () => {
    backend.state.savedStores = [];
    const app = new TestApp() as TestApp & Record<string, any>;
    app.prompts.push('Orders');
    await app.createCollection();
    const collection = app.collections[0];
    app.autosave = false;
    const saveChanges = vi.spyOn(app, 'openSaveChangesDialog');
    const selectDialog = vi.spyOn(app, 'openSelectDialog');

    await app.createNewRequest(collection.id);
    const untouched = app.activeRequestId;
    await app.closeRequestTab(untouched);
    expect(saveChanges).not.toHaveBeenCalled();
    expect(app.requestsById.has(untouched)).toBe(false);

    await app.createDraftRequest();
    const blank = app.activeRequestId;
    await app.closeRequestTab(blank);
    expect(selectDialog).not.toHaveBeenCalled();
    expect(app.requestsById.has(blank)).toBe(false);

    await app.createNewRequest(collection.id);
    const discarded = app.activeRequestId;
    app.url = 'https://api.example.test/scratch';
    saveChanges.mockResolvedValueOnce('discard');
    await app.closeRequestTab(discarded);
    expect(saveChanges).toHaveBeenCalledTimes(1);
    expect(app.requestsById.has(discarded)).toBe(false);

    await app.createNewRequest(collection.id);
    const kept = app.activeRequestId;
    app.url = 'https://api.example.test/kept';
    saveChanges.mockResolvedValueOnce('cancel');
    await app.closeRequestTab(kept);
    expect(app.openRequestIds).toContain(kept);
    saveChanges.mockResolvedValueOnce('save');
    await app.closeRequestTab(kept);
    expect(app.openRequestIds).not.toContain(kept);
    expect(app.requestsById.get(kept)).toMatchObject({ isDraft: false, collectionId: collection.id, url: 'https://api.example.test/kept' });
    expect(selectDialog).not.toHaveBeenCalled();
  });

  it('starts every new request as HTTP without asking for a protocol', async () => {
    backend.state.savedStores = [];
    const app = new TestApp() as TestApp & Record<string, any>;
    const selectDialog = vi.spyOn(app, 'openSelectDialog');

    app.prompts.push('Quick');
    await app.createCollection();
    const collection = app.collections[0];

    await app.createNewRequest(collection.id);
    expect(app.requestType).toBe('http');
    await app.createDraftRequest();
    expect(app.requestType).toBe('http');
    app.prompts.push('Auth');
    await app.createFolderInCollection(collection.id);
    await app.createRequestInFolder(collection.id, ['Auth']);
    expect(app.requestType).toBe('http');
    expect(selectDialog).not.toHaveBeenCalled();
  });

  it('fixes the protocol once a saved request has a URL', async () => {
    backend.state.savedStores = [];
    const app = new TestApp() as TestApp & Record<string, any>;

    app.prompts.push('Protocols');
    await app.createCollection();
    const collection = app.collections[0];

    await app.createNewRequest(collection.id);
    app.setRequestHeaderName('Schema');
    app.method = 'POST';
    await app.saveActiveRequest();
    expect(app.requestTypeEditable).toBe(true);
    app.selectRequestType('grpc');
    expect(app.requestType).toBe('grpc');
    app.selectRequestType('graphql');
    expect(app.requestType).toBe('graphql');
    expect(app.requestTab).toBe('query');

    app.url = 'https://api.example.test/graphql';
    await app.saveActiveRequest();
    const id = app.activeRequestId;
    expect(app.requestTypeEditable).toBe(false);
    app.selectRequestType('http');
    app.selectRequestType('mqtt');
    expect(app.requestType).toBe('graphql');
    expect(app.requestsById.get(id)).toMatchObject({ requestType: 'graphql', url: 'https://api.example.test/graphql', name: 'Schema' });

    app.url = '';
    expect(app.requestTypeEditable).toBe(true);
    app.inFlightRequestIds.add(id);
    expect(app.requestTypeEditable).toBe(false);
    app.inFlightRequestIds.delete(id);
  });

  it('fixes the protocol of a saved request that uses a Kurlo AI connection', async () => {
    backend.state.savedStores = [];
    const app = new TestApp() as TestApp & Record<string, any>;

    app.prompts.push('Assistants');
    await app.createCollection();
    await app.createNewRequest(app.collections[0].id);
    app.selectRequestType('ai');
    app.aiProvider = 'kurlo';
    app.url = '';
    await app.saveActiveRequest();
    const id = app.activeRequestId;
    expect(app.requestTypeEditable).toBe(false);
    app.selectRequestType('http');
    app.selectRequestType('grpc');
    expect(app.requestType).toBe('ai');
    expect(app.requestsById.get(id)).toMatchObject({ requestType: 'ai', aiProvider: 'kurlo' });

    app.aiProvider = 'openai';
    expect(app.requestTypeEditable).toBe(true);
  });
});

describe('switching a request to MQTT and back', () => {
  it('keeps the JSON body and its type', async () => {
    backend.state.savedStores = [];
    const app = new TestApp() as TestApp & Record<string, any>;
    app.prompts.push('Devices');
    await app.createCollection();
    await app.createNewRequest(app.collections[0].id);
    app.method = 'POST';
    app.bodyType = 'json';
    app.rawBodyType = 'json';
    app.bodyContent = '{"id":7}';
    await app.saveActiveRequest();
    app.selectRequestType('mqtt');
    expect(app.bodyType).toBe('json');
    await app.saveActiveRequest();
    app.selectRequestType('http');
    expect(app.method).toBe('POST');
    expect(app.bodyType).toBe('json');
    expect(app.bodyContent).toBe('{"id":7}');
  });

  it('keeps the message of a request that had no body', async () => {
    backend.state.savedStores = [];
    const app = new TestApp() as TestApp & Record<string, any>;
    app.prompts.push('Devices');
    await app.createCollection();
    await app.createNewRequest(app.collections[0].id);
    await app.saveActiveRequest();
    expect(app.bodyType).toBe('none');
    app.selectRequestType('mqtt');
    expect(app.bodyType).toBe('json');
    expect(app.mqtt.format).toBe('json');
  });
});

describe('the message format of a new request', () => {
  it('starts every message editor with JSON', async () => {
    backend.state.savedStores = [];
    const app = new TestApp() as TestApp & Record<string, any>;
    app.prompts.push('Messages');
    await app.createCollection();
    const formats: Record<string, string[]> = {};
    for (const type of ['ws', 'socketio', 'mqtt', 'kafka', 'grpc'] as const) {
      const request = app.blankSavedRequest(app.collections[0].id, type);
      formats[type] = [request.rawBodyType, request.sioArgs[0].bodyType, type === 'mqtt' ? request.mqtt.format : type === 'kafka' ? kafkaConfig(request.kafka).format : 'json'];
    }
    expect(formats).toEqual({
      ws: ['json', 'json', 'json'],
      socketio: ['json', 'json', 'json'],
      mqtt: ['json', 'json', 'json'],
      kafka: ['json', 'json', 'json'],
      grpc: ['json', 'json', 'json'],
    });
  });

  it('keeps the format a saved request was stored with', () => {
    expect(mqttConfig({ topic: 'a' }).format).toBe('text');
    expect(normalizeSavedRequest({ requestType: 'ws', url: 'ws://x' }, [], 'w').rawBodyType).toBe('text');
  });
});

describe('opening a saved request', () => {
  it('stays clean after its collection is renamed in the same session', async () => {
    backend.state.savedStores = [];
    const app = new TestApp() as TestApp & Record<string, any>;
    app.prompts.push('Before');
    await app.createCollection();
    const collection = app.collections[0];
    await app.createNewRequest(collection.id, 'http');
    app.url = 'https://example.test/first';
    await app.saveActiveRequest();
    const first = app.activeRequestId;
    await app.createNewRequest(collection.id, 'http');
    app.url = 'https://example.test/second';
    await app.saveActiveRequest();
    app.autosave = false;

    await app.renameCollection(collection.id, 'After');
    await app.switchRequest(first);
    await settleMicrotasks();
    const reopened = app.snapshotActiveRequest({ forPersistence: true });
    expect(reopened.collection).toBe('After');
    app.updateRequestDirtyState(first, reopened);
    expect(app.isRequestDirty(first)).toBe(false);
    const prompt = vi.spyOn(app, 'openSaveChangesDialog').mockResolvedValue('cancel');
    await app.closeRequestTab(first);
    expect(prompt).not.toHaveBeenCalled();
    expect(app.openRequestIds).not.toContain(first);

    await app.switchRequest(first);
    app.url = 'https://example.test/edited';
    await app.closeRequestTab(first);
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(app.isRequestDirty(first)).toBe(true);
    expect(app.openRequestIds).toContain(first);
  });

  it('does not mark it dirty', async () => {
    backend.state.savedStores = [];
    const app = new TestApp() as TestApp & Record<string, any>;

    app.prompts.push('Dirty check');
    await app.createCollection();
    const collection = app.collections[0];

    await app.createNewRequest(collection.id, 'http');
    await settleMicrotasks();
    const first = app.activeRequestId;
    app.setRequestHeaderName('Opened request');
    app.method = 'POST';
    app.url = 'https://api.example.test/things?tag=a&tag=b';
    app.reqHeaders = [row('X-Trace', 'abc'), row('X-Off', 'no', { enabled: false })];
    app.bodyType = 'json';
    app.rawBodyType = 'json';
    app.bodyContent = '{"a":1}';
    app.requestExamples = [normalizeRequestExample({
      id: 'ex-1',
      name: 'Created',
      source: 'captured',
      createdAt: 1_700_000_000_000,
      response: { statusCode: 201, status: '201 Created', headers: [row('Content-Type', 'application/json')], body: '{"id":1}', bodyMediaType: 'application/json', durationMs: 12 },
      snapshot: { method: 'POST', url: 'https://api.example.test/things', headers: [row('X-Trace', 'abc')] },
      match: { pathTemplate: '/things' },
    } as never, first)];
    await app.saveActiveRequest();
    expect(app.isRequestDirty(first)).toBe(false);

    await app.createNewRequest(collection.id, 'http');
    await settleMicrotasks();
    const second = app.activeRequestId;
    app.setRequestHeaderName('Somewhere else');
    app.url = 'https://api.example.test/other';
    await app.saveActiveRequest();

    await app.switchRequest(first);
    await settleMicrotasks();

    const stored = app.requests.find((req: SavedRequest) => req.id === first)!;
    const reopened = app.snapshotActiveRequest();
    if (app.requestDirtyFingerprint(reopened) !== app.requestDirtyFingerprint(stored)) {
      const a = JSON.parse(app.requestDirtyFingerprint(stored));
      const b = JSON.parse(app.requestDirtyFingerprint(reopened));
      const drifted = Object.keys({ ...a, ...b })
        .filter(key => JSON.stringify(a[key]) !== JSON.stringify(b[key]))
        .map(key => `${key}: stored ${JSON.stringify(a[key])} vs reopened ${JSON.stringify(b[key])}`);
      expect(drifted).toEqual([]);
    }
    expect(app.isRequestDirty(first)).toBe(false);
    expect(app.activeRequestId).toBe(first);
    expect(second).not.toBe(first);
  });

  it('does not mark an HTTP request from an older store dirty once it is sent', async () => {
    backend.state.savedStores = [];
    const app = new TestApp() as TestApp & Record<string, any>;

    app.prompts.push('Older store');
    await app.createCollection();
    const collection = app.collections[0];
    await app.createNewRequest(collection.id, 'http');
    await settleMicrotasks();
    const first = app.activeRequestId;
    app.url = 'https://api.example.test/market';
    await app.saveActiveRequest();

    await app.createNewRequest(collection.id, 'http');
    await settleMicrotasks();
    app.url = 'https://api.example.test/other';
    await app.saveActiveRequest();

    const legacy = { ...app.requests.find((req: SavedRequest) => req.id === first)! } as Record<string, unknown>;
    for (const key of Object.keys(legacy)) if (key.startsWith('mcp')) delete legacy[key];
    const restored = normalizeSavedRequest(legacy as never, app.collections, app.activeWorkspaceId);
    app.requests = app.requests.map((req: SavedRequest) => (req.id === first ? restored : req));
    app.recordSavedRequestSnapshots(app.requests);

    await app.switchRequest(first);
    await settleMicrotasks();
    app.updateRequestDirtyState(first, app.snapshotActiveRequest());

    const stored = app.requests.find((req: SavedRequest) => req.id === first)!;
    const reopened = app.snapshotActiveRequest();
    const a = JSON.parse(app.requestDirtyFingerprint(stored));
    const b = JSON.parse(app.requestDirtyFingerprint(reopened));
    const drifted = Object.keys({ ...a, ...b })
      .filter(key => JSON.stringify(a[key]) !== JSON.stringify(b[key]))
      .map(key => `${key}: stored ${JSON.stringify(a[key])} vs reopened ${JSON.stringify(b[key])}`);
    expect(drifted).toEqual([]);
    expect(app.isRequestDirty(first)).toBe(false);
  });

  it('survives the trip through the store on disk', async () => {
    backend.state.savedStores = [];
    const app = new TestApp() as TestApp & Record<string, any>;

    app.prompts.push('Round trip');
    await app.createCollection();
    const collection = app.collections[0];

    await app.createNewRequest(collection.id, 'http');
    await settleMicrotasks();
    const id = app.activeRequestId;
    app.setRequestHeaderName('Stored request');
    app.method = 'POST';
    app.url = 'https://api.example.test/things?tag=a';
    app.params = [row('dryRun', 'true')];
    app.reqHeaders = [row('X-Trace', 'abc'), row('X-Off', 'no', { enabled: false })];
    app.bodyType = 'json';
    app.rawBodyType = 'json';
    app.bodyContent = '{"a":1}';
    app.selectAuthType('bearer');
    app.bearerToken = 'tok';
    await app.saveActiveRequest();

    const persisted = backend.state.savedStores.at(-1)!;
    const raw = persisted.requests!.find((req: SavedRequest) => req.id === id)!;
    const loaded = normalizeSavedRequest(raw as never, app.collections, app.activeWorkspaceId);
    const inMemory = app.requests.find((req: SavedRequest) => req.id === id)!;

    const a = JSON.parse(app.requestDirtyFingerprint(inMemory));
    const b = JSON.parse(app.requestDirtyFingerprint(loaded));
    const drifted = Object.keys({ ...a, ...b })
      .filter(key => JSON.stringify(a[key]) !== JSON.stringify(b[key]))
      .map(key => `${key}: in memory ${JSON.stringify(a[key])} vs loaded ${JSON.stringify(b[key])}`);
    expect(drifted).toEqual([]);
  });
});

describe('imported requests stay unchanged when opened', () => {
  it('opens every request of an imported OpenAPI spec without asking to save it', async () => {
    backend.state.savedStores = [];
    const app = new TestApp() as TestApp & Record<string, any>;
    app.autosave = false;
    const spec = {
      openapi: '3.0.1',
      info: { title: 'T-API', version: '1' },
      servers: [{ url: 'https://business.example.test/openapi' }],
      security: [{ bearerAuth: [] }],
      components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } } },
      paths: {
        '/api/v2/nominal-accounts/{accountNumber}/beneficiaries/scoring': {
          get: {
            summary: 'Получить результаты проверки бенефициаров',
            description: '\nВозвращает информацию о результатах проверки.',
            parameters: [
              { name: 'accountNumber', in: 'path', required: true, schema: { type: 'string' }, example: '40702810' },
              { name: 'beneficiaryId', in: 'query', description: '\nИдентификатор бенефициара.\nЕсли параметр не передается, возвращаются все.', schema: { type: 'string' } },
              { name: 'X-Request-Id', in: 'header', schema: { type: 'string' } },
            ],
            responses: { '200': { description: 'OK', content: { 'application/json': { example: { results: [] } } } } },
          },
          post: {
            summary: 'Создать',
            requestBody: { content: { 'application/json': { example: { name: 'Rex' } } } },
            responses: { '201': { description: 'Created' } },
          },
        },
      },
    };
    await app.importOpenApiPayload(spec, 'tapi.json');
    const ids = app.requests.filter((req: SavedRequest) => !req.isDraft).map((req: SavedRequest) => req.id);
    expect(ids).toHaveLength(2);
    for (const id of ids) {
      await app.switchRequest(id);
      app.updateRequestDirtyState(id, app.snapshotActiveRequest({ forPersistence: true }));
      expect(app.dirtyRequestIds.has(id), app.requestsById.get(id)?.name).toBe(false);
    }
  });
});

describe('moving requests between folders', () => {
  it('persists root, nested and empty-folder moves without losing request data or an empty source folder', async () => {
    const app = new TestApp() as TestApp & Record<string, any>;
    app.prompts.push('Move API');
    await app.createCollection();
    const collection = app.collections[0];
    app.collections = [{ ...collection, folderPaths: [['Empty'], ['Nested', 'Child']] }];
    await app.createNewRequest(collection.id);
    const id = app.activeRequestId;
    app.url = 'https://example.test/kept';
    await app.persistActiveRequestNow();
    const original = app.requestsById.get(id);
    app.autosave = false;
    await app.moveRequestToFolder(id, collection.id, ['Nested', 'Child']);
    expect(app.requestsById.get(id)).toEqual({ ...original, folderPath: ['Nested', 'Child'] });
    await app.moveRequestToFolder(id, collection.id, ['Empty']);
    expect(app.collections[0].folderPaths).toContainEqual(['Nested', 'Child']);
    expect(app.snapshotActiveRequest().folderPath).toEqual(['Empty']);
    await app.moveRequestToFolder(id, collection.id, []);
    expect(app.requestsById.get(id)?.folderPath).toEqual([]);
    app.updateRequestDirtyState(id, app.snapshotActiveRequest({ forPersistence: true }));
    expect(app.isRequestDirty(id)).toBe(false);
    expect(backend.state.savedStores.at(-1)?.requests.find((request: SavedRequest) => request.id === id)?.folderPath).toEqual([]);
    const persist = vi.spyOn(app, 'persistRequestStore');
    await app.moveRequestToFolder(id, collection.id, ['Missing']);
    await app.moveRequestToFolder(id, collection.id, []);
    app.sidebarSearch = 'filter';
    await app.moveRequestToFolder(id, collection.id, ['Empty']);
    expect(persist).not.toHaveBeenCalled();
  });
});


describe('folder move safeguards', () => {
  it('keeps manual edits unsaved and moves their cached editing snapshot too', async () => {
    const app = new TestApp() as TestApp & Record<string, any>;
    app.prompts.push('Manual move');
    await app.createCollection();
    const collection = app.collections[0];
    app.collections = [{ ...collection, folderPaths: [['Target']] }];
    await app.createNewRequest(collection.id);
    app.url = 'https://example.test/saved';
    await app.saveActiveRequest();
    const id = app.activeRequestId;
    app.autosave = false;
    app.url = 'https://example.test/unsaved';
    app.updateRequestDirtyState(id, app.snapshotActiveRequest());
    await app.moveRequestToFolder(id, collection.id, ['Target']);
    expect(app.url).toBe('https://example.test/unsaved');
    expect(app.requestForEditing(id)).toMatchObject({ url: 'https://example.test/unsaved', folderPath: ['Target'] });
    expect(backend.state.savedStores.at(-1)?.requests.find((request: SavedRequest) => request.id === id)).toMatchObject({ url: 'https://example.test/saved', folderPath: ['Target'] });
    expect(app.isRequestDirty(id)).toBe(true);
    await app.saveActiveRequest();
    expect(backend.state.savedStores.at(-1)?.requests.find((request: SavedRequest) => request.id === id)).toMatchObject({ url: 'https://example.test/unsaved', folderPath: ['Target'] });
    expect(app.isRequestDirty(id)).toBe(false);
  });

  it('rejects full folders, drafts, invalid requests, other collections and a blocked workspace', async () => {
    const app = new TestApp() as TestApp & Record<string, any>;
    app.prompts.push('Limits');
    await app.createCollection();
    const collection = app.collections[0];
    app.collections = [{ ...collection, folderPaths: [['Full'], ['Empty']] }];
    await app.createNewRequest(collection.id);
    const id = app.activeRequestId;
    const original = app.requestsById.get(id);
    app.requests = [...app.requests, ...Array.from({ length: 100 }, (_, index) => ({ ...original, id: `full-${index}`, folderPath: ['Full'] }))];
    const alert = vi.spyOn(app, 'openAlertDialog').mockResolvedValue(undefined);
    const persist = vi.spyOn(app, 'persistRequestStore');
    await app.moveRequestToFolder(id, collection.id, ['Full']);
    expect(alert).toHaveBeenCalledWith('Folder limit', expect.any(String));
    await app.moveRequestToFolder(id, 'other-collection', ['Empty']);
    app.requests = app.requests.map((request: SavedRequest) => request.id === id ? { ...request, isDraft: true } : request);
    await app.moveRequestToFolder(id, collection.id, ['Empty']);
    app.requests = app.requests.map((request: SavedRequest) => request.id === id ? { ...request, isDraft: false, isInvalid: true } : request);
    await app.moveRequestToFolder(id, collection.id, ['Empty']);
    app.requests = app.requests.map((request: SavedRequest) => request.id === id ? { ...request, isInvalid: false } : request);
    vi.spyOn(app, 'guardWorkspaceWritable').mockReturnValue(false);
    await app.moveRequestToFolder(id, collection.id, ['Empty']);
    expect(persist).not.toHaveBeenCalled();
    expect(app.requestsById.get(id)?.folderPath).toEqual([]);
  });
});

describe('renaming in manual save mode', () => {
  it('saves a new name from the sidebar at once and keeps other edits unsaved', async () => {
    const app = new TestApp() as TestApp & Record<string, any>;
    app.prompts.push('Manual rename');
    await app.createCollection();
    const collection = app.collections[0];
    await app.createNewRequest(collection.id);
    app.url = 'https://example.test/saved';
    await app.saveActiveRequest();
    const id = app.activeRequestId;
    await app.createNewRequest(collection.id);
    app.url = 'https://example.test/other';
    await app.saveActiveRequest();
    const otherId = app.activeRequestId;
    app.autosave = false;
    const storedRequest = (requestId: string) => backend.state.savedStores.at(-1)?.requests.find((request: SavedRequest) => request.id === requestId);

    await app.renameRequest(otherId, 'Renamed in sidebar');
    expect(storedRequest(otherId)).toMatchObject({ name: 'Renamed in sidebar', url: 'https://example.test/other' });
    expect(app.isRequestDirty(otherId)).toBe(false);
    expect(app.requestName).toBe('Renamed in sidebar');

    app.switchRequest(id);
    await settleMicrotasks();
    app.url = 'https://example.test/unsaved';
    app.updateRequestDirtyState(id, app.snapshotActiveRequest());
    await app.renameRequest(id, 'Renamed with edits');
    expect(storedRequest(id)).toMatchObject({ name: 'Renamed with edits', url: 'https://example.test/saved' });
    expect(app.isRequestDirty(id)).toBe(true);
    expect(app.requestForEditing(id)).toMatchObject({ name: 'Renamed with edits', url: 'https://example.test/unsaved' });
    await app.saveActiveRequest();
    expect(storedRequest(id)).toMatchObject({ name: 'Renamed with edits', url: 'https://example.test/unsaved' });
    expect(app.isRequestDirty(id)).toBe(false);
  });
});

describe('leaving a GraphQL request', () => {
  async function graphQLDraft() {
    backend.state.savedStores = [];
    const app = new TestApp() as TestApp & Record<string, any>;
    app.prompts.push('API');
    await app.createCollection();
    await app.createNewRequest(app.collections[0].id);
    app.selectRequestType('graphql');
    return app;
  }

  it('leaves the example query behind when it was never edited', async () => {
    for (const type of ['ws', 'socketio', 'http'] as const) {
      const app = await graphQLDraft();
      app.selectRequestType(type);
      expect({ type, body: app.bodyContent, bodyType: app.bodyType }).toEqual({ type, body: '', bodyType: type === 'http' ? 'none' : 'json' });
    }
  });

  it('carries a query you wrote over as a JSON message', async () => {
    const app = await graphQLDraft();
    app.graphqlQuery = 'subscription { orderCreated { id } }';
    app.selectRequestType('ws');
    expect(app.rawBodyType).toBe('json');
    expect(JSON.parse(app.bodyContent).query).toBe('subscription { orderCreated { id } }');
  });
});


describe('closing a dirty background tab in manual save mode', () => {
  async function openTwoRequests() {
    const app = new TestApp() as TestApp & Record<string, any>;
    app.prompts.push('Close tab');
    await app.createCollection();
    const collection = app.collections[0];
    await app.createNewRequest(collection.id);
    app.url = 'https://example.test/first';
    await app.saveActiveRequest();
    const first = app.activeRequestId;
    await app.createNewRequest(collection.id);
    app.url = 'https://example.test/second';
    await app.saveActiveRequest();
    const second = app.activeRequestId;
    app.autosave = false;
    await app.switchRequest(first);
    app.url = 'https://example.test/first-edited';
    await app.switchRequest(second);
    app.url = 'https://example.test/second-edited';
    vi.spyOn(app, 'openSaveChangesDialog').mockResolvedValue('save');
    return { app, first, second };
  }

  it('keeps fresh edits of the active request', async () => {
    const { app, first, second } = await openTwoRequests();
    await app.closeRequestTab(first);
    expect(app.openRequestIds).not.toContain(first);
    expect(app.activeRequestId).toBe(second);
    expect(app.url).toBe('https://example.test/second-edited');
    expect(app.isRequestDirty(second)).toBe(true);
    expect(backend.state.savedStores.at(-1)?.requests.find((request: SavedRequest) => request.id === first)?.url).toBe('https://example.test/first-edited');
  });

  it('keeps the tab open when saving fails', async () => {
    const { app, first, second } = await openTwoRequests();
    vi.spyOn(app, 'persistRequestStore').mockResolvedValue(false);
    await app.closeRequestTab(first);
    expect(app.openRequestIds).toContain(first);
    expect(app.isRequestDirty(first)).toBe(true);
    expect(app.activeRequestId).toBe(second);
    expect(app.url).toBe('https://example.test/second-edited');
  });
});

describe('raw bodies', () => {
  it('sends text, XML and HTML exactly as written', () => {
    const app = new TestApp() as TestApp & Record<string, any>;
    const text = '# Title\n// note\nbody';
    const markup = '<!-- kept -->\n<style>\n#header { color: red; }\n</style>';
    expect(app.stripBodyComments(text, 'text')).toBe(text);
    expect(app.stripBodyComments(markup, 'html')).toBe(markup);
    expect(app.stripBodyComments(markup, 'xml')).toBe(markup);
    expect(JSON.parse(app.stripBodyComments('{\n  // note\n  "a": 1\n}', 'json'))).toEqual({ a: 1 });
  });
});
