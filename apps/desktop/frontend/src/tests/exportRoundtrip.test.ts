import { describe, expect, it } from 'vitest';
import { buildInsomniaExport, insomniaRequestsFromResources } from '../lib/insomnia';
import { buildPostmanCollection, postmanCollectionBundle } from '../lib/postman';
import { buildOpenCollectionFiles, openCollectionBundleFromFiles } from '../lib/opencollection';
import { emptyCollectionDefaults } from '../lib/collectionDefaults';
import { DEFAULT_REQUEST_SETTINGS, mkRow } from '../lib/constants';
import type { AuthType, BodyType, SavedRequest } from '../lib/types/models';
import { emptyAuthState } from '../lib/utils';
import { kafkaConfig } from '../lib/kafka';
import { amqpConfig } from '../lib/amqp';
import { natsConfig } from '../lib/nats';
import { mqttConfig } from '../lib/mqtt';

function row(key: string, value: string, enabled = true) {
  return { ...mkRow(), key, value, enabled };
}

function richRequest(id: string, overrides: Partial<SavedRequest>): SavedRequest {
  return {
    id,
    name: `Request ${id}`,
    collectionId: 'collection-1',
    collection: 'API',
    folderPath: [],
    method: 'POST',
    url: 'https://api.example.test/orders?limit=10&cursor={{cursor}}',
    requestTab: 'params',
    params: [row('limit', '10'), row('cursor', '{{cursor}}')],
    headers: [row('X-Trace', 'abc'), row('X-Disabled', 'off', false)],
    auth: emptyAuthState(),
    bodyType: 'none',
    rawBodyType: 'json',
    bodyContent: '',
    bodyFilePath: '',
    bodyFileName: '',
    formRows: [],
    vars: [row('orderId', '{{prefix}}-1'), row('draft', 'yes', false)],
    postResponseVars: [row('orderToken', 'res.body.token'), row('skipped', 'res.status', false)],
    preRequestScriptJs: 'pm.variables.set("nonce", "1")',
    testScriptJs: 'pm.test("ok", () => pm.response.to.have.status(200))',
    requestNotes: 'Creates an order.',
    settings: { ...DEFAULT_REQUEST_SETTINGS },
    ...overrides,
  };
}

function auth(type: AuthType, fields: Partial<ReturnType<typeof emptyAuthState>>) {
  return { ...emptyAuthState(), type, ...fields };
}

const bodies: Array<[string, BodyType, Partial<SavedRequest>]> = [
  ['json', 'json', { rawBodyType: 'json', bodyContent: '{\n  "amount": 500,\n  "note": "Привет 🚀"\n}' }],
  ['text', 'text', { rawBodyType: 'text', bodyContent: 'line one\nline two' }],
  ['xml', 'xml', { rawBodyType: 'xml', bodyContent: '<order><id>1</id></order>' }],
  ['urlencoded', 'urlencoded', { formRows: [row('grant_type', 'password'), row('skip', 'x', false)] }],
  ['form', 'form', { formRows: [row('title', 'Заказ'), row('count', '2')] }],
];

const auths: Array<[string, ReturnType<typeof auth>]> = [
  ['bearer', auth('bearer', { bearerToken: '{{token}}' })],
  ['basic', auth('basic', { basicUser: 'alice', basicPass: 's3cret' })],
  ['apikey header', auth('apikey', { apiKeyName: 'X-Key', apiKeyValue: 'k-1', apiKeyIn: 'header' })],
  ['apikey query', auth('apikey', { apiKeyName: 'api_key', apiKeyValue: 'k-2', apiKeyIn: 'query' })],
];

function corpus(): SavedRequest[] {
  const requests: SavedRequest[] = [];
  bodies.forEach(([name, bodyType, body], index) => {
    const [authName, authState] = auths[index % auths.length];
    requests.push(richRequest(`r-${name}`, {
      name: `${name} with ${authName} «юникод» 注文`,
      bodyType,
      ...body,
      auth: authState,
      folderPath: index % 2 === 0 ? ['Orders', 'Nested', 'Deep'] : ['Orders'],
      method: index % 2 === 0 ? 'POST' : 'PUT',
    }));
  });
  return requests;
}

function rows(list: SavedRequest['params']) {
  return list.filter(item => item.key).map(item => ({ key: item.key, value: item.value, enabled: item.enabled }));
}

