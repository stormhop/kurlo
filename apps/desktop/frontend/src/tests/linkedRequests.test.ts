import { describe, expect, it } from 'vitest';
import { backend, httpResponse, row, TestApp } from './support/appIntegration';
import { savedRunTargets } from '../lib/linkedRequests';
import { remapNextRequestScript } from '../lib/nextRequestRemap';
import { parseCurl, toCurl } from '../lib/curl';
import { DEFAULT_REQUEST_SETTINGS } from '../lib/constants';
import type { HttpRequest } from '../lib/backend';
import type { RequestSettings } from '../lib/types/models';

async function appWith(names: string[]) {
  backend.state.savedStores = [];
  backend.state.sentHttpRequests = [];
  backend.state.environment = {};
  backend.state.globals = {};
  const app = new TestApp() as TestApp & Record<string, any>;
  app.prompts.push('Shop');
  await app.createCollection();
  const ids: string[] = [];
  for (const name of names) {
    await app.createNewRequest(app.collections[0].id);
    ids.push(app.activeRequestId);
    app.requestName = name;
    app.requestNameAuto = false;
    app.url = `https://shop.test/${name.toLowerCase()}`;
    app.method = 'GET';
    await app.saveActiveRequest();
  }
  return { app, ids };
}

function setSettings(app: Record<string, any>, settings: Partial<RequestSettings>) {
  app.applyRequestSettings({ ...app.currentRequestSettings(), ...settings });
  for (const key of Object.keys(settings)) app.markRequestSettingOverride(key);
}

async function send(app: Record<string, any>) {
  let sent: HttpRequest | undefined;
  backend.sendHttpRequest.mockImplementationOnce(async request => {
    sent = request;
    return httpResponse(200, { ok: true });
  });
  await app.runActiveRequest();
  return sent!;
}

describe('saved requests called from scripts', () => {
  it('reads the names a script calls', () => {
    expect(savedRunTargets(`pm.execution.runRequest('It\\'s'); await pm.execution.runRequest("Auth/Login", {}); pm.execution.runRequest(\`Ping\`)`)).toEqual({ names: ["It's", 'Auth/Login', 'Ping'], dynamic: false });
    expect(savedRunTargets('pm.execution.runRequest(`Login ${stage}`)').dynamic).toBe(true);
  });

  it('sends the called requests and the ones they call, with their own variables', async () => {
    const { app, ids } = await appWith(['Token', 'Login', 'Unused', 'Orders']);
    app.globalVariables = [row('user', 'ann')];
    await app.switchRequest(ids[1]);
    app.preRequestScriptJs = 'pm.execution.runRequest("Token")';
    setSettings(app, { allowSendRequest: true });
    app.url = 'https://shop.test/login?user={{user}}';
    await app.saveActiveRequest();
    await app.switchRequest(ids[3]);
    app.preRequestScriptJs = 'pm.execution.runRequest("Login")';
    await app.saveActiveRequest();
    expect((await send(app)).linkedRequests).toBeUndefined();

    setSettings(app, { allowSendRequest: true });
    await app.saveActiveRequest();
    const sent = await send(app);
    expect(sent.collectionId).toBe(app.collections[0].id);
    expect(sent.linkedRequests?.map(linked => linked.path)).toEqual(['Login', 'Token']);
    expect(sent.linkedRequests?.[0]).toMatchObject({ id: ids[1], collection: 'Shop', request: { url: 'https://shop.test/login?user={{user}}', resolveTemplates: true, templateValues: { user: 'ann' }, allowSendRequest: true } });
    expect(sent.linkedRequests?.[0].request.linkedRequests).toBeUndefined();
  });

  it('sends the whole collection when the name is worked out at run time', async () => {
    const { app } = await appWith(['Login', 'Refund', 'Orders']);
    app.preRequestScriptJs = 'pm.execution.runRequest(pm.environment.get("next"))';
    setSettings(app, { allowSendRequest: true });
    await app.saveActiveRequest();
    expect((await send(app)).linkedRequests?.map(linked => linked.path)).toEqual(expect.arrayContaining(['Login', 'Refund', 'Orders']));
  });

  it('points copied scripts at the copied request', () => {
    expect(remapNextRequestScript('pm.execution.runRequest("a")', new Map([['a', 'b']]), new Set()).script).toBe('pm.execution.runRequest("b")');
  });
});

describe('body compression and host overrides', () => {
  it('saves both settings and sends them', async () => {
    const { app, ids } = await appWith(['Upload', 'Other']);
    await app.switchRequest(ids[0]);
    setSettings(app, { compressRequestBody: true, hostOverrides: 'shop.test={{ip}}' });
    await app.saveActiveRequest();
    await app.switchRequest(ids[1]);
    expect(app.compressRequestBody).toBe(DEFAULT_REQUEST_SETTINGS.compressRequestBody);
    expect(app.hostOverrides).toBe('');
    await app.switchRequest(ids[0]);
    expect(await send(app)).toMatchObject({ compressRequestBody: true, hostOverrides: 'shop.test={{ip}}' });
    expect(backend.state.savedStores.at(-1)?.requests?.find((request: { id: string }) => request.id === ids[0])?.settings).toMatchObject({ compressRequestBody: true, hostOverrides: 'shop.test={{ip}}' });
  });

  it('keeps the flags of a pasted cURL command over the collection settings', async () => {
    const { app } = await appWith(['Pasted']);
    app.applyParsedCurl(parseCurl('curl -k -m 5 --resolve api.test:443:10.0.0.5 https://api.test/'));
    expect(app).toMatchObject({ enableSSLVerification: false, timeoutMs: 5000, hostOverrides: 'api.test:443=10.0.0.5' });
    expect(app.requestSettingsOverrides).toMatchObject({ enableSSLVerification: true, timeoutMs: true, hostOverrides: true });
  });

  it('reads and writes them in cURL', () => {
    expect(parseCurl("curl --resolve 'api.test:443:10.0.0.5' --connect-to 'b.test:80:127.0.0.1:8080' --resolve 'v6.test:443:[::1]' https://api.test/")).toMatchObject({ hostOverrides: 'api.test:443=10.0.0.5, b.test:80=127.0.0.1:8080, v6.test:443=[::1]' });
    const curl = toCurl({ method: 'GET', url: 'https://api.test/', params: [], headers: [], auth: { type: 'none' }, bodyType: 'none', body: '', formData: [], hostOverrides: 'api.test=10.0.0.5, b.test:80=127.0.0.1:8080, c.test=::1' });
    expect(curl).toContain("--connect-to 'api.test::10.0.0.5:'");
    expect(curl).toContain("--connect-to 'b.test:80:127.0.0.1:8080'");
    expect(curl).toContain("--connect-to 'c.test::[::1]:'");
    expect(parseCurl(curl).hostOverrides).toBe('api.test=10.0.0.5, b.test:80=127.0.0.1:8080, c.test=[::1]');
  });
});
