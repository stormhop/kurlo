import { describe, expect, it } from 'vitest';
import { createPostmanDiagnostics } from '../lib/postmanDiagnostics';
import { postmanScriptCalls } from '../lib/postmanScriptAnalysis';
import { postmanScriptSignature } from '../lib/postmanReport';
import { postmanCollectionBundle } from '../lib/postman';
import { postmanV3FromFiles } from '../lib/postmanV3';
import { emptyCollectionDefaults } from '../lib/collectionDefaults';
import { DEFAULT_REQUEST_SETTINGS } from '../lib/constants';
import type { Collection, SavedRequest } from '../lib/types/models';

describe('Postman script analysis', () => {
  it('finds direct API calls and ignores text and comments', () => {
    expect(postmanScriptCalls(`// pm.visualizer.set("x")\nconst text = "pm.vault.set(1)"; pm.sendRequest({ url: "x" });`)).toMatchObject([{ name: 'pm.sendRequest', line: 2 }]);
  });

  it('skips calls when pm is locally bound and reports invalid syntax as unknown', () => {
    expect(postmanScriptCalls('const pm = {}; pm.visualizer.set(1)')).toEqual([]);
    expect(postmanScriptCalls('pm.visualizer.set(')).toBeNull();
  });

  it('signs the normalized script and line deterministically', () => {
    expect(postmanScriptSignature('tests', 4, 'x\r\ny')).toBe(postmanScriptSignature('tests', 4, 'x\ny'));
    expect(postmanScriptSignature('tests', 4, 'x\ny')).not.toBe(postmanScriptSignature('pre-request', 4, 'x\ny'));
  });
});

describe('Postman conversion diagnostics', () => {
  it('reports unsupported script APIs and keeps request targets', async () => {
    const diagnostics = createPostmanDiagnostics('collection.json');
    const bundle = postmanCollectionBundle({ info: { name: 'Orders' }, item: [{ name: 'List', request: { url: 'https://example.test', event: [] }, event: [{ listen: 'test', script: { exec: ['pm.visualizer.set("html")'] } }] }] }, 'c1', 'Orders', diagnostics);
    const collection: Collection = { id: 'c1', workspaceId: 'w1', filesystemName: 'orders', collapsed: false, ...bundle };
    const result = await diagnostics.collection(collection, bundle.requests);
    expect(result.collection.requests).toHaveLength(1);
    expect(result.issues).toMatchObject([{ kind: 'unsupported', reason: 'Unsupported Postman script API', ownerId: bundle.requests[0].id, actions: [{ target: { kind: 'request', section: 'scripts', phase: 'tests', line: 1 } }] }]);
  });

  it('reports URL-less skipped requests and V3 file skips', async () => {
    const diagnostics = createPostmanDiagnostics('requests');
    postmanCollectionBundle({ info: { name: 'C' }, item: [{ name: 'Draft', request: { method: 'GET' } }] }, 'c1', 'C', diagnostics);
    diagnostics.addFileSkips([{ path: 'Folder/bad.request.yaml', reason: 'safe' }]);
    expect(diagnostics.skipped()).toHaveLength(1);
    const converted = await diagnostics.collection({ id: 'c1', name: 'C', folderPaths: [], folderDefaults: [], defaults: emptyCollectionDefaults() } as Collection, []);
    expect(converted.issues.filter(issue => issue.kind === 'skipped')).toHaveLength(1);
  });

  it('asks for review when sendRequest is disabled and points to active Vault variable', async () => {
    const diagnostics = createPostmanDiagnostics('collection.json');
    const bundle = postmanCollectionBundle({ info: { name: 'Orders' }, item: [{ name: 'List', request: { url: '{{vault:api_key}}' }, event: [{ listen: 'prerequest', script: { exec: ['pm.sendRequest("x")', 'pm.vault.get("other_key")'] } }] }] }, 'c1', 'Orders', diagnostics);
    const request = { ...bundle.requests[0], settings: { ...DEFAULT_REQUEST_SETTINGS, allowSendRequest: false } } as SavedRequest;
    const collection = { id: 'c1', name: 'Orders', defaults: emptyCollectionDefaults(), folderPaths: [], folderDefaults: [] } as Collection;
    const result = await diagnostics.collection(collection, [request]);
    expect(result.issues.map(issue => issue.reason)).toContain('Script network access is disabled');
    expect(result.issues.flatMap(issue => issue.actions?.map(action => action.target.variable) ?? [])).toEqual(expect.arrayContaining(['api_key', 'other_key']));
  });


  it('produces the Checkout fixture issues with exact v3 request paths', async () => {
    const diagnostics = createPostmanDiagnostics('checkout');
    const files = [
      { path: '.resources/definition.yaml', content: '$kind: collection\nname: Checkout' },
      { path: 'Orders/Get order.request.yaml', content: '$kind: http-request\nmethod: GET\nurl: https://example.test/orders\nscripts:\n  - type: afterResponse\n    code: pm.visualizer.set("html")' },
      { path: 'Orders/Create order.request.yaml', content: '$kind: http-request\nmethod: POST\nurl: https://example.test/orders\nscripts:\n  - type: beforeRequest\n    code: pm.sendRequest("https://example.test/session")' },
      { path: 'Orders/Replay order.request.yaml', content: '$kind: http-request\nmethod: POST' },
      { path: 'Billing/Get payment.request.yaml', content: '$kind: http-request\nmethod: GET\nurl: https://example.test/payments\nauth:\n  type: bearer\n  credentials:\n    token: "{{vault:billingToken}}"' },
      { path: 'Billing/Refund payment.request.yaml', content: '$kind: http-request\nmethod: POST\nurl: https://example.test/refund\nauth:\n  type: bearer\n  credentials:\n    token: "{{vault:billingToken}}"' },
      { path: 'Billing/Publish receipt.request.yaml', content: '$kind: mqtt-request\nurl: mqtt://example.test' },
    ];
    const imported = postmanV3FromFiles(files, 'Checkout', diagnostics);
    const bundle = postmanCollectionBundle(imported.collections[0].payload, 'checkout', 'Checkout', diagnostics);
    const result = await diagnostics.collection({ id: 'checkout', name: 'Checkout', defaults: emptyCollectionDefaults(), folderPaths: [['Orders'], ['Billing']], folderDefaults: [] } as Collection, bundle.requests);
    const allIssues = [...diagnostics.skipped(), ...result.issues];
    expect(allIssues).toHaveLength(5);
    expect(allIssues.map(issue => issue.reason)).toEqual(expect.arrayContaining(['Unsupported Postman script API', 'Script network access is disabled', 'Request has no URL', 'Unsupported MQTT import', 'Postman Vault reference needs a secret provider']));
    expect(allIssues.find(issue => issue.reason === 'Postman Vault reference needs a secret provider')?.related).toHaveLength(2);
    expect(allIssues.find(issue => issue.reason === 'Unsupported MQTT import')?.source).toBe('Billing/Publish receipt.request.yaml');
  });
});
