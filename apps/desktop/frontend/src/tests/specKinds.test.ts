import { describe, expect, it } from 'vitest';
import paymentsV1 from './fixtures/payments-v1.json';
import paymentsV2 from './fixtures/payments-v2.json';
import { apiSpecIsCallable, apiSpecNewerVersion, apiSpecOperationCount, normalizeWorkspaceApiSpecs, requestUsesSpec, specReferenceId, specWireSources } from '../lib/apiSpecs';
import { buildApiReference, operationDetail, referenceCoverage, schemaDetail, schemaUsage } from '../lib/apiReference';
import { compareSpecs, requestsFromSpec } from '../lib/specRequests';

function events(protocol: string, address = 'orders', extra: Record<string, unknown> = {}) {
  return {
    asyncapi: '3.0.0',
    info: { title: 'Order events', version: '1.3.0' },
    servers: { main: { host: 'localhost:9092', protocol } },
    channels: { orders: { address, messages: { placed: { name: 'OrderPlaced', headers: { type: 'object', properties: { trace: { type: 'string' } } }, payload: { $ref: '#/components/schemas/Order' } } } } },
    operations: {
      onPlaced: { action: 'send', channel: { $ref: '#/channels/orders' }, summary: 'Order placed' },
      place: { action: 'receive', channel: { $ref: '#/channels/orders' }, summary: 'Place an order' },
    },
    components: { schemas: { Order: { type: 'object', required: ['id'], properties: { id: { type: 'integer' } } } } },
    ...extra,
  };
}

const collection = (requests: ReturnType<typeof requestsFromSpec>['requests']) => requests.map(request => ({ ...request, collectionId: 'c' }));

describe('proto specs', () => {
  it('reads services, streams and fields', () => {
    const model = buildApiReference(paymentsV1);
    expect(model.kind).toBe('proto');
    expect(model.tags.map(tag => [tag.name, tag.description])).toEqual([['payments.v1.Payments', 'Moves money between accounts.']]);
    expect(model.operations.map(operation => `${operation.method} ${operation.summary}`)).toEqual(['UNARY Create', 'UNARY Cancel', 'SERVER Watch']);
    const detail = operationDetail(model, 'payments.v1.Payments/Create')!;
    const [request, response] = detail.sections;
    expect(request.contents[0].rows.find(row => row.name === 'accountId')).toMatchObject({ type: 'string', description: 'Account to charge.', constraints: ['field 1', 'account_id'] });
    expect(request.contents[0].rows.find(row => row.name === 'card')?.constraints).toContain('one of target');
    expect(response.contents[0].rows.find(row => row.name === 'total')).toMatchObject({ refName: 'common.v1.Money', constraints: ['field 4'] });
    expect(JSON.parse(request.contents[0].example)).toMatchObject({ accountId: '', amount: '0' });
    expect(schemaDetail(model, 'payments.v1.Status')?.name).toBe('payments.v1.Status');
    expect(schemaUsage(model, 'common.v1.Money')).toHaveLength(3);
    expect(apiSpecOperationCount(paymentsV1)).toBe(3);
  });

  it('builds a request per method that reads the spec', () => {
    const { requests, variables } = requestsFromSpec(paymentsV1, 'payments', 'c', 'Payments');
    expect(variables.map(row => [row.key, row.value])).toEqual([['grpcTarget', 'localhost:50051']]);
    expect(requests[0]).toMatchObject({ requestType: 'grpc', url: '{{grpcTarget}}', grpcMethod: 'payments.v1.Payments/Create', grpcProtoFilePath: 'spec:payments', folderPath: [] });
    expect(requests[0].settings.grpcUseReflection).toBe(false);
    expect(requestUsesSpec(requests[0], 'payments')).toBe(true);
    expect([...referenceCoverage(buildApiReference(paymentsV1), requests, 'c').keys()]).toHaveLength(3);
  });

  it('compares versions and names the requests they touch', () => {
    const { requests } = requestsFromSpec(paymentsV1, 'payments', 'c', 'Payments');
    const changes = compareSpecs(paymentsV1, paymentsV2, requests);
    expect(changes.map(change => [change.kind, change.title, change.requests.length])).toEqual([['removed', 'Cancel', 1], ['changed', 'Create', 1], ['added', 'Refund', 0]]);
    expect(changes[1].details[0]).toBe('Request: amount: string · int64 → common.v1.Money');
    expect(compareSpecs(paymentsV1, paymentsV1, requests)).toEqual([]);
  });

  it('says when an added field is required', () => {
    const next = events('kafka', 'orders', { components: { schemas: { Order: { type: 'object', required: ['id', 'currency'], properties: { id: { type: 'integer' }, currency: { type: 'string' }, note: { type: 'string' } } } } } });
    const change = compareSpecs(events('kafka'), next, []).find(item => item.title === 'Place an order');
    expect(change?.details).toEqual(['OrderPlaced: currency added (required)', 'OrderPlaced: note added']);
  });

  it('treats any other commit as newer, whatever its hash looks like', () => {
    expect(apiSpecNewerVersion('version', '99999999', '11111111', 'proto')).toBe('11111111');
    expect(apiSpecNewerVersion('version', '11111111', '11111111', 'proto')).toBe('');
    expect(apiSpecNewerVersion('tag', 'v2.0.0', 'v1.0.0', 'proto')).toBe('');
  });
});

