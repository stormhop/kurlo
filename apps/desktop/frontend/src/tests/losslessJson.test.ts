import { describe, expect, it } from 'vitest';
import { buildInsomniaExport } from '../lib/insomnia';
import { buildGraphQLRequestBody, parseGraphQLPayload, serializeGraphQLPayload } from '../lib/graphql';
import { JsonNumber, parseLosslessJson, stringifyLosslessJson } from '../lib/losslessJson';
import { makeCollection, normalizeSavedRequest } from '../lib/normalizers';
import { buildOpenApiExport } from '../lib/openapi';
import { openCollectionBundleFromFiles } from '../lib/opencollection';
import { postmanBodyFromKurlo } from '../lib/postman';
import { parseRunnerDataFile } from '../lib/runnerData';

const BIG = '12345678901234567890';
const keep = (source: string) => source;

function request(fields: Record<string, unknown>) {
  const collection = makeCollection('workspace', 'API');
  return normalizeSavedRequest({ id: 'one', name: 'One', method: 'POST', url: 'https://api.example.test/one', collectionId: collection.id, ...fields }, [collection], 'workspace');
}

describe('number-preserving JSON', () => {
  it('writes every number the way it was typed', () => {
    const source = `{"id":${BIG},"price":1.10,"huge":1e400,"zero":-0,"plain":7,"list":[9007199254740993],"text":"${BIG} \\" 1.10"}`;
    expect(stringifyLosslessJson(parseLosslessJson(source))).toBe(source);
  });

  it('keeps ordinary numbers as numbers and rejects invalid JSON', () => {
    expect(parseLosslessJson('{"a":1,"b":[2.5,"3"]}')).toEqual({ a: 1, b: [2.5, '3'] });
    expect(parseLosslessJson('1.10')).toEqual(new JsonNumber('1.10'));
    expect(() => parseLosslessJson('{"a":01}')).toThrow();
    expect(() => parseLosslessJson(`{"a":"${'x'.repeat(100_000)}`)).toThrow();
  });

  it('reads long and heavily escaped strings in linear time', () => {
    const source = `{"plain":"${'!'.repeat(2_000_000)}","escaped":"${'\\"'.repeat(500_000)}","id":${BIG}}`;
    const started = performance.now();
    expect(stringifyLosslessJson(parseLosslessJson(source)) === source).toBe(true);
    expect(performance.now() - started).toBeLessThan(3000);
  });

  it('does not mistake text for a number', () => {
    const source = `{"a":"\uE000${BIG}","b":${BIG},"\uE000\uE000":"\uE000\uE000"}`;
    expect(stringifyLosslessJson(parseLosslessJson(source))).toBe(source);
  });
});

describe('large numbers in requests', () => {
  const json = request({ bodyType: 'json', rawBodyType: 'json', bodyContent: `{"id":${BIG},"price":1.10,"password":"hunter2"}` });
  const graphql = request({
    requestType: 'graphql', bodyType: 'graphql',
    bodyContent: serializeGraphQLPayload({ query: 'query A($id: ID) { a(id: $id) }', variables: `{"id":${BIG}}`, operationName: '' }),
  });

  it('stay exact in a Postman export, with secrets still removed', () => {
    const raw = postmanBodyFromKurlo(json, keep)?.raw ?? '';
    expect(raw).toContain(`"id": ${BIG}`);
    expect(raw).toContain('"price": 1.10');
    expect(raw).not.toContain('hunter2');
    expect(postmanBodyFromKurlo(json, keep, true)?.raw).toContain(`"id": ${BIG}`);
    expect(postmanBodyFromKurlo(graphql, keep)?.graphql?.variables).toContain(BIG);
  });

  it('stay exact in Insomnia and OpenAPI exports', () => {
    const insomnia = stringifyLosslessJson(buildInsomniaExport('API', '', [json, graphql], keep), 2);
    expect(insomnia).toContain(`\\"id\\": ${BIG}`);
    expect(insomnia).toContain(`"id": ${BIG}`);
    const openapi = stringifyLosslessJson(buildOpenApiExport('openapi3', 'API', '', [json], keep), 2);
    expect(openapi).toContain(`"id": ${BIG}`);
    expect(openapi).toContain('"price": 1.10');
    expect(JSON.parse(openapi).paths['/one'].post.requestBody.content['application/json'].schema.properties.id).toEqual({ type: 'integer' });
  });

  it('stay exact in the GraphQL request that is sent', () => {
    expect(buildGraphQLRequestBody(parseGraphQLPayload(graphql.bodyContent))).toContain(`{"id":${BIG}}`);
  });

  it('stay exact in runner data files', () => {
    expect(parseRunnerDataFile(`[{"id":${BIG},"price":1.10,"nested":{"id":${BIG}}}]`, 'rows.json')).toEqual([
      { id: BIG, price: '1.10', nested: `{"id":${BIG}}` },
    ]);
    expect(() => parseRunnerDataFile(`[${BIG}]`, 'rows.json')).toThrow('Runner data row 1 must be an object.');
  });
});

describe('Bruno form bodies', () => {
  const load = (body: string) => openCollectionBundleFromFiles([
    { path: 'bruno.json', content: '{"name":"Forms"}' },
    { path: 'Login.bru', content: `meta {\n  name: Login\n  type: http\n}\n\npost {\n  url: https://api.example.test/login\n  ${body}` },
  ], 'collection', 'Fallback', 'workspace').requests[0];

  it.each([
    ['formUrlEncoded', 'form-urlencoded', 'urlencoded'],
    ['multipartForm', 'multipart-form', 'form'],
  ])('keeps the fields of body: %s', (mode, block, bodyType) => {
    const imported = load(`body: ${mode}\n  auth: none\n}\n\nbody:${block} {\n  user: ada\n  ~debug: 1\n}\n`);
    expect(imported.bodyType).toBe(bodyType);
    expect(imported.formRows.filter(row => row.key).map(row => [row.key, row.value, row.enabled])).toEqual([['user', 'ada', true], ['debug', '1', false]]);
  });

  it('keeps files and content types of multipart fields', () => {
    const imported = load(`body: multipartForm\n  auth: none\n}\n\nbody:multipart-form {\n  photo: @file(img/a.png|b.png) @contentType(image/png)\n  meta: {"a":1} @contentType(application/json)\n}\n`);
    expect(imported.formRows.filter(row => row.key).map(row => [row.key, row.value, Boolean(row.isFile), row.contentType])).toEqual([
      ['photo', 'img/a.png', true, 'image/png'],
      ['photo', 'b.png', true, 'image/png'],
      ['meta', '{"a":1}', false, 'application/json'],
    ]);
  });

  it('keeps large numbers in GraphQL variables', () => {
    const imported = load(`body: graphql\n  auth: none\n}\n\nbody:graphql {\n  query A { a }\n}\n\nbody:graphql:vars {\n  {"id":${BIG}}\n}\n`);
    expect(imported.bodyContent).toContain(BIG);
  });
});
