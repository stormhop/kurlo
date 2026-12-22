import { describe, expect, it } from 'vitest';
import {
  apiSpecAttention,
  apiSpecFileEntries,
  apiSpecGroupAttention,
  apiSpecForFile,
  apiSpecCandidateGroup,
  apiSpecHasOperations,
  apiSpecOperationCount,
  apiSpecNameHints,
  filterApiSpecs,
  normalizeApiSpecSource,
  withApiSpecIgnore,
  apiSpecId,
  apiSpecLocation,
  apiSpecNameFromPath,
  apiSpecSourceLabel,
  apiSpecNewerVersion,
  apiSpecSilentChange,
  compareApiSpecVersions,
  normalizeWorkspaceApiSpecs,
  withApiSpecFollow,
  withApiSpecSource,
  withApiSpecVersion,
  withoutApiSpec,
  withoutApiSpecSource,
} from '../lib/apiSpecs';
import { normalizeWorkspace } from '../lib/normalizers';
import { normalizeOpenApiSource } from '../lib/openapiSource';

const contracts = { id: 'contracts', name: 'contracts', git: 'ssh://git@bitbucket.test/arch/contracts.git', follow: 'version' as const };

describe('workspace API specs', () => {
  it('keeps valid sources and specs and drops broken ones', () => {
    const normalized = normalizeWorkspaceApiSpecs({
      sources: [
        { id: 'contracts', git: ' ssh://git@bitbucket.test/arch/contracts.git ', follow: 'weird', branch: 'main', url: 'ignored' },
        { id: 'partner', url: 'https://partner.test/openapi.json', headers: [{ key: 'Authorization', value: 'Bearer {{token}}', enabled: true }] },
        { id: 'empty' },
        { id: 'contracts', file: 'dup.yaml' },
      ],
      specs: [
        { id: 'billing', source: 'contracts', path: './billing/openapi.yaml', version: '1.4.0' },
        { id: 'nopath', source: 'contracts' },
        { id: 'orphan', source: 'missing', path: 'x.yaml' },
        { id: 'partner', source: 'partner', path: 'ignored.yaml' },
      ],
    });
    expect(normalized?.sources).toEqual([
      { id: 'contracts', name: 'contracts', git: 'ssh://git@bitbucket.test/arch/contracts.git', follow: 'version', branch: 'main' },
      { id: 'partner', name: 'openapi.json', url: 'https://partner.test/openapi.json', headers: [expect.objectContaining({ key: 'Authorization', value: 'Bearer {{token}}' })] },
    ]);
    expect(normalized?.specs).toEqual([
      { id: 'billing', name: 'billing', source: 'contracts', path: 'billing/openapi.yaml', version: '1.4.0' },
      { id: 'partner', name: 'openapi.json', source: 'partner' },
    ]);
    expect(normalizeWorkspaceApiSpecs({ sources: [], specs: [] })).toBeUndefined();
  });

  it('round-trips through the workspace normalizer', () => {
    const apiSpecs = { sources: [contracts], specs: [{ id: 'billing', name: 'Billing API', source: 'contracts', path: 'billing/openapi.yaml', version: '1.4.0' }] };
    const workspace = normalizeWorkspace({ id: 'w1', name: 'Team', apiSpecs });
    expect(workspace.apiSpecs).toEqual(apiSpecs);
    expect(normalizeWorkspace(workspace)).toEqual(workspace);
    expect('apiSpecs' in normalizeWorkspace({ id: 'w2', name: 'Solo' })).toBe(false);
  });

  it('links a collection by spec id without a source', () => {
    expect(normalizeOpenApiSource({ spec: 'billing', intervalMinutes: 30, headers: [{ key: 'X', value: '1', enabled: true }] })).toEqual({ source: '', spec: 'billing', intervalMinutes: 30 });
    expect(normalizeOpenApiSource({ source: '', spec: '' })).toBeUndefined();
  });

  it('names sources and specs from their addresses', () => {
    expect(apiSpecSourceLabel({ id: '', name: '', git: 'git@github.com:team/contracts.git' })).toBe('contracts');
    expect(apiSpecSourceLabel({ id: '', name: '', git: 'https://gitverse.ru/team/api-specs/' })).toBe('api-specs');
    expect(apiSpecNameFromPath('billing/openapi.yaml')).toBe('billing');
    expect(apiSpecNameFromPath('specs/payments-v2.json')).toBe('payments-v2');
    expect(apiSpecId('Billing API', ['billing-api'])).toBe('billing-api-2');
    expect(apiSpecId('???', [])).toBe('spec');
  });

  it('builds the git location from the source and the pinned version', () => {
    const spec = { id: 'billing', name: 'Billing', source: 'contracts', path: 'billing/openapi.yaml', version: '1.4.0' };
    expect(apiSpecLocation({ ...contracts, branch: 'develop' }, spec)).toEqual({ repo: contracts.git, follow: 'version', branch: 'develop', path: 'billing/openapi.yaml', version: '1.4.0' });
    expect(apiSpecLocation(contracts, spec, '1.5.0').version).toBe('1.5.0');
  });

  it('edits the list without touching other sources', () => {
    const base = withApiSpecSource(undefined, contracts, [{ id: 'billing', name: 'Billing', source: 'contracts', path: 'billing/openapi.yaml', version: '1.4.0' }]);
    const withPartner = withApiSpecSource(base, { id: 'partner', name: 'Partner', url: 'https://p.test/spec.json' }, [{ id: 'partner', name: 'Partner', source: 'partner' }]);
    expect(withPartner.sources.map(source => source.id)).toEqual(['contracts', 'partner']);
    expect(withApiSpecVersion(withPartner, 'billing', '1.5.0').specs[0].version).toBe('1.5.0');
    expect('version' in withApiSpecVersion(withPartner, 'billing', '').specs[0]).toBe(false);
    const tagged = withApiSpecFollow(withPartner, 'contracts', 'tag', 'ignored-for-tags');
    expect(tagged.sources[0]).toMatchObject({ follow: 'tag', branch: 'ignored-for-tags' });
    expect('version' in tagged.specs[0]).toBe(false);
    expect(withoutApiSpec(withPartner, 'billing')?.specs.map(spec => spec.id)).toEqual(['partner']);
    expect(withoutApiSpecSource(withPartner, 'contracts')?.sources.map(source => source.id)).toEqual(['partner']);
    expect(withoutApiSpecSource(base, 'contracts')).toBeUndefined();
  });
});

