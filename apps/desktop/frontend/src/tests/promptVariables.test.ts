import { describe, expect, it, vi } from 'vitest';
import { backend, httpResponse, row, TestApp } from './support/appIntegration';
import { collectPromptVariables, parsePromptVariable } from '../lib/promptVariables';
import { paramsFromUrl } from '../lib/queryParams';
import type { HttpRequest } from '../lib/backend';

async function appWith(url: string) {
  backend.state.savedStores = [];
  backend.state.sentHttpRequests = [];
  backend.state.environment = {};
  backend.state.globals = {};
  const app = new TestApp() as TestApp & Record<string, any>;
  app.prompts.push('Shop');
  await app.createCollection();
  await app.createNewRequest(app.collections[0].id);
  app.url = url;
  app.method = 'GET';
  await app.saveActiveRequest();
  const sent: HttpRequest[] = [];
  backend.sendHttpRequest.mockImplementation(async request => {
    sent.push(request);
    return httpResponse(200, { ok: true });
  });
  return { app, sent };
}

describe('values asked for on send', () => {
  it('parses a label and a default', () => {
    expect(parsePromptVariable(' ?One-time code ')).toEqual({ key: '?One-time code', label: 'One-time code', fallback: '' });
    expect(parsePromptVariable('?Size=20')).toEqual({ key: '?Size=20', label: 'Size', fallback: '20' });
    expect(parsePromptVariable('size')).toBeNull();
    expect(parsePromptVariable('?')).toBeNull();
  });

  it('finds prompts inside variables and asks once per label', () => {
    expect(collectPromptVariables(['{{host}}/{{?Id}}', '{{ ?Id=7 }}', '{{missing}}'], { host: 'https://{{?Region}}.test' })).toEqual([
      { keys: ['?Region'], label: 'Region', fallback: '' },
      { keys: ['?Id', '?Id=7'], label: 'Id', fallback: '7' },
    ]);
  });

  it('does not take the question mark for the start of the query', () => {
    expect(paramsFromUrl('https://shop.test/{{?Id}}?size={{?Size=20}}', []).filter(param => param.key).map(param => [param.key, param.value])).toEqual([['size', '{{?Size=20}}']]);
  });

  it('asks before sending, uses the answers and offers them again', async () => {
    const { app, sent } = await appWith('https://shop.test/orders/{{?Order}}?size={{?Size=20}}');
    app.openFieldsDialog = vi.fn(async () => ['42', '50']);
    await app.runActiveRequest();
    expect(app.openFieldsDialog).toHaveBeenCalledWith('Enter values', expect.any(String), [{ label: 'Order', value: '' }, { label: 'Size', value: '20' }], 'Send');
    expect(sent[0].templateValues).toMatchObject({ '?Order': '42', '?Size=20': '50' });
    expect(sent[0].scriptEnvironment).not.toHaveProperty('?Order');

    app.openFieldsDialog = vi.fn(async () => null);
    await app.runActiveRequest();
    expect(app.openFieldsDialog).toHaveBeenCalledWith(expect.any(String), expect.any(String), [{ label: 'Order', value: '42' }, { label: 'Size', value: '50' }], 'Send');
    expect(sent).toHaveLength(1);
    expect(JSON.stringify(backend.state.savedStores.at(-1))).toContain('{{?Order}}');
  });

  it('ignores disabled rows and an unused body, and asks nothing without prompts', async () => {
    const { app, sent } = await appWith('https://shop.test/orders');
    app.reqHeaders = [{ ...row('X-Code', '{{?Code}}'), enabled: false }];
    app.openFieldsDialog = vi.fn(async () => []);
    await app.runActiveRequest();
    expect(app.openFieldsDialog).not.toHaveBeenCalled();
    expect(sent).toHaveLength(1);
  });

  it('asks once for a collection run', async () => {
    const { app, sent } = await appWith('https://shop.test/{{?Order}}');
    app.openFieldsDialog = vi.fn(async () => ['42']);
    await app.startCollectionRunner('Shop', [app.requests[0], { ...app.requests[0], id: 'second' }]);
    expect(app.openFieldsDialog).toHaveBeenCalledTimes(1);
    expect(sent.map(request => request.templateValues?.['?Order'])).toEqual(['42', '42']);
  });
});
