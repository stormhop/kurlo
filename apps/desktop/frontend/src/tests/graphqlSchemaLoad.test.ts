import { beforeEach, describe, expect, it, vi } from 'vitest';

const backend = vi.hoisted(() => ({ sendHttpRequest: vi.fn() }));
vi.mock('../lib/backend', async importOriginal => ({ ...(await importOriginal<object>()), ...backend }));

import { vm } from '../lib/stores/app.svelte';

const endpoint = 'https://api.example.test/graphql';
const schema = JSON.stringify({ data: { __schema: { queryType: { name: 'Query' }, types: [{ kind: 'OBJECT', name: 'Query', fields: [{ name: 'viewer', args: [], type: { kind: 'SCALAR', name: 'String' } }] }] } } });

function answer(response: Record<string, unknown>) {
  backend.sendHttpRequest.mockResolvedValueOnce({ statusCode: 200, status: '200 OK', headers: [], body: '', ...response });
}

const sent = () => backend.sendHttpRequest.mock.calls.map(([request]) => request);

beforeEach(() => {
  backend.sendHttpRequest.mockReset();
  vi.stubGlobal('window', { go: { api: { App: { SendRequest: vi.fn() } } } });
  vi.spyOn(vm, 'syncBackendEnvironment').mockResolvedValue(undefined);
  vi.spyOn(vm, 'scheduleActiveRequestPersist').mockImplementation(() => {});
  vm.requestType = 'graphql';
  vm.url = endpoint;
  vm.reqHeaders = [{ id: 1, key: 'apollo-require-preflight', value: 'true', description: '', enabled: true }];
  vm.graphqlSchema = '';
  vm.graphqlSchemaError = '';
  vm.graphqlSchemaStatus = '';
  vm.graphqlSchemaLoading = false;
});

describe('GraphQL introspection', () => {
  it('asks for the whole response and sends the headers of the request', async () => {
    answer({ body: schema });
    await vm.fetchGraphQLSchema();
    expect(vm.graphqlSchemaError).toBe('');
    expect(JSON.parse(vm.graphqlSchema)).toEqual(JSON.parse(schema));
    expect(sent()[0]).toMatchObject({ method: 'POST', wholeBody: true });
    expect(sent()[0].headers).toContainEqual(expect.objectContaining({ key: 'apollo-require-preflight', value: 'true' }));
  });

  it.each([
    ['GraphQL errors', { errors: [{ message: 'Blocked as a potential CSRF' }] }, '400 Bad Request: Blocked as a potential CSRF'],
    ['a message field', { message: 'Token expired' }, '400 Bad Request: Token expired'],
    ['a JSON body without a message', { ok: false }, '400 Bad Request'],
  ])('explains a refused request with %s', async (_name, body, expected) => {
    answer({ statusCode: 400, status: '400 Bad Request', body: JSON.stringify(body) });
    await vm.fetchGraphQLSchema();
    expect(vm.graphqlSchemaError).toBe(expected);
    expect(vm.graphqlSchemaLoading).toBe(false);
  });

  it('keeps the status when an error page is not JSON', async () => {
    answer({ statusCode: 502, status: '502 Bad Gateway', body: '<html>proxy</html>' });
    await vm.fetchGraphQLSchema();
    expect(vm.graphqlSchemaError).toBe('502 Bad Gateway');
  });

  it('names a web page for what it is', async () => {
    answer({ body: '<!DOCTYPE html><html></html>' });
    await vm.fetchGraphQLSchema();
    expect(vm.graphqlSchemaError).toContain('returned a web page');
  });

  it('points at the final address when a redirect dropped the query', async () => {
    answer({
      statusCode: 400,
      status: '400 Bad Request',
      sentRequests: [{ method: 'POST', url: 'http://api.example.test/graphql' }, { method: 'GET', url: `${endpoint}?key=secret` }],
    });
    await vm.fetchGraphQLSchema();
    expect(vm.graphqlSchemaError).toContain(`redirected the request to ${endpoint},`);
    expect(vm.graphqlSchemaError).not.toContain('secret');
  });

  it('accepts a schema that arrives after a redirect', async () => {
    answer({ body: schema, sentRequests: [{ method: 'POST', url: 'http://api.example.test/graphql' }, { method: 'GET', url: endpoint }] });
    await vm.fetchGraphQLSchema();
    expect(vm.graphqlSchemaError).toBe('');
  });

  it('reports a response that broke off and keeps the previous schema', async () => {
    vm.graphqlSchema = 'type Query { old: String }';
    answer({ body: schema.slice(0, 40), error: 'failed to read response body: unexpected EOF' });
    await vm.fetchGraphQLSchema();
    expect(vm.graphqlSchemaError).toBe('failed to read response body: unexpected EOF');
    expect(vm.graphqlSchema).toBe('type Query { old: String }');
  });
});

describe('GraphQL schema from a URL', () => {
  it('imports a schema document without introspection or request headers', async () => {
    answer({ body: 'type Query { viewer: String }' });
    await vm.importGraphQLSchemaFromUrl('https://files.example.test/schema.graphql');
    expect(vm.graphqlSchemaError).toBe('');
    expect(vm.graphqlSchema).toContain('viewer');
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toMatchObject({ method: 'GET', wholeBody: true });
    expect(sent()[0].headers.map((header: { key: string }) => header.key)).toEqual(['Accept']);
  });

  it('uses introspection when the address is the API of the request', async () => {
    answer({ statusCode: 400, status: '400 Bad Request' });
    answer({ body: schema });
    await vm.importGraphQLSchemaFromUrl(` ${endpoint} `);
    expect(sent().map(request => request.method)).toEqual(['GET', 'POST']);
    expect(vm.graphqlSchemaError).toBe('');
    expect(vm.graphqlSchema).toContain('viewer');
    expect(vm.graphqlSchemaLoading).toBe(false);
  });

  it('does not send the request headers to another address', async () => {
    answer({ statusCode: 400, status: '400 Bad Request', body: '{"errors":[{"message":"Send a query"}]}' });
    await vm.importGraphQLSchemaFromUrl('https://other.example.test/graphql');
    expect(sent()).toHaveLength(1);
    expect(vm.graphqlSchemaError).toBe('Failed to load schema: 400 Bad Request: Send a query');
  });

  it('reports a document that broke off', async () => {
    answer({ body: 'type Query { viewer: String }', error: 'failed to read response body: unexpected EOF' });
    await vm.importGraphQLSchemaFromUrl('https://files.example.test/schema.graphql');
    expect(vm.graphqlSchemaError).toContain('unexpected EOF');
    expect(vm.graphqlSchema).toBe('');
  });
});
