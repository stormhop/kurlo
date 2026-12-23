import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { chooseRequestSection } from './support/actions';
import { installKurloBridge } from './support/bridge';
import { reviewShot } from './support/reviewShot';
import { DOCS_VIEWPORT } from './support/config';
import { captureDocsScreenshot } from './support/screenshots';

const shot = (name: string) => ({ path: join(tmpdir(), `kurlo-send-${name}.png`), animations: 'disabled' as const });
const sent = (page: Page) => page.evaluate(() => window.__kurloE2E.sentRequests);

async function newRequest(page: Page, url: string) {
  await installKurloBridge(page);
  await page.goto('/');
  await page.getByLabel('New unsaved request').click();
  await page.getByLabel('Request URL').fill(url);
}

test('asks for values before sending and offers the last answers', async ({ page }) => {
  await page.setViewportSize(DOCS_VIEWPORT);
  await newRequest(page, 'https://api.shop.test/orders/{{?Order number}}?size={{?Page size=20}}');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Enter values' });
  await expect(dialog.getByLabel('Order number')).toBeFocused();
  await expect(dialog.getByLabel('Page size')).toHaveValue('20');
  await dialog.getByLabel('Order number').fill('1042');
  await reviewShot(page, shot('prompt'));
  await captureDocsScreenshot(page, 'ask-on-send');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await sent(page)).length).toBe(1);
  expect((await sent(page))[0].url).toBe('https://api.shop.test/orders/1042?size=20');

  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(dialog.getByLabel('Order number')).toHaveValue('1042');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(await sent(page)).toHaveLength(1);
});

test('sends QUERY and a method typed by hand', async ({ page }) => {
  await newRequest(page, 'https://api.shop.test/cache');
  const trigger = page.getByRole('button', { name: 'Method and protocol' });
  await trigger.click();
  await page.getByRole('option', { name: 'QUERY', exact: true }).click();
  await expect(trigger).toHaveText('QUERY');
  await trigger.click();
  const other = page.getByLabel('Other method');
  await other.fill('bad method');
  await expect(page.getByRole('button', { name: 'Use', exact: true })).toBeDisabled();
  await other.fill('purge');
  await reviewShot(page, shot('method'));
  await page.keyboard.press('Enter');
  await expect(trigger).toHaveText('PURGE');
  await expect(trigger).toBeFocused();
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.poll(async () => (await sent(page))[0]?.method).toBe('PURGE');
  await trigger.click();
  await expect(other).toHaveValue('PURGE');

  await other.fill('version-control');
  await page.keyboard.press('Enter');
  const tab = page.locator('.saved-request-tab.active');
  await reviewShot(page, shot('long-method'));
  const method = await tab.locator('.request-kind-text').boundingBox();
  const title = await tab.locator('.tab-title').boundingBox();
  expect(method!.x + method!.width).toBeLessThanOrEqual(title!.x);
});

test('compresses the body and connects to another address from Settings', async ({ page }) => {
  await newRequest(page, 'https://api.shop.test/orders');
  await chooseRequestSection(page, 'Settings');
  await page.getByLabel('Host overrides').fill('api.shop.test=10.0.0.5');
  await page.getByRole('switch', { name: /Compress request body/ }).check({ force: true });
  await page.getByLabel('Host overrides').scrollIntoViewIfNeeded();
  await reviewShot(page, shot('settings'));
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.poll(async () => (await sent(page))[0]).toMatchObject({ compressRequestBody: true, hostOverrides: 'api.shop.test=10.0.0.5' });
});

test('shows a binary response as hex, page by page', async ({ page }) => {
  await newRequest(page, 'https://api.kurlo.test/binary-response');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.getByRole('button', { name: 'View hex' }).click();
  const dump = page.getByLabel('Response bytes');
  await expect(dump).toContainText('00000000  50 4b 03 04');
  await reviewShot(page, shot('hex'));
  await page.getByRole('button', { name: 'Next bytes' }).click();
  await expect(dump).toContainText('00001000');
  await expect(page.getByText('Bytes 4,096–8,191 of 9,000')).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByText('This response is binary')).toBeVisible();
});

test('shows the whole focus ring of the last toolbar button', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 600 });
  await newRequest(page, 'https://api.shop.test/cache');
  const trigger = page.getByRole('button', { name: 'Method and protocol' });
  await trigger.click();
  await page.getByLabel('Other method').fill('PURGE');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  const more = page.locator('.response-status-bar').getByRole('button', { name: 'More response actions' });
  await expect(more).toBeVisible();
  await more.press('ArrowDown');
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  await reviewShot(page, shot('toolbar-focus'));
  const button = (await more.boundingBox())!;
  const area = (await page.locator('.response-status-bar .status-right').boundingBox())!;
  expect(area.x + area.width - (button.x + button.width)).toBeGreaterThanOrEqual(3);
});

test('keeps a custom method in Duplicate as… no wider than its label needs', async ({ page }) => {
  await installKurloBridge(page, '', 'darwin/e2e', false, {
    collections: [{ id: 'col', workspaceId: 'workspace-e2e', name: 'Cache' }],
    requests: [{ id: 'purge', collectionId: 'col', name: 'Purge cache', requestType: 'http', method: 'PURGE', url: 'https://api.kurlo.test/cache' }],
    openIds: ['purge'],
    activeId: 'purge',
  });
  await page.goto('/');
  const row = page.locator('[data-sidebar-hover-key="request:purge"]');
  await row.hover();
  await row.getByLabel('Request menu').click();
  await row.getByRole('button', { name: 'Duplicate as…', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Duplicate request as' });
  const custom = dialog.getByRole('radio', { name: 'PURGE' });
  await expect(custom).toBeChecked();
  await reviewShot(page, shot('duplicate-custom'));
  const group = (await dialog.getByRole('radiogroup').boundingBox())!;
  expect((await custom.boundingBox())!.width).toBeLessThan(group.width / 2);
});
