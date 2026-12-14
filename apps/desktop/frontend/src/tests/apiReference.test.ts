import { describe, expect, it } from 'vitest';
import { buildApiReference, filterReferenceOperations, operationDetail, referenceCoverage, schemaDetail, schemaRows, schemaUsage } from '../lib/apiReference';
import type { SavedRequest } from '../lib/types/models';

const spec = {
  openapi: '3.1.0',
  info: { title: 'Orders API', version: '2.4.0', description: 'Orders.' },
  servers: [{ url: 'https://{region}.orders.test/v1', variables: { region: { default: 'eu' } } }],
  tags: [{ name: 'Payments', description: 'Money' }, { name: 'Orders' }],
  paths: {
    '/orders': {
      parameters: [{ name: 'X-Trace', in: 'header', schema: { type: 'string' } }],
      post: {
        tags: ['Orders'],
        summary: 'Create order',
        operationId: 'createOrder',
        security: [{ bearer: [] }],
        parameters: [{ $ref: '#/components/parameters/Idempotency' }],
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/NewOrder' } } } },
        responses: {
          201: { description: 'Created', content: { 'application/json': { schema: { $ref: '#/components/schemas/Order' }, example: { id: 'o1' } } }, headers: { Location: { schema: { type: 'string', format: 'uri' } } } },
          409: { $ref: '#/components/responses/Conflict' },
        },
      },
      get: { tags: ['Orders'], summary: 'List orders', deprecated: true, parameters: [{ name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 } }], responses: { 200: { description: 'ok', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Order' } } } } } } },
    },
    '/health': { get: { summary: 'Health', responses: { 204: { description: 'ok' } } } },
  },
  webhooks: { 'order.paid': { post: { summary: 'Order paid', requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/Order' } } } }, responses: { 200: { description: 'ok' } } } } },
  components: {
    parameters: { Idempotency: { name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', format: 'uuid' } } },
    responses: { Conflict: { description: 'Duplicate key', content: { 'application/json': { schema: { $ref: '#/components/schemas/Problem' } } } } },
    schemas: {
      NewOrder: {
        type: 'object',
        required: ['items'],
        properties: {
          items: { type: 'array', minItems: 1, items: { $ref: '#/components/schemas/Item' } },
          promoCode: { type: ['string', 'null'], description: 'Optional code' },
          status: { type: 'string', enum: ['draft', 'placed'] },
        },
      },
      Order: { allOf: [{ $ref: '#/components/schemas/NewOrder' }, { type: 'object', required: ['id'], properties: { id: { type: 'string', readOnly: true }, parent: { $ref: '#/components/schemas/Order' } } }] },
      Item: { type: 'object', properties: { sku: { type: 'string' }, quantity: { type: 'integer', minimum: 1, maximum: 99 } } },
      Problem: { oneOf: [{ $ref: '#/components/schemas/Item' }, { type: 'object', title: 'Plain', properties: { detail: { type: 'string' } } }] },
      Unused: { type: 'string' },
    },
  },
};

describe('buildApiReference', () => {
  const model = buildApiReference(spec);

  it('groups operations by tag in the declared order', () => {
    expect(model.title).toBe('Orders API');
    expect(model.version).toBe('2.4.0');
    expect(model.servers).toEqual(['https://eu.orders.test/v1']);
    expect(model.tags.map(tag => [tag.name, tag.operations.map(operation => operation.key)])).toEqual([
      ['Orders', ['GET /orders', 'POST /orders']],
      ['Other', ['GET /health']],
    ]);
    expect(model.webhooks.map(operation => operation.key)).toEqual(['WEBHOOK order.paid']);
  });

  it('merges path and operation parameters and resolves references', () => {
    const create = operationDetail(model, 'POST /orders')!;
    expect(create.parameters.map(parameter => [parameter.location, parameter.name, parameter.required, parameter.type])).toEqual([
      ['header', 'X-Trace', false, 'string'],
      ['header', 'Idempotency-Key', true, 'string · uuid'],
    ]);
    expect(create.security).toEqual(['bearer']);
    expect(create.requestBody?.required).toBe(true);
    expect(create.requestBody?.contents[0].schemaName).toBe('NewOrder');
    expect(create.responses.map(response => [response.status, response.description])).toEqual([['201', 'Created'], ['409', 'Duplicate key']]);
    expect(create.responses[0].contents[0].example).toBe('{\n  "id": "o1"\n}');
    expect(create.responses[0].headers[0]).toMatchObject({ name: 'Location', type: 'string · uri' });
    expect(model.operations.find(operation => operation.key === 'GET /orders')?.deprecated).toBe(true);
    expect(operationDetail(model, 'GET /missing')).toBeNull();
    expect(operationDetail(model, 'POST /orders')).toBe(create);
  });

  it('lists fields with types, constraints, enums and recursion', () => {
    const body = operationDetail(model, 'POST /orders')!.requestBody!.contents[0].rows;
    expect(body.map(row => [row.depth, row.name, row.type, row.required])).toEqual([
      [0, 'items', 'array of Item', true],
      [1, 'sku', 'string', false],
      [1, 'quantity', 'integer', false],
      [0, 'promoCode', 'string · nullable', false],
      [0, 'status', 'string', false],
    ]);
    expect(body[0].constraints).toEqual(['items 1–∞']);
    expect(body[0].refName).toBe('Item');
    expect(body[2].constraints).toEqual(['≥ 1', '≤ 99']);
    expect(body[4].enumValues).toEqual(['draft', 'placed']);
    const order = schemaDetail(model, 'Order')!;
    expect(order.rows.map(row => row.name)).toContain('id');
    const parent = order.rows.find(row => row.name === 'parent')!;
    expect(parent.cyclic).toBe(true);
    expect(order.rows.filter(row => row.name === 'parent')).toHaveLength(1);
  });

  it('shows oneOf variants and where schemas are used', () => {
    const problem = schemaDetail(model, 'Problem')!;
    expect(problem.rows.filter(row => row.depth === 0).map(row => row.name)).toEqual(['one of: Item', 'one of: Plain']);
    expect(schemaUsage(model, 'Item')).toEqual(['GET /orders', 'POST /orders', 'WEBHOOK order.paid']);
    expect(schemaUsage(model, 'Order')).toEqual(['GET /orders', 'POST /orders', 'WEBHOOK order.paid']);
    expect(schemaUsage(model, 'Problem')).toEqual(['POST /orders']);
    expect(schemaUsage(model, 'Unused')).toEqual([]);
  });

  it('reads Swagger 2 body and form parameters', () => {
    const swagger = buildApiReference({
      swagger: '2.0', info: { title: 'Pets', version: '1' }, host: 'pets.test', basePath: '/v2', schemes: ['http'],
      paths: {
        '/pets': { post: { consumes: ['application/json'], parameters: [{ in: 'body', name: 'pet', required: true, schema: { $ref: '#/definitions/Pet' } }], responses: { 200: { description: 'ok', schema: { $ref: '#/definitions/Pet' } } } } },
        '/upload': { post: { parameters: [{ in: 'formData', name: 'file', type: 'file', required: true }], responses: { 200: { description: 'ok' } } } },
      },
      definitions: { Pet: { type: 'object', properties: { name: { type: 'string' } } } },
    });
    expect(swagger.servers).toEqual(['http://pets.test/v2']);
    const create = operationDetail(swagger, 'POST /pets')!;
    expect(create.requestBody?.contents[0]).toMatchObject({ mediaType: 'application/json', schemaName: 'Pet' });
    expect(create.responses[0].contents[0].schemaName).toBe('Pet');
    expect(operationDetail(swagger, 'POST /upload')?.requestBody?.contents[0].rows[0]).toMatchObject({ name: 'file', required: true });
    expect(swagger.schemaNames.map(name => [name, schemaUsage(swagger, name)])).toEqual([['Pet', ['POST /pets']]]);
  });
});

describe('coverage and search', () => {
  it('counts requests linked to each operation of the collection', () => {
    const model = buildApiReference(spec);
    const request = (id: string, openapi: string, collectionId = 'c1') => ({ id, openapi, collectionId }) as SavedRequest;
    const coverage = referenceCoverage(model, [request('r1', 'POST /orders'), request('r2', 'POST /orders'), request('r3', 'GET /orders', 'other'), request('r4', 'GET /gone')], 'c1');
    expect([...coverage.entries()].map(([key, list]) => [key, list.map(item => item.id)])).toEqual([['POST /orders', ['r1', 'r2']]]);
  });

  it('filters by path, summary, method, operationId and tag', () => {
    const operations = buildApiReference(spec).operations;
    expect(filterReferenceOperations(operations, 'createorder').map(operation => operation.key)).toEqual(['POST /orders']);
    expect(filterReferenceOperations(operations, 'health').map(operation => operation.key)).toEqual(['GET /health']);
    expect(filterReferenceOperations(operations, ' ').length).toBe(3);
  });

  it('stops at the row limit for huge schemas', () => {
    const properties = Object.fromEntries(Array.from({ length: 600 }, (_, index) => [`f${index}`, { type: 'string' }]));
    expect(schemaRows({ type: 'object', properties }, {})).toHaveLength(401);
  });
});

describe('large specs', () => {
  it('builds the reference and opens an operation and a schema within a frame budget', () => {
    const schemas: Record<string, unknown> = {};
    for (let i = 0; i < 1500; i++) {
      schemas[`S${i}`] = { type: 'object', properties: { a: { type: 'string' }, next: { $ref: `#/components/schemas/S${(i + 1) % 1500}` }, list: { type: 'array', items: { $ref: `#/components/schemas/S${(i + 7) % 1500}` } } } };
    }
    const paths: Record<string, unknown> = {};
    for (let i = 0; i < 2500; i++) {
      paths[`/r${i}/{id}`] = {
        get: { tags: [`T${i % 40}`], summary: `Get ${i}`, responses: { 200: { description: 'ok', content: { 'application/json': { schema: { $ref: `#/components/schemas/S${i % 1500}` } } } } } },
        post: { tags: [`T${i % 40}`], summary: `Create ${i}`, requestBody: { content: { 'application/json': { schema: { $ref: `#/components/schemas/S${(i * 3) % 1500}` } } } }, responses: { 201: { description: 'ok' } } },
      };
    }
    const started = performance.now();
    const model = buildApiReference({ openapi: '3.0.3', info: { title: 'Big', version: '1' }, paths, components: { schemas } });
    const built = performance.now() - started;
    expect(model.operations).toHaveLength(5000);
    expect(model.schemaNames).toHaveLength(1500);
    const opened = performance.now();
    expect(operationDetail(model, 'POST /r100/{id}')?.requestBody?.contents[0].rows.length).toBeGreaterThan(0);
    expect(schemaDetail(model, 'S5')?.rows.length).toBeGreaterThan(0);
    expect(schemaUsage(model, 'S5').length).toBe(5000);
    const detailed = performance.now() - opened;
    expect(built).toBeLessThan(250);
    expect(detailed).toBeLessThan(400);
  });
});
