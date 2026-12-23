import { describe, expect, it } from 'vitest';
import { buildInsomniaExport } from '../lib/insomnia';
import { buildGraphQLRequestBody, parseGraphQLPayload, serializeGraphQLPayload } from '../lib/graphql';
import { JsonNumber, parseLosslessJson, stringifyLosslessJson } from '../lib/losslessJson';
import { makeCollection, normalizeSavedRequest } from '../lib/normalizers';
import { buildOpenApiExport } from '../lib/openapi';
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