describe('versions', () => {
  it('compares semantic versions and keeps other labels last', () => {
    expect(compareApiSpecVersions('1.10.0', '1.9.3')).toBe(1);
    expect(compareApiSpecVersions('v2.0.0', '2.0.0')).toBe(0);
    expect(compareApiSpecVersions('1.0.0', '1.0.0-rc.1')).toBe(1);
    expect(compareApiSpecVersions('1.0.0-rc.2', '1.0.0-rc.10')).toBe(-1);
    expect(compareApiSpecVersions('draft', '0.0.1')).toBe(-1);
  });

  it('reports a newer version against the pinned one', () => {
    expect(apiSpecNewerVersion('version', '2.4.0', '2.5.0')).toBe('2.5.0');
    expect(apiSpecNewerVersion('version', '2.4.0', '2.3.0')).toBe('');
    expect(apiSpecNewerVersion('version', '2.4.0', '2.4.0')).toBe('');
    expect(apiSpecNewerVersion('tag', 'v1.9.0', 'v1.10.0')).toBe('v1.10.0');
    expect(apiSpecNewerVersion('branch', 'main', 'develop')).toBe('');
  });

  it('notices a head that changed while its info.version stayed the same', () => {
    const first = apiSpecSilentChange(undefined, { hash: 'a', version: '1.5.0' });
    expect(first).toEqual({ seen: { hash: 'a', version: '1.5.0' }, changed: false });
    expect(apiSpecSilentChange(first.seen, { hash: 'a', version: '1.5.0' }).changed).toBe(false);
    expect(apiSpecSilentChange(first.seen, { hash: 'b', version: '1.5.0' })).toEqual({ seen: { hash: 'a', version: '1.5.0' }, changed: true });
    expect(apiSpecSilentChange(first.seen, { hash: 'c', version: '1.6.0' })).toEqual({ seen: { hash: 'c', version: '1.6.0' }, changed: false });
  });
});

