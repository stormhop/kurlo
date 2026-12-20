import { expect, test, type Page } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chooseRequestType } from './support/actions';
import { agentStore, installAgentBridge } from './support/agent';
import { applyTheme } from './support/contrast';
import { installKurloBridge, type E2EWindow } from './support/bridge';
import { reviewShot } from './support/reviewShot';
import { DOCS_VIEWPORT, docsScreenshotDir } from './support/config';
import { captureDocsScreenshot } from './support/screenshots';

const router = {
  id: 'ra', kind: 'routerai', label: 'RouterAI', baseUrl: 'https://routerai.ru/api/v1',
  keyHint: 'sk-…345', model: 'vendor/model-000', default: true, hasKey: true, provider: 'openai',
};

const models = Array.from({ length: 650 }, (_, i) => ({
  id: `vendor/model-${String(i).padStart(3, '0')}`,
  name: i === 649 ? 'Last ' + 'LongName'.repeat(14) : `Vendor: Model ${i}`,
  recommended: i < 10, weakTools: i > 620,
}));

async function shot(page: Page, name: string) {
  await reviewShot(page, { path: join(tmpdir(), `kurlo-routerai-${name}-${test.info().project.name}.png`), animations: 'disabled' });
}

async function setup(page: Page, existing: typeof router[]) {
  await installKurloBridge(page, '', 'browser/e2e', false, agentStore);
  await installAgentBridge(page, existing);
  await page.addInitScript(({ router, models, existing }) => {
    const app = (window as E2EWindow).go.api.App as Record<string, unknown>;
    const connections = existing;
    const state = { status: 'idle', kind: '', authUrl: '' };
    app.AiConnections = async () => ({ connections });
    app.AgentMcpServers = async () => ({ servers: [] });
    app.AiConnectStatus = async () => ({ ...state });
    app.StartAiConnect = async (kind: string) => {
      Object.assign(state, { kind, status: 'waiting', authUrl: 'https://routerai.ru/auth' });
      return { ...state };
    };
    app.ReopenAiConnect = async () => ({ ...state, error: 'Browser unavailable' });
    app.CancelAiConnect = async () => {
      state.status = 'cancelled';
      return { ...state };
    };
    app.TestAiConnection = async () => ({ ok: true, models });
    app.SaveAiConnection = async (input: { id: string; model: string }) => {
      const row = connections.find(item => item.id === input.id);
      if (row) row.model = input.model;
      return { connections };
    };
    app.SetDefaultAiConnection = async (id: string) => {
      for (const item of connections) item.default = item.id === id;
      return { connections };
    };
    app.RemoveAiConnection = async (id: string) => {
      connections.splice(connections.findIndex(item => item.id === id), 1);
      return { connections };
    };
    Object.assign(window, {
      finishRouterAI(success: boolean) {
        if (state.kind !== 'routerai') throw new Error('Expected RouterAI sign-in');
        state.status = success ? 'connected' : 'failed';
        if (success) connections.push({ ...router, default: !connections.length, model: '' });
        window.__kurloE2E.emit('ai:connect', success ? { ...state, connection: router } : { ...state, error: 'RouterAI sign-in was declined.' });
      },
    });
  }, { router, models, existing });
  await page.goto('/');
}

async function finish(page: Page, success: boolean) {
  await page.evaluate(ok => (window as unknown as { finishRouterAI(ok: boolean): void }).finishRouterAI(ok), success);
}

async function settings(page: Page) {
  await page.getByLabel('Settings', { exact: true }).click();
  await page.getByRole('tab', { name: 'AI', exact: true }).click();
  const panel = page.locator('#settings-panel-ai');
  await panel.getByRole('button', { name: /^Kurlo agent:/ }).click();
  return panel;
}

test('starts RouterAI from the agent, reopens, cancels and retries after a declined sign-in', async ({ page }) => {
  await setup(page, []);
  await page.getByRole('button', { name: 'Agent', exact: true }).click();
  const start = page.getByRole('button', { name: /^Connect RouterAI/ });
  await expect(start).toBeVisible();
  await shot(page, 'onboarding');
  await start.click();
  const panel = page.locator('#settings-panel-ai');
  const pending = panel.getByText('Finish signing in in your browser.');
  await expect(pending).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Connect OpenRouter' })).toBeDisabled();
  await panel.getByRole('button', { name: 'Reopen browser' }).click();
  await expect(panel.getByRole('alert')).toHaveText('Browser unavailable');
  await panel.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(pending).toHaveCount(0);
  await shot(page, 'empty');
  const connect = panel.getByRole('button', { name: 'Connect RouterAI' });
  await connect.click();
  await expect(pending).toBeVisible();
  await finish(page, false);
  await expect(panel.getByRole('alert')).toContainText('declined');
  await connect.click();
  await expect(pending).toBeVisible();
  await finish(page, true);
  await expect(panel.getByRole('alert')).toHaveCount(0);
  await expect(panel.getByRole('listitem').filter({ hasText: 'RouterAI' })).toContainText('Default');
});

