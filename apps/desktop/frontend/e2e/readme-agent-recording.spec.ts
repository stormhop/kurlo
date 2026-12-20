import { execSync } from 'node:child_process';
import { test, expect, type Page } from '@playwright/test';
import { installKurloBridge, type E2EWindow } from './support/bridge';
import { installAgentBridge } from './support/agent';

const videoDir = process.env.KURLO_README_AGENT_VIDEO ?? '';
const width = 1280;
const height = 720;

const store = {
  collections: [{ id: 'col-shop', workspaceId: 'workspace-e2e', name: 'Shop API' }],
  requests: [
    { id: 'req-list', collectionId: 'col-shop', collection: 'Shop API', folderPath: ['Orders'], name: 'List orders', requestType: 'http', method: 'GET', url: '{{baseUrl}}/orders?status=open', auth: { type: 'none' } },
    { id: 'req-get', collectionId: 'col-shop', collection: 'Shop API', folderPath: ['Orders'], name: 'Get order', requestType: 'http', method: 'GET', url: '{{baseUrl}}/orders/{{orderId}}', auth: { type: 'none' } },
    { id: 'req-create', collectionId: 'col-shop', collection: 'Shop API', folderPath: ['Orders'], name: 'Create order', requestType: 'http', method: 'POST', url: '{{baseUrl}}/orders', auth: { type: 'none' } },
    { id: 'req-cancel', collectionId: 'col-shop', collection: 'Shop API', folderPath: ['Orders'], name: 'Cancel order', requestType: 'http', method: 'DELETE', url: '{{baseUrl}}/orders/{{orderId}}', auth: { type: 'none' } },
  ],
  environments: [{ id: 'env-local', workspaceId: 'workspace-e2e', name: 'Local', values: [{ id: 1, key: 'baseUrl', value: 'http://localhost:8080', enabled: true }] }],
};

const connection = { id: 'c1', kind: 'anthropic', label: 'Anthropic', baseUrl: 'https://api.anthropic.com/v1', model: 'claude-sonnet-5-5', hasKey: true, keyHint: 'sk-ant-…XYZ', default: true, provider: 'anthropic' };

async function installCursor(page: Page) {
  await page.addInitScript(() => {
    window.addEventListener('DOMContentLoaded', () => {
      const cursor = document.createElement('div');
      cursor.innerHTML = '<svg width="18" height="22" viewBox="0 0 18 22"><path d="M1 1v17l4.5-4.2 3 6.7 2.6-1.1-3-6.6H14L1 1z" fill="#fff" stroke="#000" stroke-width="1.2" stroke-linejoin="round"/></svg>';
      cursor.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transform:translate(-100px,-100px)';
      document.body.appendChild(cursor);
      window.addEventListener('mousemove', event => { cursor.style.transform = `translate(${event.clientX - 1}px, ${event.clientY - 1}px)`; }, true);
    });
  });
}

async function moveTo(page: Page, selector: ReturnType<Page['locator']>) {
  const box = await selector.boundingBox();
  if (!box) throw new Error('No box to move to');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 24 });
}