describe('filterApiSpecs', () => {
  const apiSpecs = {
    sources: [
      { id: 'contracts', name: 'contracts', git: 'ssh://git@bitbucket.kurlo.test/arch/contracts.git' },
      { id: 'petstore', name: 'petstore', url: 'https://petstore.kurlo.test/v3/openapi.json' },
    ],
    specs: [
      { id: 'billing', name: 'Billing API', source: 'contracts', path: 'billing/openapi.yaml', version: '1.4.0' },
      { id: 'orders', name: 'Orders API', source: 'contracts', path: 'orders/openapi.yaml', version: '2.4.0' },
      { id: 'pets', name: 'Swagger Petstore', source: 'petstore', version: '1.0.27' },
    ],
  };

  it('keeps everything without a query', () => {
    expect(filterApiSpecs(apiSpecs, '  ')).toBe(apiSpecs);
    expect(filterApiSpecs(undefined, 'x')).toBeUndefined();
  });

  it('matches a spec by path, name or version and keeps only its source', () => {
    expect(filterApiSpecs(apiSpecs, 'ORDERS/')).toEqual({ sources: [apiSpecs.sources[0]], specs: [apiSpecs.specs[1]] });
    expect(filterApiSpecs(apiSpecs, 'petstore')?.specs.map(spec => spec.id)).toEqual(['pets']);
    expect(filterApiSpecs(apiSpecs, '1.4')?.specs.map(spec => spec.id)).toEqual(['billing']);
  });

  it('keeps every spec of a source whose name matches', () => {
    expect(filterApiSpecs(apiSpecs, 'contracts')?.specs.map(spec => spec.id)).toEqual(['billing', 'orders']);
  });

  it('returns nothing when nothing matches', () => {
    expect(filterApiSpecs(apiSpecs, 'nope')).toEqual({ sources: [], specs: [] });
  });
});

describe('API spec names and candidates', () => {
  it('tells apart specs that share a title by the folders that differ', () => {
    const specs = [
      { id: 'a', name: 'Profile API', source: 's', path: 'user-profile/public/api/api.yaml' },
      { id: 'b', name: 'Profile API', source: 's', path: 'orders/public/api/api.yaml' },
      { id: 'c', name: 'Billing API', source: 's', path: 'billing/public/api/api.yaml' },
      { id: 'd', name: 'Events', source: 's', path: 'events/api.yaml' },
      { id: 'e', name: 'events', source: 's', path: 'events/api-v2.yaml' },
    ];
    expect(apiSpecNameHints(specs)).toEqual({ a: 'user-profile', b: 'orders', d: 'events/api.yaml', e: 'events/api-v2.yaml' });
    expect(apiSpecNameHints(specs.slice(2, 3))).toEqual({});
  });

  it('puts files without operations or webhooks in their own group', () => {
    const base = { path: 'x/api.yaml', kind: 'openapi', operations: 0, refFiles: 0, referencedBy: 0 };
    expect(apiSpecCandidateGroup({ ...base, operations: 3 })).toBe('spec');
    expect(apiSpecCandidateGroup({ ...base, webhooks: 2 })).toBe('spec');
    expect(apiSpecCandidateGroup(base)).toBe('empty');
    expect(apiSpecCandidateGroup({ ...base, kind: 'swagger' })).toBe('empty');
    expect(apiSpecCandidateGroup({ ...base, error: 'broken $ref' })).toBe('spec');
    expect(apiSpecCandidateGroup({ ...base, kind: 'shared', referencedBy: 1 })).toBe('other');
    expect(apiSpecCandidateGroup({ ...base, kind: 'asyncapi' })).toBe('empty');
    expect(apiSpecCandidateGroup({ ...base, kind: 'asyncapi', operations: 1 })).toBe('spec');
    expect(apiSpecCandidateGroup({ ...base, kind: 'proto', messages: 3 })).toBe('empty');
    expect(apiSpecCandidateGroup({ ...base, kind: 'proto', operations: 2 })).toBe('spec');
  });

  it('counts only path operations as something to send', () => {
    expect(apiSpecHasOperations({ paths: { '/me': { get: {} } } })).toBe(true);
    expect(apiSpecHasOperations({ paths: { '/me': { parameters: [] } } })).toBe(false);
    expect(apiSpecHasOperations({ paths: {}, webhooks: { created: { post: {} } } })).toBe(false);
    expect(apiSpecHasOperations(null)).toBe(false);
  });

  it('counts operations the way the reference and the import read them', async () => {
    const { buildApiReference } = await import('../lib/apiReference');
    const { openApiImportFromSpec } = await import('../lib/openapi');
    const spec = {
      openapi: '3.1.0',
      info: { title: 'Refs', version: '1' },
      paths: {
        '/me': { $ref: '#/components/pathItems/Me' },
        '/ping': { get: { $ref: '#/components/x-operations/Ping' }, trace: { responses: {} } },
        '/debug': { trace: { responses: {} } },
      },
      components: {
        pathItems: { Me: { get: { summary: 'Me', responses: {} }, post: { summary: 'Update me', responses: {} } } },
        'x-operations': { Ping: { summary: 'Ping', responses: {} } },
      },
    };
    const imported = openApiImportFromSpec(spec, 'c', 'Refs').requests.map(request => request.openapi).sort();
    const reference = buildApiReference(spec).operations.map(operation => operation.key).sort();
    expect(imported).toEqual(['GET /me', 'GET /ping', 'POST /me']);
    expect(reference).toEqual(imported);
    expect(apiSpecOperationCount(spec)).toBe(3);
    expect(apiSpecHasOperations({ paths: { '/debug': { trace: {} } } })).toBe(false);
  });

  it('keeps a sorted list of ignored files on git sources only', () => {
    expect(normalizeApiSpecSource({ id: 's', git: 'ssh://git@host/repo.git', ignore: ['templates/api.yaml', './poc/api.yaml', 'templates/api.yaml', '', 3] })?.ignore).toEqual(['poc/api.yaml', 'templates/api.yaml']);
    expect(normalizeApiSpecSource({ id: 's', url: 'https://x.test/a.yaml', ignore: ['a.yaml'] })).not.toHaveProperty('ignore');
    const source = { id: 's', name: 's', git: 'ssh://git@host/repo.git', ignore: ['a.yaml'] };
    expect(withApiSpecIgnore(source, [])).toEqual({ id: 's', name: 's', git: 'ssh://git@host/repo.git' });
    expect(withApiSpecIgnore(source, ['b.yaml', 'a.yaml']).ignore).toEqual(['a.yaml', 'b.yaml']);
  });
});