function authFields(state: SavedRequest['auth']) {
  if (state.type === 'bearer') return { type: state.type, bearerToken: state.bearerToken };
  if (state.type === 'basic') return { type: state.type, basicUser: state.basicUser, basicPass: state.basicPass };
  if (state.type === 'apikey') return { type: state.type, apiKeyName: state.apiKeyName, apiKeyValue: state.apiKeyValue, apiKeyIn: state.apiKeyIn };
  return { type: state.type };
}

function essence(request: SavedRequest) {
  return {
    name: request.name,
    method: request.method,
    url: request.url.split('?')[0],
    folderPath: request.folderPath ?? [],
    params: rows(request.params),
    headers: rows(request.headers),
    vars: rows(request.vars ?? []),
    postResponseVars: rows(request.postResponseVars ?? []),
    auth: authFields(request.auth),
    bodyType: request.bodyType,
    bodyContent: ['json', 'text', 'xml'].includes(request.bodyType) ? request.bodyContent : '',
    formRows: ['form', 'urlencoded'].includes(request.bodyType) ? rows(request.formRows) : [],
    preRequestScriptJs: request.preRequestScriptJs,
    testScriptJs: request.testScriptJs,
    requestNotes: request.requestNotes,
  };
}

function byName(requests: SavedRequest[]) {
  return [...requests].sort((left, right) => left.name.localeCompare(right.name)).map(essence);
}

const strip = (source: string) => source;

describe('export then import keeps every request field', () => {
  it('through Postman', () => {
    const original = corpus();
    const exported = JSON.parse(JSON.stringify(buildPostmanCollection('API', '', original, strip, true)));
    const bundle = postmanCollectionBundle(exported, 'collection-2', 'API');
    expect(byName(bundle.requests)).toEqual(byName(original));
  });

  it('through OpenCollection files', () => {
    const original = corpus();
    const files = buildOpenCollectionFiles('API', '', emptyCollectionDefaults(), original, [], strip, true);
    const bundle = openCollectionBundleFromFiles(files, 'collection-2', 'API', 'workspace-1');
    expect(byName(bundle.requests)).toEqual(byName(original));
  });

  it('through Insomnia', () => {
    const original = corpus();
    const exported = JSON.parse(JSON.stringify(buildInsomniaExport('API', '', original, strip, true)));
    const imported = insomniaRequestsFromResources(exported, 'collection-2', 'API');
    expect(byName(imported)).toEqual(byName(original));
  });
});

describe('Kafka requests survive export and import', () => {
  const kafka = { ...kafkaConfig(), mode: 'consume', topics: [{ name: 'orders', partitions: '0,1', schemaPath: 'schemas/orders.json' }], startFrom: 'earliest', stopAfter: 'idle', stopValue: '2000', keyFormat: 'hex', compression: 'zstd', tls: true, mechanism: 'SCRAM-SHA-512', onMessage: 'pm.test("v", () => pm.expect(pm.message.value).to.exist)' };
  const original = [richRequest('k', { requestType: 'kafka', url: 'broker-1:9092,broker-2:9092', bodyType: 'text', bodyContent: '{"id":1}', params: [], kafka })];
  const check = (imported: SavedRequest[]) => {
    expect(imported).toHaveLength(1);
    expect(imported[0].requestType).toBe('kafka');
    expect(imported[0].url).toBe('broker-1:9092,broker-2:9092');
    expect(imported[0].bodyContent).toBe('{"id":1}');
    expect(imported[0].kafka).toEqual(kafka);
  };

  it('through Postman', () => {
    const exported = JSON.parse(JSON.stringify(buildPostmanCollection('API', '', original, strip, true)));
    check(postmanCollectionBundle(exported, 'collection-2', 'API').requests);
  });

  it('through Insomnia', () => {
    const exported = JSON.parse(JSON.stringify(buildInsomniaExport('API', '', original, strip, true)));
    check(insomniaRequestsFromResources(exported, 'collection-2', 'API'));
  });
});