test('adds RouterAI next to OpenRouter, navigates the full catalog and switches defaults', async ({ page }) => {
  await setup(page, [{ ...router, id: 'or', kind: 'openrouter', label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', keyHint: 'sk-or-…123' }]);
  const panel = await settings(page);
  await panel.getByRole('button', { name: 'Add', exact: true }).click();
  await shot(page, 'add');
  await page.getByRole('menuitem', { name: /RouterAI/ }).click();
  await expect(panel.locator('.ai-waiting-row')).toContainText('RouterAI');
  await finish(page, true);
  const trigger = panel.getByRole('button', { name: 'Model for RouterAI' });
  await expect(trigger).toContainText('Choose a model');
  await trigger.click();
  const menu = panel.getByRole('dialog', { name: 'Model for RouterAI' });
  const input = menu.getByRole('textbox');
  const options = menu.getByRole('option');
  await expect(options).toHaveCount(models.length);
  await shot(page, 'models');
  for (let i = 0; i < 18; i++) await input.press('ArrowDown');
  await expect(options.nth(18)).toBeInViewport({ ratio: 0.95 });
  await input.press('ArrowUp');
  await input.press('Enter');
  await expect(trigger).toContainText(models[17].name);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await input.fill('unknown model');
  await expect(menu.getByText('No model matches.')).toBeVisible();
  await input.fill('vendor 649');
  await expect(options).toHaveCount(1);
  await expect(options).toContainText(['No tools']);
  await input.press('Enter');
  await expect(trigger).toContainText('Last');
  await expect(panel.locator('.ai-connection-row [data-provider="routerai"]')).toBeVisible();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 900, height: 560 });
  await trigger.click();
  await expect(options.last()).toHaveAttribute('aria-selected', 'true');
  await expect(options.last()).toBeInViewport({ ratio: 0.92 });
  await expect(panel.locator('.ai-connection-row [data-provider="routerai"]')).toBeInViewport();
  await expect.poll(() => menu.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await shot(page, 'last');
  await input.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(trigger).toBeFocused();
  const actions = panel.getByRole('button', { name: 'RouterAI options' });
  await actions.click();
  await page.getByRole('menuitem', { name: 'Make default' }).click();
  await expect(panel.locator('.ai-connection-row').filter({ hasText: 'RouterAI' })).toContainText('Default');
  await actions.click();
  await page.getByRole('menuitem', { name: 'Remove…' }).click();
  await panel.getByRole('group', { name: 'Remove RouterAI' }).getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(trigger).toHaveCount(0);
  await expect(panel.locator('.ai-connection-row')).toContainText('OpenRouter');
});

test('filters and reopens the agent picker with a model at the end of the catalog', async ({ page }) => {
  await page.setViewportSize({ width: 1050, height: 645 });
  await setup(page, [router]);
  await page.getByRole('button', { name: 'Agent', exact: true }).click();
  const picker = page.getByRole('button', { name: /^Agent: Kurlo agent/ });
  await picker.click();
  const search = page.getByRole('searchbox', { name: 'Filter RouterAI models' });
  const list = page.getByRole('radiogroup', { name: 'RouterAI model', exact: true });
  await expect(list.getByRole('radio')).toHaveCount(models.length);
  await expect(list).toHaveCSS('overscroll-behavior-y', 'none');
  await search.fill('model-649');
  await expect(list.getByRole('radio')).toHaveCount(1);
  await expect(list.getByRole('radio')).toHaveAccessibleName(/vendor\/model-649/);
  await list.getByRole('radio').click();
  await expect(picker).toContainText('vendor/model-649');
  await picker.click();
  await expect(search).toHaveValue('');
  await expect(list.getByRole('radio').last()).toBeInViewport({ ratio: 0.95 });
  await shot(page, 'agent');
  await page.keyboard.press('Escape');
  await expect(picker).toBeFocused();
});

test('offers RouterAI in the request editor and filters out image-only models', async ({ page }) => {
  await installKurloBridge(page);
  await page.addInitScript(models => {
    const app = (window as E2EWindow).go.api.App as Record<string, unknown>;
    app.SendRequest = async (req: { url: string }) => ({
      statusCode: 200, status: '200 OK', body: JSON.stringify({
        data: req.url === 'https://routerai.ru/api/v1/models' ? [...models, { id: 'image-only', architecture: { output_modalities: ['image'] } }] : [],
      }),
    });
  }, models);
  await page.goto('/');
  await page.getByLabel('New unsaved request').click();
  await chooseRequestType(page, 'AI Request');
  const picker = page.getByRole('button', { name: 'Provider and model' });
  await picker.click();
  for (const name of ['OpenAI', 'Anthropic', 'RouterAI', 'OpenRouter']) {
    await expect(page.getByRole('radio', { name, exact: true }).locator(`[data-provider="${name.toLowerCase()}"]`)).toBeVisible();
  }
  await page.getByRole('radio', { name: 'RouterAI', exact: true }).click();
  await expect(page.getByLabel('Provider base URL')).toHaveValue('https://routerai.ru/api/v1');
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: /^Auth/ }).click();
  await expect(page.locator('#bearer-token')).toHaveValue('{{routeraiApiKey}}');
  await page.locator('#bearer-token').fill('sk-test-only');
  await picker.click();
  await page.getByRole('button', { name: /Load the provider|Try again/ }).click();
  const modelList = page.getByRole('listbox', { name: 'Models' });
  await expect(modelList).toHaveCSS('overscroll-behavior-y', 'none');
  const options = modelList.getByRole('option');
  await expect(options).toHaveCount(models.length);
  await options.last().click();
  await expect(picker).toContainText('vendor/model-649');
  await picker.click();
  await expect(options.last()).toBeInViewport({ ratio: 0.95 });
  await shot(page, 'request');
});