describe('file specs', () => {
  const apiSpecs = {
    sources: [{ id: 'billing', name: 'Billing', file: 'contracts/billing.yaml' }, { id: 'repo', name: 'repo', git: 'ssh://git@example.test/repo.git' }],
    specs: [{ id: 'billing-2', name: 'Billing', source: 'billing' }, { id: 'users', name: 'Users', source: 'repo', path: 'users.yaml' }],
  };

  it('finds the spec added from a file by its stored or absolute path', () => {
    expect(apiSpecForFile(apiSpecs, 'contracts/billing.yaml')?.id).toBe('billing-2');
    expect(apiSpecForFile({ ...apiSpecs, sources: [{ id: 'billing', name: 'Billing', file: '/work/contracts/billing.yaml' }] }, 'contracts/billing.yaml', '/work/contracts/billing.yaml')?.id).toBe('billing-2');
    expect(apiSpecForFile(apiSpecs, 'users.yaml')).toBeUndefined();
    expect(apiSpecForFile(undefined, 'contracts/billing.yaml')).toBeUndefined();
  });

  it('makes a source and a spec with unique ids for each file', () => {
    expect(apiSpecFileEntries(apiSpecs, [{ file: 'contracts/billing/v2.yaml', name: 'Billing' }, { file: 'contracts/orders.yaml', name: 'Orders' }])).toEqual([
      { source: { id: 'billing-3', name: 'Billing', file: 'contracts/billing/v2.yaml' }, specs: [{ id: 'billing-4', name: 'Billing', source: 'billing-3' }] },
      { source: { id: 'orders', name: 'Orders', file: 'contracts/orders.yaml' }, specs: [{ id: 'orders-2', name: 'Orders', source: 'orders' }] },
    ]);
  });
});

describe('spec attention', () => {
  it('puts an unreadable spec above a newer version or a silent change', () => {
    expect(apiSpecAttention({ state: 'ok', newer: '', silent: '' })).toBe('');
    expect(apiSpecAttention({ state: 'ok', newer: '1.5.0', silent: '' })).toBe('warning');
    expect(apiSpecAttention({ state: 'ok', newer: '', silent: '1.4.0' })).toBe('warning');
    expect(apiSpecAttention({ state: 'error', newer: '1.5.0', silent: '' })).toBe('error');
    expect(apiSpecGroupAttention(['', 'warning', 'error'])).toBe('error');
    expect(apiSpecGroupAttention(['', 'warning'])).toBe('warning');
    expect(apiSpecGroupAttention([])).toBe('');
  });
});
