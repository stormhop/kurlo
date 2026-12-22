import { describe, expect, it } from 'vitest';
import { backend, TestApp } from './support/appIntegration';
import { convertInsomniaTemplates } from '../lib/insomniaV5';
import { detectImportSource } from '../lib/importSource';
import type { SavedRequest } from '../lib/types/models';

const COLLECTION = `type: collection.insomnia.rest/5.0
schema_version: "5.1"
name: Shop API
meta:
  id: wrk_1
  description: Orders and users
collection:
  - name: Ping
    url: "{{ _.base_url }}/ping"
    meta:
      id: req_2
      sortKey: 20
    method: GET
    settings:
      renderRequestBody: true
      encodeUrl: false
      followRedirects: "off"
      cookies:
        send: false
        store: true
  - name: Orders
    meta:
      id: fld_1
      sortKey: 10
    environment:
      tenant: acme
    headers:
      - name: X-Tenant
        value: "{{ _.tenant }}"
    authentication:
      type: bearer
      token: "{{ _['token'] }}"
    scripts:
      preRequest: insomnia.environment.set("a", insomnia.baseEnvironment.get("b"));
    children:
      - name: Create order
        url: "{{ _.base_url }}/orders/:id"
        meta:
          id: req_1
          description: Creates an order
        method: POST
        body:
          mimeType: application/json
          text: |-
            {
              "code": "{% prompt 'One-time code', 'Code', '', '', false, true %}",
              "ref": "{% uuid 'v4' %}"
            }
        parameters:
          - name: dryRun
            value: "true"
            disabled: true
        pathParameters:
          - name: id
            value: "42"
        scripts:
          afterResponse: |-
            insomnia.test("ok", () => {
              insomnia.expect(insomnia.response.code).to.eql(201);
            });
      - name: Public
        url: https://shop.test/public
        meta:
          id: req_3
        method: GET
        authentication:
          type: none
  - name: Live
    url: wss://shop.test/live
    meta:
      id: ws-req_1
      sortKey: 30
    body:
      value: hello
      mode: text/plain
  - name: Events
    url: https://shop.test
    meta:
      id: socketio-req_1
      sortKey: 40
    eventListeners:
      - id: e1
        eventName: orders
        isOpen: true
    body:
      eventName: join
      ack: true
      args:
        - id: a1
          value: '{"room":1}'
          mode: application/json
  - name: Get item
    url: grpc://shop.test:50051
    meta:
      id: greq_1
      sortKey: 50
    protoMethodName: /shop.Inventory/GetItem
    body:
      text: '{"id":1}'
  - name: Viewer
    url: https://shop.test/graphql
    meta:
      id: req_4
      sortKey: 60
    method: POST
    body:
      mimeType: application/graphql
      text: '{"query":"query Viewer { viewer { id } }","variables":{"a":1},"operationName":"Viewer"}'
headers:
  - name: X-Client
    value: insomnia
authentication:
  type: oauth2
  grantType: authorization_code
  authorizationUrl: https://id.shop.test/auth
  accessTokenUrl: https://id.shop.test/token
  clientId: shop
  usePkce: true
  audience: orders
environments:
  name: Base Environment
  meta:
    id: env_1
  data:
    base_url: https://shop.test
    limits:
      page: 20
  confidentialKeys: []
  subEnvironments:
    - name: Staging
      meta:
        id: env_2
        sortKey: 1
      data:
        base_url: https://staging.shop.test
        token: s3cret
      confidentialKeys:
        - token
`;

function newApp() {
  backend.state.savedStores = [];
  return new TestApp() as TestApp & Record<string, any>;
}