test('does not automatically send a custom key to a different provider', async ({ page }) => {
  await installKurloBridge(page);
  await page.goto('/');
  await page.getByLabel('New unsaved request').click();
  await chooseRequestType(page, 'AI Request');
  await page.getByRole('tab', { name: /^Auth/ }).click();
  await page.locator('#bearer-token').fill('sk-existing-provider');
  const picker = page.getByRole('button', { name: 'Provider and model' });
  await picker.click();
  await page.getByRole('radio', { name: 'RouterAI', exact: true }).click();
  await page.keyboard.press('Escape');
  await picker.click();
  await expect(page.getByRole('button', { name: /Load the provider/ })).toBeVisible();
  expect(await page.evaluate(() => window.__kurloE2E.sentRequests.some(request => request.url.includes('routerai.ru')))).toBe(false);
});

test('shows local provider logos in Settings, the Add menu and the agent picker in both themes', async ({ page }) => {
  const providers = [
    { ...router, id: 'ds', kind: 'compatible', label: 'OpenAI-compatible', baseUrl: 'https://api.deepseek.com/v1', model: 'DeepSeek-V4-Pro' },
    { ...router, id: 'or', kind: 'openrouter', label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', keyHint: 'sk-or-v1-…876', model: 'Anthropic: Claude Haiku 4.5', default: false },
    { ...router, model: 'OpenAI: GPT-5.2 Chat', default: false },
    { ...router, id: 'an', kind: 'anthropic', label: 'Anthropic', baseUrl: 'https://api.anthropic.com/v1', keyHint: 'sk-ant-…456', model: 'Claude Sonnet 4.5', default: false },
    { ...router, id: 'oa', kind: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', keyHint: 'sk-proj-…789', model: 'GPT-4.1', default: false },
  ];
  if (docsScreenshotDir) await page.setViewportSize(DOCS_VIEWPORT);
  await setup(page, providers);
  const panel = await settings(page);
  const logos = panel.locator('.ai-connection-row [data-provider]');
  const names = ['openai', 'openrouter', 'routerai', 'anthropic', 'openai'];
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
    await expect.poll(() => logos.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-provider')))).toEqual(names);
    await expect.poll(() => logos.evaluateAll(nodes => nodes.every(node =>
      node.getBoundingClientRect().width >= 16 && (node instanceof HTMLImageElement
        ? node.complete && node.naturalWidth > 0 && !node.src.startsWith('https://')
        : node instanceof SVGSVGElement && node.getBBox().width > 0),
    ))).toBe(true);
    await expect(logos.nth(1)).toHaveCSS('fill', colorScheme === 'light' ? 'rgb(3, 8, 10)' : 'rgb(252, 252, 254)');
    if (colorScheme === 'light') await captureDocsScreenshot(page, 'settings-ai-models');
    await shot(page, 'logos-' + colorScheme);
  }
  await panel.getByRole('button', { name: 'Add', exact: true }).click();
  const add = page.getByRole('menu', { name: 'Add a model' });
  await expect(add.locator('[data-provider]')).toHaveCount(2);
  await shot(page, 'logos-add');
  await add.getByRole('menuitem', { name: /API key/ }).click();
  const keyForm = panel.getByRole('form', { name: 'Add an API key' });
  const provider = keyForm.getByRole('button', { name: 'Provider: Anthropic' });
  await expect(provider.locator('[data-provider="anthropic"]')).toBeVisible();
  await provider.click();
  const compatible = keyForm.getByRole('option', { name: 'OpenAI-compatible' });
  await expect(compatible.locator('[data-provider="openai"]')).toBeVisible();
  const spacing = await compatible.evaluate(option => {
    const label = option.querySelector('span:last-child')!;
    const text = document.createRange();
    text.selectNodeContents(label);
    const end = text.getBoundingClientRect().right;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    return (option.getBoundingClientRect().right - end) / rem;
  });
  expect(spacing).toBeGreaterThanOrEqual(0);
  expect(spacing).toBeLessThan(1.5);
  await shot(page, 'logos-keys');
  await compatible.click();
  await expect(keyForm.getByRole('button', { name: 'Provider: OpenAI-compatible' }).locator('[data-provider="openai"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).not.toBeVisible();
  await page.getByRole('button', { name: 'Agent', exact: true }).click();
  await page.getByRole('button', { name: /^Agent: Kurlo agent/ }).click();
  const picker = page.locator('.agent-pick-connection [data-provider]');
  await expect.poll(() => picker.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-provider')))).toEqual(names);
  await picker.last().scrollIntoViewIfNeeded();
  await expect(picker.last()).toBeInViewport({ ratio: 0.95 });
  await shot(page, 'logos-picker');
});

test('keeps the model menu and settings still at scroll limits and while filtering', async ({ page }) => {
  await page.setViewportSize({ width: 980, height: 590 });
  const kinds = ['openai', 'anthropic', 'compatible', 'local', 'routerai', 'openrouter'];
  const connections = [...kinds, 'compatible', 'local', 'openai'].map((kind, index) => ({
    ...router, id: String(index), kind, label: `Connection ${index}`, default: index === 0,
  }));
  await setup(page, connections);
  const panel = await settings(page);
  for (const index of kinds.keys()) {
    const trigger = panel.getByRole('button', { name: `Model for Connection ${index}` });
    await trigger.click();
    await expect(panel.getByRole('listbox', { name: 'Models' })).toHaveCSS('overscroll-behavior-y', 'none');
    await page.keyboard.press('Escape');
  }

  const trigger = panel.getByRole('button', { name: 'Model for Connection 5' });
  await trigger.evaluate(node => node.scrollIntoView({ block: 'end' }));
  await trigger.click();
  const menu = panel.getByRole('dialog', { name: 'Model for Connection 5' });
  const input = menu.getByRole('textbox');
  const list = menu.getByRole('listbox');
  const options = list.getByRole('option');
  await expect(menu).toHaveClass(/ai-combo-up/);
  const initial = await menu.boundingBox();
  const scroll = () => panel.evaluate(node => node.scrollTop);
  const initialScroll = await scroll();
  expect(await panel.evaluate(node => node.scrollHeight - node.clientHeight - node.scrollTop)).toBeGreaterThan(100);

  const wheelAtLimit = async (delta: number) => {
    await page.mouse.wheel(0, delta);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    expect(await scroll()).toBe(initialScroll);
    expect(await menu.boundingBox()).toEqual(initial);
  };
  await list.hover();
  await wheelAtLimit(-200);
  expect(await list.evaluate(node => node.scrollTop)).toBe(0);
  await page.mouse.wheel(0, 200);
  await expect.poll(() => list.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
  await list.evaluate(node => { node.scrollTop = node.scrollHeight; });
  await expect(options.last()).toBeInViewport({ ratio: 0.95 });
  await wheelAtLimit(200);
  expect(await list.evaluate(node => Math.abs(node.scrollHeight - node.clientHeight - node.scrollTop))).toBeLessThanOrEqual(1);

  await input.fill('vendor 649');
  await expect(options).toHaveCount(1);
  await options.first().hover();
  await wheelAtLimit(110);
  await shot(page, 'stable-filter');
  await input.fill('no-such-model');
  await expect(menu.getByText('No model matches.')).toBeVisible();
  expect(await menu.boundingBox()).toEqual(initial);
  await input.clear();
  await expect(options).toHaveCount(models.length);
  expect(await menu.boundingBox()).toEqual(initial);
  await expect(options.first()).toBeInViewport({ ratio: 0.95 });
  await shot(page, 'stable-scroll');
});

test('keeps the chat picker inside the conversation when switching to RouterAI with details open', async ({ page }) => {
  await page.setViewportSize({ width: 1230, height: 750 });
  await setup(page, [
    { ...router, id: 'ds', kind: 'compatible', label: 'OpenAI-compatible', model: 'deepseek-v4-pro', default: false },
    { ...router, id: 'or', kind: 'openrouter', label: 'OpenRouter', model: 'anthropic/claude-haiku-5.5' },
    { ...router, default: false, model: '' },
  ]);
  await page.getByRole('button', { name: 'Agent', exact: true }).click();
  await applyTheme(page, 'dark', 'nord');
  const details = page.getByRole('complementary', { name: 'Chat details' });
  await page.getByRole('button', { name: 'Toggle chat details' }).click();
  await expect(details).toBeVisible();
  const picker = page.getByRole('button', { name: /^Agent: Kurlo agent/ });
  await expect(picker).toContainText('anthropic/claude-haiku-5.5');
  await picker.click();
  const menu = page.getByRole('dialog', { name: 'Choose agent and model' });
  const provider = menu.getByRole('radio', { name: /^RouterAI/ });
  const search = menu.getByRole('searchbox', { name: 'Filter RouterAI models' });
  const list = menu.getByRole('radiogroup', { name: 'RouterAI model' });
  const footer = menu.getByRole('button', { name: 'Manage connections' });
  const fits = async () => {
    await expect.poll(() => menu.evaluate(el => {
      const box = el.getBoundingClientRect();
      const main = el.closest('.agent-main')!.getBoundingClientRect();
      const side = document.querySelector('.agent-context-panel')!.getBoundingClientRect();
      const edge = document.elementFromPoint(box.right - 5, box.top + box.height / 2);
      return box.left >= main.left && box.top >= main.top && box.right <= side.left && box.bottom <= main.bottom
        && el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1 && el.contains(edge);
    })).toBe(true);
    await expect(provider).toBeInViewport({ ratio: 0.97 });
    await expect(search).toBeInViewport({ ratio: 0.97 });
    await expect(footer).toBeInViewport({ ratio: 0.97 });
  };
  const initial = await menu.boundingBox();
  await provider.click();
  await expect(search).toBeFocused();
  await expect(list.getByRole('radio')).toHaveCount(models.length);
  await fits();
  expect((await menu.boundingBox())!.x).toBeCloseTo(initial!.x, 0);
  await shot(page, 'chat-docked');
  await page.setViewportSize({ width: 1050, height: 580 });
  await fits();
  const searchBox = await search.boundingBox();
  await search.fill('model-649');
  await expect(list.getByRole('radio')).toHaveCount(1);
  expect(await search.boundingBox()).toEqual(searchBox);
  await search.clear();
  await search.press('ArrowDown');
  await expect(list.getByRole('radio').first()).toBeFocused();
  await page.keyboard.press('End');
  await expect(list.getByRole('radio').last()).toBeFocused();
  await expect(list.getByRole('radio').last()).toBeInViewport({ ratio: 0.95 });
  expect(await search.boundingBox()).toEqual(searchBox);
  await fits();
  await shot(page, 'chat-docked-short');
  await page.keyboard.press('Enter');
  await expect(menu).toHaveCount(0);
  await expect(picker).toContainText('vendor/model-649');
  await expect(picker).toBeFocused();
  await applyTheme(page, 'light', 'light');
  await picker.click();
  await fits();
  await expect(list.getByRole('radio').last()).toBeInViewport({ ratio: 0.95 });
  await search.fill('vendor 024');
  await search.press('Enter');
  await expect(picker).toContainText('vendor/model-024');
  await picker.click();
  await page.setViewportSize({ width: 900, height: 540 });
  await expect(details).toBeVisible();
  await expect(menu).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(menu).toHaveCount(0);
});

test('keeps the model picker out of the row until removal finishes', async ({ page }) => {
  await setup(page, [
    { ...router, id: 'ds', kind: 'compatible', label: 'OpenAI-compatible', baseUrl: 'https://api.deepseek.com/v1', model: 'DeepSeek-V4-Pro' },
    { ...router, id: 'or', kind: 'openrouter', label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'Anthropic: Claude Haiku 5.5', default: false },
    { ...router, model: '', default: false },
  ]);
  await applyTheme(page, 'dark', 'nord');
  await page.evaluate(() => {
    const app = (window as E2EWindow).go.api.App;
    const remove = app.RemoveAiConnection;
    app.RemoveAiConnection = async id => {
      await new Promise<void>(resolve => { window.addEventListener('finish-removal', () => resolve(), { once: true }); });
      return remove(id);
    };
  });
  const panel = await settings(page);
  const picker = panel.getByRole('button', { name: 'Model for RouterAI' });
  await expect(picker).toContainText('Choose a model');
  await panel.getByRole('button', { name: 'RouterAI options' }).click();
  await page.getByRole('menuitem', { name: 'Remove…' }).click();
  const confirmation = panel.getByRole('group', { name: 'Remove RouterAI' });
  const remove = confirmation.getByRole('button', { name: 'Remove', exact: true });
  const bounds = await confirmation.boundingBox();
  await remove.click();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await shot(page, 'removing');
  expect(await picker.count()).toBe(0);
  expect(await confirmation.boundingBox()).toEqual(bounds);
  await expect(remove).toBeDisabled();
  await expect(confirmation.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  await page.evaluate(() => window.dispatchEvent(new Event('finish-removal')));
  await expect(panel.locator('.ai-connection-row')).toHaveCount(2);
  await expect(panel.getByText('RouterAI', { exact: true })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Model for OpenRouter' })).toBeVisible();
  await shot(page, 'removed');
});

test('keeps the last connection available when removal fails and allows retry', async ({ page }) => {
  await setup(page, [router]);
  await page.evaluate(() => {
    const app = (window as E2EWindow).go.api.App;
    const remove = app.RemoveAiConnection;
    let attempts = 0;
    app.RemoveAiConnection = async id => {
      attempts++;
      if (attempts === 1) return { connections: [], error: 'Could not save settings' };
      if (attempts === 2) throw new Error('Connection unavailable');
      return remove(id);
    };
  });
  const panel = await settings(page);
  await panel.getByRole('button', { name: 'RouterAI options' }).click();
  await page.getByRole('menuitem', { name: 'Remove…' }).click();
  const confirmation = panel.getByRole('group', { name: 'Remove RouterAI' });
  const remove = confirmation.getByRole('button', { name: 'Remove', exact: true });
  for (const message of ['Could not save settings', 'Connection unavailable']) {
    await remove.click();
    await expect(panel.getByRole('alert')).toHaveText(message);
    await expect(remove).toBeEnabled();
    await expect(panel.getByText('Default', { exact: true })).toBeVisible();
  }
  await remove.click();
  await expect(panel.getByRole('alert')).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Connect RouterAI' })).toBeVisible();
});

test('keeps model names and IDs accessible without a tooltip on hover or keyboard focus', async ({ page }) => {
  await page.clock.install();
  await setup(page, [router]);
  await page.getByRole('button', { name: 'Agent', exact: true }).click();
  await applyTheme(page, 'dark', 'nord');
  const picker = page.getByRole('button', { name: /^Agent: Kurlo agent/ });
  await picker.click();
  const menu = page.getByRole('dialog', { name: 'Choose agent and model' });
  const row = menu.getByRole('radio', { name: /vendor\/model-001/ });
  const tooltip = page.locator('[role="tooltip"]:visible');
  await row.hover();
  await page.clock.fastForward(500);
  await expect(tooltip).toHaveCount(0);
  await expect(row).toHaveAccessibleName('Vendor: Model 1 vendor/model-001');
  await expect(menu.locator('[title]')).toHaveCount(0);
  await shot(page, 'model-hover');
  const search = menu.getByRole('searchbox');
  await search.hover();
  await search.fill('model-001');
  await search.press('ArrowDown');
  await expect(row).toBeFocused();
  await page.clock.fastForward(500);
  await expect(tooltip).toHaveCount(0);
  await row.click();
  await expect(menu).toHaveCount(0);
  await expect(picker).toContainText('vendor/model-001');
});