test.describe('README agent recording', () => {
  test.use({ colorScheme: 'dark' });
  test('records the agent adding tests for the README', async ({ browser }) => {
    test.skip(!videoDir, 'Set KURLO_README_AGENT_VIDEO to record the README agent video');
    test.setTimeout(120_000);
    const version = execSync('git describe --tags --abbrev=0', { encoding: 'utf8' }).trim().replace(/^v/, '');
    const context = await browser.newContext({ viewport: { width, height }, colorScheme: 'dark', recordVideo: { dir: videoDir, size: { width, height } } });
    const page = await context.newPage();
    await installKurloBridge(page, '', 'darwin/e2e', false, store);
    await installAgentBridge(page, [connection]);
    await installCursor(page);
    await page.addInitScript((version) => {
      const app = (window as E2EWindow).go!.api!.App as Record<string, unknown>;
      app.AppInfo = async () => ({ name: 'Kurlo', version, runtime: 'darwin/e2e', goVersion: 'e2e' });
      const e2e = window.__kurloE2E as unknown as Record<string, unknown> & { emit: (name: string, payload: unknown) => void; store: { workspaces?: Array<{ name: string }> } };
      for (const workspace of e2e.store.workspaces ?? []) workspace.name = 'Acme';
      app.TestAiConnection = async () => ({ ok: true, models: [{ id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', recommended: true, weakTools: false }] });
      const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
      const usage = (input: number, output: number) => ({ input, output, cacheRead: 0, cacheWrite: 0, reasoning: 0 });
      const http = { statusCode: 200, status: '200 OK', headers: [] };
      const chats: Array<Record<string, unknown>> = [];
      let release: (() => void) | null = null;
      app.AgentChats = async (workspaceId: string) => chats.filter(chat => chat.workspaceId === workspaceId).map(chat => ({ id: chat.id, title: chat.title, workspaceId: chat.workspaceId, createdAt: chat.createdAt, updatedAt: chat.updatedAt }));
      app.AgentChat = async (id: string) => structuredClone(chats.find(chat => chat.id === id));
      app.AnswerAgentApproval = async (id: string, decision: string) => {
        e2e.emit('agent:approval-closed', { id, chatId: 'chat-1', decision });
        release?.();
        return { ok: true };
      };
      app.SendAgentMessage = async (input: Record<string, string>) => {
        const sessionId = 'chat-1';
        const turnId = input.turnId;
        const stream = async (step: number, index: number, text: string) => {
          const words = text.split(/(?<= )/);
          for (let i = 0; i < words.length; i += 3) {
            e2e.emit('ai:deltas', { sessionId, turnId, deltas: [{ sessionId, step, index, type: 'text', text: words.slice(i, i + 3).join('') }] });
            await wait(55);
          }
        };
        const intro = "I'll read the Orders folder first, then run it on Local to see real responses.";
        const listCall = { type: 'tool_use', id: 'call_1', name: 'list_requests', input: '{"collection":"Shop API","folder":"Orders"}' };
        const listResult = { type: 'tool_result', id: 'call_1', name: 'list_requests', server: 'Kurlo', text: '[{"name":"List orders"},{"name":"Get order"},{"name":"Create order"},{"name":"Cancel order"}]' };
        const runCall = { type: 'tool_use', id: 'call_2', name: 'run_collection', input: '{"collection":"Shop API","folder":"Orders","environment":"Local"}' };
        const runResult = { type: 'tool_result', id: 'call_2', name: 'run_collection', server: 'Kurlo', text: '{"passed":0,"failed":0,"requests":4}' };
        const middle = 'All four respond. None has a test yet. Cancel order returns **409** for an order that is already shipped, so I\'ll accept both 200 and 409 there.';
        const applyCall = { type: 'tool_use', id: 'call_3', name: 'apply_changes', input: '{"collection":"Shop API"}' };
        const applyResult = { type: 'tool_result', id: 'call_3', name: 'apply_changes', server: 'Kurlo', text: '{"changed":4}' };
        const rerunCall = { type: 'tool_use', id: 'call_4', name: 'run_collection', input: '{"collection":"Shop API","folder":"Orders","environment":"Local"}' };
        const rerunResult = { type: 'tool_result', id: 'call_4', name: 'run_collection', server: 'Kurlo', text: '{"passed":6,"failed":0,"requests":4}' };
        const finalText = 'Done. **6 tests across 4 requests, all passing** on Local.\n\n- Create order now saves `orderId`, so Get and Cancel run in order.\n- The tests are plain `pm.test`, saved in the request YAML files. Review them in your next PR.';

        await wait(700);
        await stream(0, 0, intro);
        e2e.emit('ai:deltas', { sessionId, turnId, deltas: [{ sessionId, step: 0, index: 1, type: 'tool_use', id: 'call_1', name: 'list_requests', input: listCall.input }] });
        e2e.emit('ai:step', { sessionId, turnId, step: { index: 0, blocks: [{ type: 'text', text: intro }, listCall], toolResults: [], stopReason: 'tool_use', model: 'claude-sonnet-5-5', usage: usage(2100, 60), hasUsage: true, http } });
        await wait(500);
        e2e.emit('ai:tool', { sessionId, turnId, step: 0, block: listResult });
        e2e.emit('ai:step', { sessionId, turnId, step: { index: 1, blocks: [runCall], toolResults: [], stopReason: 'tool_use', model: 'claude-sonnet-5-5', usage: usage(2600, 40), hasUsage: true, http } });
        await wait(1300);
        e2e.emit('ai:tool', { sessionId, turnId, step: 1, block: runResult });
        await stream(2, 0, middle);
        e2e.emit('ai:step', { sessionId, turnId, step: { index: 2, blocks: [{ type: 'text', text: middle }, applyCall], toolResults: [], stopReason: 'tool_use', model: 'claude-sonnet-5-5', usage: usage(3900, 420), hasUsage: true, http } });
        const yaml = (name: string, url: string, method: string, tests: string) => {
          const before = `version: 1\nrequest:\n    name: ${name}\n    method: ${method}\n    url: '${url}'\n`;
          return { before, after: `${before}    testScriptJs: |\n${tests}` };
        };
        const change = (name: string, method: string, url: string, count: number, tests: string) => ({
          path: `workspaces/Acme/collections/Shop-API/requests/Orders/${name.replace(' ', '-')}.yml`,
          ...yaml(name, url, method, tests),
          summary: { kind: 'request', name, location: 'Shop API / Orders', detail: `${method} ${url}`, fields: [{ label: `Tests (${count})`, change: 'added' }] },
        });
        const changes = [
          change('List orders', 'GET', '{{baseUrl}}/orders?status=open', 2, '        pm.test("status is 200", () => pm.response.to.have.status(200))\n        pm.test("returns a list", () => pm.expect(pm.response.json()).to.be.an("array"))\n'),
          change('Get order', 'GET', '{{baseUrl}}/orders/{{orderId}}', 2, '        pm.test("status is 200", () => pm.response.to.have.status(200))\n        pm.test("returns the order", () => pm.expect(pm.response.json().id).to.eql(pm.environment.get("orderId")))\n'),
          change('Create order', 'POST', '{{baseUrl}}/orders', 1, '        pm.test("status is 201", () => pm.response.to.have.status(201))\n        pm.environment.set("orderId", pm.response.json().id)\n'),
          change('Cancel order', 'DELETE', '{{baseUrl}}/orders/{{orderId}}', 1, '        pm.test("status is 200 or 409", () => pm.expect(pm.response.code).to.be.oneOf([200, 409]))\n'),
        ];
        await new Promise<void>(resolve => {
          release = resolve;
          e2e.emit('agent:approval', { id: 'approval-1', chatId: sessionId, turnId, toolUseId: 'call_3', tool: 'apply_changes', kind: 'write', arguments: applyCall.input, reason: 'Adds tests to 4 requests in Shop API / Orders.', changes });
        });
        e2e.emit('ai:tool', { sessionId, turnId, step: 2, block: applyResult });
        e2e.emit('ai:step', { sessionId, turnId, step: { index: 3, blocks: [rerunCall], toolResults: [], stopReason: 'tool_use', model: 'claude-sonnet-5-5', usage: usage(4400, 40), hasUsage: true, http } });
        await wait(1300);
        e2e.emit('ai:tool', { sessionId, turnId, step: 3, block: rerunResult });
        await stream(4, 0, finalText);
        e2e.emit('ai:step', { sessionId, turnId, step: { index: 4, blocks: [{ type: 'text', text: finalText }], toolResults: [], stopReason: 'end_turn', model: 'claude-sonnet-5-5', usage: usage(4800, 360), hasUsage: true, http } });
        const now = Date.now();
        const messages = [
          { role: 'user', blocks: [{ type: 'text', text: input.text }] },
          { role: 'assistant', blocks: [{ type: 'text', text: intro }, listCall] },
          { role: 'tool', blocks: [listResult] },
          { role: 'assistant', blocks: [runCall] },
          { role: 'tool', blocks: [runResult] },
          { role: 'assistant', blocks: [{ type: 'text', text: middle }, applyCall] },
          { role: 'tool', blocks: [applyResult] },
          { role: 'assistant', blocks: [rerunCall] },
          { role: 'tool', blocks: [rerunResult] },
          { role: 'assistant', blocks: [{ type: 'text', text: finalText }] },
        ];
        const chat = { id: sessionId, workspaceId: input.workspaceId, title: 'Add tests to every request in Shop API / Orders', workspace: '/e2e', createdAt: now, updatedAt: now, collection: input.collection, environment: input.environment, connectionId: input.connectionId, model: 'claude-sonnet-5-5', messages, usage: usage(14800, 920), allowedTools: [] };
        chats.splice(0, chats.length, chat);
        return { chat: structuredClone(chat), messages, steps: [], text: finalText, usage: usage(14800, 920), hasUsage: true, warnings: [] };
      };
    }, version);

    await page.goto('/');
    await page.mouse.move(width / 2, height / 2);
    await page.getByRole('button', { name: 'Agent', exact: true }).click();
    const composer = page.getByRole('textbox', { name: 'Message the agent' });
    await expect(composer).toBeVisible();
    await page.waitForTimeout(1200);
    await moveTo(page, composer);
    await composer.click();
    await page.keyboard.type('Add tests to every request in Shop API / Orders and run them on Local', { delay: 32 });
    await page.waitForTimeout(400);
    await composer.press('Enter');

    const apply = page.getByRole('button', { name: 'Apply', exact: true });
    await expect(apply).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(900);
    const firstChange = page.locator('.agent-approval').getByText('List orders').first();
    if (await firstChange.count()) {
      await moveTo(page, firstChange);
      await firstChange.click();
      await page.waitForTimeout(1600);
    }
    await moveTo(page, apply);
    await page.waitForTimeout(300);
    await apply.click();
    await expect(page.getByText('6 tests across 4 requests, all passing')).toBeVisible({ timeout: 20_000 });
    await page.mouse.move(width * 0.62, height * 0.25, { steps: 20 });
    await page.waitForTimeout(3500);
    await context.close();
  });
});