describe('NATS requests survive export and import', () => {
  const nats = { ...natsConfig(), mode: 'subscribe', source: 'stream', stream: 'ORDERS', subjects: ['orders.*'], startFrom: 'sequence', startValue: '12', stopAfter: 'end', stopValue: '', onMessage: 'pm.expect(pm.message.value).to.exist', savedMessages: [{ id: 'n1', name: 'Paid', subject: 'orders.paid', value: '{"id":1}', format: 'json' }] };
  const original = [richRequest('n', { requestType: 'nats', url: 'tls://nats.local:4222', bodyType: 'text', bodyContent: '{"id":1}', params: [], nats })];
  const check = (imported: SavedRequest[]) => {
    expect(imported).toHaveLength(1);
    expect(imported[0].requestType).toBe('nats');
    expect(imported[0].url).toBe('tls://nats.local:4222');
    expect(imported[0].bodyContent).toBe('{"id":1}');
    expect(imported[0].nats).toEqual(nats);
  };

  it('through Postman', () => {
    check(postmanCollectionBundle(JSON.parse(JSON.stringify(buildPostmanCollection('API', '', original, strip, true))), 'collection-2', 'API').requests);
  });

  it('through Insomnia', () => {
    check(insomniaRequestsFromResources(JSON.parse(JSON.stringify(buildInsomniaExport('API', '', original, strip, true))), 'collection-2', 'API'));
  });
});

describe('RabbitMQ requests survive export and import', () => {
  const amqp = { ...amqpConfig(), mode: 'consume', exchange: 'orders', bindingKeys: ['order.*'], priority: '3', transient: true, stopAfter: 'match', stopField: 'value.id', stopValue: '{{id}}', queuePrefix: 'tmp.', onMessage: 'pm.expect(pm.message.value).to.exist', savedMessages: [{ id: 'a1', name: 'Paid', exchange: 'orders', routingKey: 'order.paid', value: '{"id":1}', format: 'json' }] };
  const original = [richRequest('a', { requestType: 'amqp', url: 'amqps://rabbit.local/shop', bodyType: 'text', bodyContent: '{"id":1}', params: [], amqp })];
  const check = (imported: SavedRequest[]) => {
    expect(imported).toHaveLength(1);
    expect(imported[0]).toMatchObject({ requestType: 'amqp', url: 'amqps://rabbit.local/shop', bodyContent: '{"id":1}' });
    expect(imported[0].amqp).toEqual(amqp);
  };

  it('through Postman', () => {
    check(postmanCollectionBundle(JSON.parse(JSON.stringify(buildPostmanCollection('API', '', original, strip, true))), 'collection-2', 'API').requests);
  });

  it('through Insomnia', () => {
    check(insomniaRequestsFromResources(JSON.parse(JSON.stringify(buildInsomniaExport('API', '', original, strip, true))), 'collection-2', 'API'));
  });
});

describe('MQTT requests survive export and import', () => {
  const mqtt = {
    ...mqttConfig(), version: '3.1.1' as const, clientId: 'sensor-{{id}}', cleanSession: false, keepAliveSec: 15, autoReconnect: true,
    topic: 'devices/1/cmd', qos: 1 as const, retain: true, format: 'json' as const,
    topics: [{ name: 'devices/+/status', qos: 2 as const, enabled: true, description: 'Status of every device' }],
    properties: { ...mqttConfig().properties, contentType: 'application/json', userProperties: [{ key: 'trace', value: '1', enabled: true }] },
    will: { ...mqttConfig().will, enabled: true, topic: 'devices/1/status', payload: 'offline', qos: 1 as const, retain: true },
    savedMessages: [{ id: 'm1', name: 'Reboot', topic: 'devices/1/cmd', payload: '{"op":"reboot"}', format: 'json' as const, qos: 1 as const, retain: false }],
  };
  const original = [richRequest('q', { requestType: 'mqtt', url: 'mqtts://broker.local:8883', bodyType: 'text', bodyContent: '{"op":"ping"}', params: [], mqtt })];
  const check = (imported: SavedRequest[]) => {
    expect(imported).toHaveLength(1);
    expect(imported[0].requestType).toBe('mqtt');
    expect(imported[0].url).toBe('mqtts://broker.local:8883');
    expect(imported[0].bodyContent).toBe('{"op":"ping"}');
    expect(imported[0].mqtt).toEqual(mqtt);
  };

  it('through Postman', () => {
    const exported = JSON.parse(JSON.stringify(buildPostmanCollection('API', '', original, strip, true)));
    check(postmanCollectionBundle(exported, 'collection-2', 'API').requests);
  });

  it('through Insomnia', () => {
    const exported = JSON.parse(JSON.stringify(buildInsomniaExport('API', '', original, strip, true)));
    check(insomniaRequestsFromResources(exported, 'collection-2', 'API'));
  });
});
