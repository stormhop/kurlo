import { chooseRequestSection, chooseRequestType, fillCodeEditor } from './support/actions';
import { installKurloBridge } from './support/bridge';
import { expectUnobstructed, zoomToMaximum } from './support/layout';
import { reviewShot } from './support/reviewShot';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const MIN_WINDOW = { width: 1120, height: 680 };
const shot = (name: string) => ({ path: join(process.env.KURLO_E2E_ARTIFACT_DIR ?? tmpdir(), `kurlo-overflow-${name}.png`), animations: 'disabled' as const });

async function open(page: Page, store: Parameters<typeof installKurloBridge>[4] = undefined) {
  await page.setViewportSize(MIN_WINDOW);
  await installKurloBridge(page, '', 'browser/e2e', false, store);
  await page.goto('/');
}

const sideways = (target: Locator) => target.evaluate(node => node.scrollWidth - node.clientWidth);

test('keeps the Kurlo tools row as tall as its text in a short AI Tools tab', async ({ page }) => {
  await open(page);
  await page.getByLabel('New unsaved request').click();
  await chooseRequestType(page, 'AI Request');
  await chooseRequestSection(page, 'Tools');
  const row = page.locator('.ai-tool-kurlo');
  await expect(row).toBeVisible();
  expect(await row.evaluate(node => node.scrollHeight - node.clientHeight)).toBeLessThanOrEqual(0);
  await reviewShot(page, shot('ai-tools'));
  const add = page.getByRole('button', { name: 'New MCP request' });
  await add.scrollIntoViewIfNeeded();
  await expectUnobstructed(add);
});

test('reaches Save to file of a binary response in the smallest window', async ({ page }) => {
  await open(page);
  await page.getByLabel('New unsaved request').click();
  await page.getByLabel('Request URL').fill('https://api.kurlo.test/binary-response');
  await page.locator('.send-split .btn-send').click();
  const body = page.locator('.response-binary-body');
  await expect(body).toBeVisible();
  const box = (await body.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 40);
  await page.mouse.wheel(0, 600);
  await expectUnobstructed(body.getByRole('button', { name: 'Save to file' }));
  await reviewShot(page, shot('binary'));
});

test('keeps Browser sync readable in the smallest window at the largest zoom', async ({ page }) => {
  await open(page);
  await zoomToMaximum(page);
  await page.getByRole('button', { name: 'Cookies', exact: true }).click();
  await page.locator('.cookie-nav-item').filter({ hasText: 'Browser sync' }).click();
  const main = page.locator('.cookie-main');
  await expect(main.locator('h1')).toHaveText('Browser sync');
  await reviewShot(page, shot('cookies'));
  expect(await sideways(main)).toBeLessThanOrEqual(0);
  expect(await sideways(main.locator('h1'))).toBeLessThanOrEqual(0);
});

test('keeps the matrix toolbar inside the window at the largest zoom', async ({ page }) => {
  await open(page, {
    environments: ['Local', 'Staging'].map(name => ({ id: name, workspaceId: 'workspace-e2e', name, values: [{ id: 1, key: 'apiBase', value: 'https://api.test', enabled: true }] })),
    activeEnvironmentId: 'Staging',
  });
  await zoomToMaximum(page);
  await page.getByRole('button', { name: 'Environments', exact: true }).click();
  await page.locator('.environment-item-main').filter({ hasText: 'Staging' }).click();
  await page.getByRole('radio', { name: 'Matrix' }).or(page.getByRole('button', { name: 'Matrix', exact: true })).first().click();
  await expectUnobstructed(page.locator('.env-matrix-columns > button'));
  expect(await sideways(page.locator('.env-matrix-toolbar'))).toBeLessThanOrEqual(0);
  await reviewShot(page, shot('matrix'));
});

for (const { screen, selector } of [
  { screen: 'collection', selector: '.collection-tabs' },
  { screen: 'load test', selector: '.loadtest-tabs' },
]) {
  test(`fades ${screen} tabs that do not fit and scrolls them with the wheel`, async ({ page }) => {
    await open(page, {
      collections: [{ id: 'shop', workspaceId: 'workspace-e2e', name: 'Shop API', loadTests: [{
        id: 'load', name: 'Checkout flow', settings: {},
        scenarios: [{ id: 'main', name: 'Flow', executor: { type: 'constant-vus', vus: 2, durationMs: 60000 }, steps: [{ id: 'step', requestId: 'orders' }] }],
        thresholds: [],
      }] }],
      requests: [{ id: 'orders', collectionId: 'shop', collection: 'Shop API', name: 'List orders', requestType: 'http', method: 'GET', url: 'https://api.test/orders', auth: { type: 'none' }, bodyType: 'none', body: '' }],
    });
    await zoomToMaximum(page);
    if (screen === 'collection') {
      await page.locator('.collection-name').filter({ hasText: 'Shop API' }).click({ button: 'right' });
      await page.locator('.menu-item').filter({ hasText: /settings/i }).first().click();
    } else {
      await page.locator('.collection-request-wrap').filter({ hasText: 'Checkout flow' }).click();
    }
    const tabs = page.locator(selector);
    await expect(tabs).toHaveAttribute('data-fade-end', '');
    await expect(tabs).not.toHaveAttribute('data-fade-start', '');
    await reviewShot(page, shot(`tabs-${screen.replace(' ', '-')}`));
    await tabs.hover();
    await page.mouse.wheel(0, 1000);
    await expect(tabs).toHaveAttribute('data-fade-start', '');
    await expect(tabs).not.toHaveAttribute('data-fade-end', '');
    await expect(tabs.getByRole('tab').last()).toBeInViewport({ ratio: 0.95 });
    await tabs.getByRole('tab').last().focus();
    await page.keyboard.press('Home');
    await expect(tabs).not.toHaveAttribute('data-fade-start', '');
  });
}

test('does not let script completions stretch the page behind the window', async ({ page }) => {
  await open(page);
  await page.getByLabel('New unsaved request').click();
  await chooseRequestSection(page, 'Scripts');
  await fillCodeEditor(page, 'pre-request-script-editor', 'pm.');
  await page.keyboard.press('Control+Space');
  await expect(page.locator('.cm-tooltip.script-completions')).toBeInViewport({ ratio: 0.99 });
  expect(await page.evaluate(() => document.body.scrollHeight - document.body.clientHeight)).toBe(0);
  await reviewShot(page, shot('completions'));
});