describe('Insomnia v5 import', () => {
  it('recognises v5 files by their type', () => {
    expect(detectImportSource('shop.yaml', COLLECTION)).toBe('insomnia');
    expect(detectImportSource('shop.yaml', 'type: object\nname: x\n')).toBeNull();
  });

  it('converts template references and the tags Kurlo has an equivalent for', () => {
    expect(convertInsomniaTemplates("{{ _.host.base }}/{{_['a b']}}/{{ plain }}")).toBe('{{host.base}}/{{a b}}/{{ plain }}');
    expect(convertInsomniaTemplates("{% now 'unix', '' %} {% now 'iso-8601' %}")).toBe('{{$timestamp}} {{$isoTimestamp}}');
    expect(convertInsomniaTemplates("{% response 'body', 'req_1' %}")).toBe("{% response 'body', 'req_1' %}");
  });

  it('leaves long unfinished templates alone without slowing down', () => {
    const started = performance.now();
    for (const text of [`{{_${'.!'.repeat(5000)}`, `{% uuid${' '.repeat(5000)}`]) expect(convertInsomniaTemplates(text)).toBe(text);
    expect(performance.now() - started).toBeLessThan(1000);
    expect(convertInsomniaTemplates('{%- uuid -%}')).toBe('{{$guid}}');
  });

  it('imports requests, folders, defaults and environments, and saves them', async () => {
    const app = newApp();
    const count = await app.importCollectionPayload(COLLECTION, 'shop.yaml', 'insomnia');
    expect(count).toBe(7);
    expect(app.collectionImportSummary).toBe('Imported 7 requests and 2 environments');

    const byName = (name: string) => app.requests.find((request: SavedRequest) => request.name === name) as SavedRequest;
    expect(app.requests.map((request: SavedRequest) => request.name)).toEqual(['Create order', 'Public', 'Ping', 'Live', 'Events', 'Get item', 'Viewer']);

    const order = byName('Create order');
    expect(order).toMatchObject({ method: 'POST', url: '{{base_url}}/orders/:id', folderPath: ['Orders'], bodyType: 'json', requestNotes: 'Creates an order' });
    expect(order.auth.type).toBe('inherit');
    expect(order.pathParams?.[0]).toMatchObject({ key: 'id', value: '42' });
    expect(order.params[0]).toMatchObject({ key: 'dryRun', enabled: false });
    expect(order.bodyContent).toContain('"code": "{{?Code}}"');
    expect(order.bodyContent).toContain('"ref": "{{$guid}}"');
    expect(order.testScriptJs).toContain('pm.expect(pm.response.code)');
    expect(order.vars?.find(row => row.key === 'tenant')?.value).toBe('acme');

    expect(byName('Public').auth.type).toBe('none');
    expect(byName('Ping').settings).toMatchObject({ followRedirects: false, encodeUrlAutomatically: false, disableCookieJar: true });
    expect(byName('Live')).toMatchObject({ requestType: 'ws', bodyContent: 'hello' });
    expect(byName('Events')).toMatchObject({ requestType: 'socketio', sioEventName: 'join', sioAck: true });
    expect(byName('Events').sioArgs?.[0]).toMatchObject({ content: '{"room":1}', bodyType: 'json' });
    expect(byName('Events').sioEvents?.[0].key).toBe('orders');
    expect(byName('Get item')).toMatchObject({ requestType: 'grpc', grpcMethod: 'shop.Inventory/GetItem', bodyContent: '{"id":1}' });
    expect(byName('Viewer').requestType).toBe('graphql');
    expect(JSON.parse(byName('Viewer').bodyContent)).toMatchObject({ query: 'query Viewer { viewer { id } }', operationName: 'Viewer' });

    const [collection] = app.collections;
    expect(collection).toMatchObject({ name: 'Shop API', description: 'Orders and users' });
    expect(collection.defaults.headers[0]).toMatchObject({ key: 'X-Client', value: 'insomnia' });
    expect(collection.defaults.auth).toMatchObject({ type: 'oauth2', oauth2GrantType: 'authorization_code', oauth2AuthURL: 'https://id.shop.test/auth', oauth2Audience: 'orders', oauth2UsePKCE: true });
    expect(collection.folderDefaults[0]).toMatchObject({ path: ['Orders'], preRequestScriptJs: 'pm.environment.set("a", pm.environment.get("b"));' });
    expect(collection.folderDefaults[0].auth).toMatchObject({ type: 'bearer', bearerToken: '{{token}}' });
    expect(collection.folderDefaults[0].headers[0]).toMatchObject({ key: 'X-Tenant', value: '{{tenant}}' });

    const [base, staging] = app.environments.slice(-2);
    expect(base.name).toBe('Shop API');
    expect(base.values.map((row: { key: string; value: string }) => [row.key, row.value])).toEqual(expect.arrayContaining([['base_url', 'https://shop.test'], ['limits.page', '20']]));
    expect(staging).toMatchObject({ name: 'Staging', parentId: base.id });
    expect(staging.values.find((row: { key: string }) => row.key === 'token')).toMatchObject({ value: 's3cret', secret: true });

    const persisted = backend.state.savedStores.at(-1);
    expect(persisted?.requests).toHaveLength(7);
    expect(persisted?.environments?.map((environment: { name: string }) => environment.name)).toEqual(expect.arrayContaining(['Shop API', 'Staging']));
  });

  it('imports an environment file without creating a collection', async () => {
    const app = newApp();
    const before = app.collections.length;
    await app.importCollectionPayload('type: environment.insomnia.rest/5.0\nname: Shared\nenvironments:\n  name: Production\n  data:\n    host: https://shop.test\n', 'env.yaml', 'insomnia');
    expect(app.collections).toHaveLength(before);
    expect(app.environments.at(-1)).toMatchObject({ name: 'Production' });
    expect(app.collectionImportSummary).toBe('Imported 1 environment');
  });

  it('says what it cannot import', async () => {
    const app = newApp();
    await expect(app.importCollectionPayload('type: mock.insomnia.rest/5.0\nname: Mock\n', 'mock.yaml', 'insomnia')).rejects.toThrow(/mock server/);
  });
});

describe('Insomnia prompt tags', () => {
  it('keeps the default value unless it is a template', () => {
    expect(convertInsomniaTemplates("{% prompt 'Order id', 'Order id', '77', '', false, true %}")).toBe('{{?Order id=77}}');
    expect(convertInsomniaTemplates("{% prompt 'Code', '', '' %}")).toBe('{{?Code}}');
    expect(convertInsomniaTemplates("{% prompt 'Order', 'Order', '{{ _.order }}' %}")).toBe('{{?Order}}');
  });
});
