import { expect, test, type Page } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installKurloBridge } from './support/bridge';
import { reviewShot } from './support/reviewShot';

const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const token = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: 'user-1', role: 'admin', iat: now - 10_800, exp: now - 7300 })}.c2lnbmF0dXJl`;
const body = JSON.stringify({ data: { id: 'ord_1042', accessToken: token, createdAt: 1_733_140_800, note: Buffer.from('hello from Kurlo').toString('base64') }, items: [{ sku: 'A-1' }, { sku: 'B-2' }] });
const collection = { id: 'fields-collection', workspaceId: 'workspace-e2e', name: 'Fields' };
const request = { id: 'one', name: 'One', collectionId: collection.id, collection: collection.name, requestType: 'http', method: 'GET', url: 'https://api.kurlo.test/large-response', auth: { type: 'none' } };

const line = (page: Page, text: string) => page.locator('.response-body-viewer .response-line').filter({ hasText: text });
const card = (page: Page) => page.getByRole('dialog', { name: 'Decoded value' });
const stored = (page: Page) => page.evaluate(() => window.__kurloE2E.store.requests.find(item => item.id === 'one') as unknown as { postResponseVars?: { key: string; value: string }[]; assertions?: { target: string; operator: string; value: string }[] });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await installKurloBridge(page, body, 'browser/e2e', false, { collections: [collection], requests: [request], activeId: 'one', openIds: ['one'] });
  await page.addInitScript(() => localStorage.setItem('kurlo.autosave.v1', 'true'));
  await page.goto('/');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(line(page, '"id"')).toBeVisible();
});

test('extracts a response field to a variable and adds an assertion', async ({ page }) => {
  await line(page, '"sku": "B-2"').locator('.js').click({ button: 'right' });
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-field-menu.png'), animations: 'disabled' });
  await page.getByRole('menuitem', { name: 'Extract to variable…' }).click();
  const name = page.getByLabel('Variable name');
  await expect(name).toBeFocused();
  await expect(name).toHaveValue('sku');
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-field-extract.png'), animations: 'disabled' });
  await name.fill('second sku');
  await expect(page.getByRole('button', { name: 'Extract', exact: true })).toBeDisabled();
  await name.fill('secondSku');
  await name.press('Enter');
  await expect.poll(async () => (await stored(page)).postResponseVars?.map(row => [row.key, row.value])).toEqual([['secondSku', 'res.body.items[1].sku']]);

  await line(page, '"id"').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Add assertion' }).click();
  await expect.poll(async () => (await stored(page)).assertions?.map(row => [row.target, row.operator, row.value])).toEqual([['body.data.id', 'eq', 'ord_1042']]);
  await line(page, '"id"').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Add assertion' }).click();
  await expect(page.getByText('This assertion already exists')).toBeVisible();
  expect((await stored(page)).assertions).toHaveLength(1);

  await line(page, '"id"').click({ button: 'right' });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu', { name: 'Response field' })).toHaveCount(0);
});

test('decodes tokens, dates and Base64 on hover', async ({ page }) => {
  await line(page, '"accessToken"').locator('.js').hover({ position: { x: 240, y: 8 } });
  await expect(card(page)).toContainText('Expired 2h ago');
  await expect(card(page)).toContainText('user-1');
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-decoded-jwt.png'), animations: 'disabled' });
  await card(page).getByRole('button', { name: 'Copy payload' }).hover();
  await page.waitForTimeout(400);
  await expect(card(page)).toBeVisible();

  await page.keyboard.press('Escape');
  await line(page, '"createdAt"').locator('.jn').hover();
  await expect(card(page)).toContainText('2024-12-02T12:00:00.000Z');
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-decoded-time.png'), animations: 'disabled' });
  await page.keyboard.press('Escape');
  await line(page, '"note"').locator('.js').hover();
  await expect(card(page)).toContainText('hello from Kurlo');
  await line(page, '"id"').locator('.js').hover();
  await expect(card(page)).toHaveCount(0);

  await page.locator('.response-mini-tabs').getByRole('tab', { name: /^Headers/ }).click();
  const header = page.locator('.resp-header-val').first();
  await header.evaluate((element, value) => { element.textContent = value; }, `Bearer ${token}`);
  await header.hover();
  await expect(card(page)).toContainText('Expired 2h ago');
});
