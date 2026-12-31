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

test('previews and saves images from Base64 and data URIs', async ({ page }) => {
  const picture = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 600;
    const context = canvas.getContext('2d')!;
    const image = context.createImageData(900, 600);
    let seed = 7;
    for (let index = 0; index < image.data.length; index += 1) {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      image.data[index] = index % 4 === 3 ? 255 : (index / 9000) % 200 + seed % 40;
    }
    context.putImageData(image, 0, 0);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  expect(picture.length).toBeGreaterThan(256 * 1024);
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" rx="12" fill="#5865f2"/></svg>';
  const broken = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array<number>(60).fill(1)]).toString('base64');
  await page.evaluate(({ picture, logo, broken }) => {
    const text = JSON.stringify({ user: { avatar: picture, logo, broken, name: 'Ada' } });
    const app = (window as unknown as { go: { api: { App: Record<string, unknown> } } }).go.api.App;
    app.SendRequest = async () => ({ statusCode: 200, status: '200 OK', headers: [{ key: 'Content-Type', value: 'application/json' }], body: text, duration: 4, size: text.length, preRequestResult: { tests: [], logs: [] }, testResult: { tests: [], logs: [] } });
    const saves: string[][] = [];
    (window as unknown as { savedImages: string[][] }).savedImages = saves;
    app.SaveBase64File = async (name: string, content: string) => {
      saves.push([name, content]);
      return name.startsWith('broken') ? { savedPath: '', error: 'failed to save the image: disk is full' } : { savedPath: `/tmp/${name}` };
    };
  }, { picture, logo: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`, broken });
  const saves = () => page.evaluate(() => (window as unknown as { savedImages: string[][] }).savedImages);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(line(page, '"avatar"')).toBeVisible();

  await line(page, '"avatar"').locator('.js').hover({ position: { x: 240, y: 8 } });
  await expect(card(page)).toContainText('PNG image');
  await expect(card(page)).toContainText('900 × 600');
  await expect.poll(() => card(page).getByRole('img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(900);
  const box = (await card(page).boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(1000);
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-decoded-image.png'), animations: 'disabled' });
  await card(page).getByRole('button', { name: 'Save image…' }).click();
  await expect(card(page).getByRole('button', { name: 'Saved' })).toBeVisible();
  expect(await saves()).toEqual([['image.png', picture]]);

  await page.keyboard.press('Escape');
  await line(page, '"logo"').locator('.js').hover({ position: { x: 240, y: 8 } });
  await expect(card(page)).toContainText('SVG image');
  await expect(card(page)).toContainText('120 × 80');
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-decoded-svg.png'), animations: 'disabled' });
  await page.keyboard.press('Escape');
  await line(page, '"logo"').locator('.js').click({ button: 'right', position: { x: 240, y: 8 } });
  await page.getByRole('menuitem', { name: 'Save image…' }).click();
  await expect(page.getByRole('menu', { name: 'Response field' })).toHaveCount(0);
  expect((await saves())[1]).toEqual(['logo.svg', Buffer.from(svg).toString('base64')]);

  await line(page, '"broken"').locator('.js').hover({ position: { x: 60, y: 8 } });
  await expect(card(page)).toContainText('damaged or cannot be shown');
  await page.keyboard.press('Escape');
  await line(page, '"broken"').locator('.js').click({ button: 'right', position: { x: 60, y: 8 } });
  await page.getByRole('menuitem', { name: 'Save image…' }).click();
  await expect(page.getByRole('menu', { name: 'Response field' }).getByRole('alert')).toContainText('disk is full');
  await page.keyboard.press('Escape');

  await line(page, '"name"').locator('.js').click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Copy value' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Save image…' })).toHaveCount(0);
});