describe('AsyncAPI specs', () => {
  it('says which side Kurlo plays', () => {
    const model = buildApiReference(events('kafka'));
    expect(model.operations.map(operation => [operation.method, operation.path, operation.summary])).toEqual([['SEND', 'orders', 'Order placed'], ['RECEIVE', 'orders', 'Place an order']]);
    const detail = operationDetail(model, 'onPlaced')!;
    expect(detail.note).toBe('The service sends this message. In Kurlo you consume it.');
    expect(detail.sections[0]).toMatchObject({ title: 'OrderPlaced', headers: [{ name: 'trace' }] });
    expect(detail.sections[0].contents[0].rows[0]).toMatchObject({ name: 'id', required: true });
    expect(schemaUsage(model, 'Order')).toEqual(['onPlaced', 'place']);
  });

  it.each(['kafka', 'nats', 'amqp', 'mqtt'])('covers every operation with %s requests', protocol => {
    const spec = events(protocol, 'orders.{region}'.replaceAll('.', protocol === 'mqtt' ? '/' : '.'));
    const requests = collection(requestsFromSpec(spec, 'events', 'c', 'Events').requests);
    expect(new Set(requests.map(request => request.requestType))).toEqual(new Set([protocol]));
    expect([...referenceCoverage(buildApiReference(spec), requests, 'c').keys()].sort()).toEqual(['onPlaced', 'place']);
  });

  it('links Kafka messages to the spec and picks the codec of the payload', () => {
    const plain = requestsFromSpec(events('kafka'), 'events', 'c', 'Events').requests;
    expect(plain.map(request => request.kafka?.schemaPath || request.kafka?.topics?.[0]?.schemaPath)).toEqual(['spec:events', 'spec:events']);
    const encoded = events('kafka', 'orders', { channels: { orders: { address: 'orders', messages: { placed: { name: 'OrderPlaced', payload: { schemaFormat: 'application/vnd.apache.avro;version=1.9.0', schema: { type: 'record', name: 'Order', fields: [] } } } } } } });
    const produce = requestsFromSpec(encoded, 'events', 'c', 'Events').requests.find(request => request.kafka?.mode === 'produce');
    expect(produce?.kafka).toMatchObject({ format: 'avro', schemaSource: 'file', schemaPath: 'spec:events' });
    const section = operationDetail(buildApiReference(encoded), 'place')!.sections[0].contents[0];
    expect(section).toMatchObject({ mediaType: 'application/vnd.apache.avro;version=1.9.0', rows: [] });
    expect(section.example).toContain('"record"');
  });

  it('keeps a spec for a protocol without requests to read', () => {
    const spec = events('redis');
    expect(apiSpecIsCallable(spec)).toBe(false);
    expect(operationDetail(buildApiReference(spec), 'onPlaced')!.note).toBe('The service sends this message. Kurlo has no redis requests, so it is here to read.');
  });
});

describe('spec references', () => {
  const apiSpecs = normalizeWorkspaceApiSpecs({
    sources: [{ id: 'git', git: 'ssh://host/contracts.git', protoPaths: ['./proto/', 'proto'] }, { id: 'disk', file: '{{dir}}/a.proto' }],
    specs: [{ id: 'payments', kind: 'proto', source: 'git', path: 'payments.proto', version: '3f9a1c2e4b7d' }, { id: 'local', kind: 'proto', source: 'disk' }, { id: 'rest', kind: 'openapi', source: 'git', path: 'a.yaml' }],
  });

  it('keeps the kind and the import paths of saved specs', () => {
    expect(apiSpecs?.sources[0].protoPaths).toEqual(['proto']);
    expect(apiSpecs?.specs.map(spec => spec.kind)).toEqual(['proto', 'proto', undefined]);
  });

  it('sends only the specs a request names, with variables filled in', () => {
    expect(specReferenceId(' spec:payments ')).toBe('payments');
    expect(specReferenceId('protos/spec.proto')).toBe('');
    const wire = specWireSources(apiSpecs, ['spec:payments', 'spec:{{which}}', 'spec:gone', 'a.proto'], value => value.replace('{{which}}', 'local').replace('{{dir}}', '/tmp'));
    expect(wire).toEqual({
      payments: { name: 'payments', kind: 'proto', git: 'ssh://host/contracts.git', follow: 'version', branch: '', path: 'payments.proto', version: '3f9a1c2e4b7d', protoPaths: ['proto'] },
      local: { name: expect.any(String), kind: 'proto', file: '/tmp/a.proto' },
    });
  });
});
