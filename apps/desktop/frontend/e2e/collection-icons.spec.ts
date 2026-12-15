import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { installKurloBridge } from './support/bridge';
import { collectionRow } from './support/actions';
import { ALL_THEMES, applyTheme, contrastRatio, paints } from './support/contrast';
import { reviewShot } from './support/reviewShot';
import { tabKey } from './support/layout';

async function setup(page: Page) {
  await installKurloBridge(page, '', 'browser/e2e', false, {
    workspaces: [{ id: 'workspace-e2e', name: 'Commerce' }, { id: 'other', name: 'Other workspace' }],
    collections: [
      { id: 'auth', workspaceId: 'workspace-e2e', name: 'Authentication', collapsed: true },
      { id: 'orders', workspaceId: 'workspace-e2e', name: 'Orders API' },
      { id: 'payments', workspaceId: 'workspace-e2e', name: 'Payments', collapsed: true },
      { id: 'customers', workspaceId: 'workspace-e2e', name: 'Customers', collapsed: true },
      { id: 'other-orders', workspaceId: 'other', name: 'Orders API' },
    ],
    requests: [
      { id: 'list', collectionId: 'orders', name: 'List orders', method: 'GET', url: 'https://example.test/orders' },
      { id: 'create', collectionId: 'orders', name: 'Create order', method: 'POST', url: 'https://example.test/orders' },
    ],
    activeId: 'list',
    openIds: ['list'],
  }, { preserveStorage: true });
  await page.goto('/');
  await expect(collectionRow(page, 'Orders API')).toBeVisible();
}

function glyph(page: Page, name = 'Orders API') {
  return collectionRow(page, name).locator('.collection-glyph .collection-icon');
}

async function openPicker(page: Page, name = 'Orders API', context = false) {
  const row = collectionRow(page, name);
  if (context) await row.locator('.collection-name').click({ button: 'right' });
  else await row.getByLabel('Collection menu').click();
  await row.locator('.collection-menu').getByRole('button', { name: 'Change icon and color' }).click();
  return page.getByRole('dialog', { name: 'Collection icon and color' });
}

test('collection icons preview on every surface, persist locally and reset to a compact tree', async ({ page }) => {
  await setup(page);
  await expect(page.locator('.collection-glyph')).toHaveCount(0);
  const original = await page.evaluate(() => window.__kurloE2E.store.collections);
  const picker = await openPicker(page);
  await picker.getByRole('button', { name: 'Box', exact: true }).click();
  await picker.getByRole('button', { name: 'Blue' }).click();
  await expect(glyph(page)).toHaveAttribute('data-icon', 'Box');
  await expect(glyph(page)).toHaveAttribute('data-color', 'blue');
  await expect(glyph(page, 'Authentication')).toHaveAttribute('data-icon', 'Folder');
  await picker.getByRole('button', { name: 'Done' }).click();
  await expect(picker).toHaveCount(0);
  expect(await page.evaluate(() => window.__kurloE2E.store.collections)).toEqual(original);
  await page.reload();
  await expect(glyph(page)).toHaveAttribute('data-icon', 'Box');
  await expect(glyph(page)).toHaveAttribute('data-color', 'blue');
  await collectionRow(page, 'Orders API').locator('.collection-name').click();
  for (const selector of ['.collection-settings-tab', '.collection-workspace .overview-name']) {
    await expect(page.locator(selector + ' .collection-icon')).toHaveAttribute('data-icon', 'Box');
  }
  await page.locator('.saved-request-tabs').getByRole('tab', { name: 'Overview', exact: true }).click();
  await expect(page.locator('.overview-collection-row').filter({ hasText: 'Orders API' }).locator('.collection-icon')).toHaveAttribute('data-icon', 'Box');
  await page.locator('.status-search-btn').click();
  await page.getByRole('combobox', { name: 'Search requests, chats and commands' }).fill('List orders');
  await expect(page.locator('.gsr-collection .collection-icon')).toHaveAttribute('data-icon', 'Box');
  await page.keyboard.press('Escape');
  await glyph(page).click();
  await picker.getByRole('button', { name: 'Reset to default' }).click();
  await expect(page.locator('.collection-glyph')).toHaveCount(0);
  await picker.getByRole('button', { name: 'Done' }).click();
  await page.reload();
  await expect(collectionRow(page, 'Orders API')).toBeVisible();
  await expect(page.locator('.collection-glyph')).toHaveCount(0);
});

test('collection icon keyboard, cancellation and filtering preserve the selected request', async ({ page }) => {
  await setup(page);
  const picker = await openPicker(page, 'Orders API', true);
  await expect(picker.getByRole('button', { name: 'Folder' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(glyph(page)).toHaveAttribute('data-icon', 'Box');
  await page.keyboard.press('Escape');
  await expect(picker).toHaveCount(0);
  await expect(glyph(page)).toHaveCount(0);
  await openPicker(page);
  await picker.getByRole('button', { name: 'Card' }).click();
  const search = page.locator('.sidebar-search input');
  await search.click();
  await expect(picker).toHaveCount(0);
  await expect(glyph(page)).toHaveCount(0);
  await expect(search).toBeFocused();
  await search.fill('List orders');
  await expect(collectionRow(page, 'Orders API')).toBeVisible();
  await expect(collectionRow(page, 'Authentication')).toHaveCount(0);
  expect(await page.evaluate(() => window.__kurloE2E.sentRequests)).toHaveLength(0);
});

test('collection icons keep independent colors across workspaces and fit both themes', async ({ page }) => {
  await page.setViewportSize({ width: 1130, height: 740 });
  await setup(page);
  const picker = page.getByRole('dialog', { name: 'Collection icon and color' });
  for (const [name, icon, color] of [['Authentication', 'Key', 'Amber'], ['Orders API', 'Box', 'Blue'], ['Payments', 'Card', 'Green']]) {
    if (name === 'Payments') await collectionRow(page, name).locator('.collection-name').click();
    await openPicker(page, name);
    await picker.getByRole('button', { name: icon, exact: true }).click();
    await picker.getByRole('button', { name: color }).click();
    if (name === 'Payments') {
      for (const colorScheme of ['dark', 'light'] as const) {
        await page.emulateMedia({ colorScheme });
        await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
        await page.mouse.move(0, 0);
        await reviewShot(page, { path: join(tmpdir(), `kurlo-collection-icon-picker-${colorScheme}.png`), animations: 'disabled' });
      }
    }
    await picker.getByRole('button', { name: 'Done' }).click();
  }
  for (const name of ['Other workspace', 'Commerce']) {
    await page.getByRole('button', { name: 'Workspace switcher' }).click();
    await page.locator('.workspace-menu-select').filter({ hasText: name }).click();
    await expect(page.getByRole('button', { name: 'Workspace switcher' })).toContainText(name);
    if (name === 'Other workspace') await expect(page.locator('.collection-glyph')).toHaveCount(0);
  }
  await expect(glyph(page)).toHaveAttribute('data-color', 'blue');
  await expect(glyph(page, 'Payments')).toHaveAttribute('data-icon', 'Card');
  await expect(glyph(page, 'Authentication')).toHaveAttribute('data-icon', 'Key');
});

test('collection icon swatches stay distinct and readable across themes', async ({ page }) => {
  await setup(page);
  const picker = await openPicker(page);
  await picker.getByRole('button', { name: 'Shield' }).click();
  await expect(picker.locator('.icons button')).toHaveCount(24);
  for (const { theme, variant } of ALL_THEMES) {
    await applyTheme(page, theme, variant);
    const swatches = await paints(page, '.icon-picker .swatch span');
    expect(new Set(swatches.map(swatch => swatch.fill.join(','))).size, variant).toBe(9);
    for (const { fill, behind } of swatches) expect(contrastRatio(fill, behind), variant + ' ' + fill).toBeGreaterThanOrEqual(3);
  }
});

test('collection icon picker fits a small window at high zoom and scrolls to Done', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('kurlo.uiScale.v1', '1.5'));
  await setup(page);
  const picker = await openPicker(page);
  await picker.getByRole('button', { name: 'Pink' }).click();
  await page.setViewportSize({ width: 720, height: 390 });
  await expect(picker).toBeInViewport({ ratio: 1 });
  await picker.getByRole('button', { name: 'Lock' }).click();
  await picker.getByRole('button', { name: 'Done' }).click();
  await expect(glyph(page)).toHaveAttribute('data-color', 'pink');
  await expect(glyph(page)).toHaveAttribute('data-icon', 'Lock');
  await expect(picker).toHaveCount(0);
});

test('collection icons recover from blocked storage without losing the saved selection', async ({ page }) => {
  await setup(page);
  const picker = await openPicker(page);
  await picker.getByRole('button', { name: 'Shield' }).click();
  await picker.getByRole('button', { name: 'Done' }).click();
  await glyph(page).click();
  await picker.getByRole('button', { name: 'Mail' }).click();
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('kurlo.collection-icons.')) throw new DOMException('Storage full', 'QuotaExceededError');
      set.call(this, key, value);
    };
  });
  await picker.getByRole('button', { name: 'Done' }).click();
  await expect(picker.getByRole('alert')).toBeVisible();
  await picker.getByRole('button', { name: 'Cancel' }).click();
  await expect(glyph(page)).toHaveAttribute('data-icon', 'Shield');
  await page.reload();
  await expect(glyph(page)).toHaveAttribute('data-icon', 'Shield');
});

test('collection icons survive rename, collapse and undo without changing other collections', async ({ page }) => {
  await setup(page);
  const picker = await openPicker(page, 'Payments');
  await picker.getByRole('button', { name: 'Red' }).click();
  await picker.getByRole('button', { name: 'Done' }).click();
  const renamed = 'Payments and subscriptions for all regions and storefronts';
  await collectionRow(page, 'Payments').locator('.collection-name').dblclick();
  await page.locator('.collection-name-input').fill(renamed);
  await page.keyboard.press('Enter');
  const row = collectionRow(page, renamed);
  await expect(glyph(page, renamed)).toHaveAttribute('data-color', 'red');
  await row.locator('.collection-collapse').click();
  await glyph(page, renamed).click();
  await expect(picker.locator('.picker-head')).toContainText(renamed);
  expect(await picker.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  await picker.getByRole('button', { name: 'Database' }).click();
  await glyph(page, renamed).click();
  await expect(picker).toHaveCount(0);
  await expect(glyph(page, renamed)).toHaveAttribute('data-icon', 'Folder');
  await row.getByLabel('Collection menu').click();
  await row.getByRole('button', { name: 'Delete collection' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.locator('.undo-toast')).toBeVisible();
  await expect(page.locator('.collection-glyph')).toHaveCount(0);
  await page.locator('.undo-toast').getByRole('button', { name: 'Undo' }).click();
  await expect(glyph(page, renamed)).toHaveAttribute('data-color', 'red');
  await expect(glyph(page)).toHaveAttribute('data-color', 'default');
});

test('collection icon preview follows the list and is discarded when the row scrolls away', async ({ page }) => {
  const collections = Array.from({ length: 100 }, (_, i) => ({ id: 'api-' + i, name: 'Service ' + i, workspaceId: 'workspace-e2e', collapsed: true }));
  await installKurloBridge(page, '', 'darwin/e2e', false, { collections });
  await page.goto('/');
  const list = page.locator('.collection-list');
  const picker = await openPicker(page, 'Service 5');
  await picker.getByRole('button', { name: 'Chat' }).click();
  await list.evaluate(node => { node.scrollTop = 16; });
  await expect(picker).toBeVisible();
  await list.evaluate(node => { node.scrollTop = 900; });
  await expect(picker).toHaveCount(0);
  await list.evaluate(node => { node.scrollTop = 0; });
  await expect(collectionRow(page, 'Service 5')).toBeVisible();
  await expect(page.locator('.collection-glyph')).toHaveCount(0);
  await openPicker(page, 'Service 5');
  await picker.getByRole('button', { name: 'Chat' }).click();
  await picker.getByRole('button', { name: 'Done' }).click();
  await glyph(page, 'Service 5').click();
  await picker.getByRole('button', { name: 'Heart' }).click();
  await list.evaluate(node => { node.scrollTop = 500; });
  await expect(picker).toHaveCount(0);
  expect(await list.evaluate(node => node.scrollTop)).toBe(500);
  await list.evaluate(node => { node.scrollTop = 0; });
  await expect(glyph(page, 'Service 5')).toHaveAttribute('data-icon', 'Chat');
});

test('collection icon edits switch cleanly between rows and never send a request', async ({ page, browserName }) => {
  await setup(page);
  const picker = await openPicker(page);
  await picker.getByRole('button', { name: 'Cloud' }).click();
  await picker.getByRole('button', { name: 'Done' }).click();
  await glyph(page).click();
  await picker.getByRole('button', { name: 'Star' }).click();
  await glyph(page, 'Customers').click();
  await expect(picker.locator('.picker-head')).toContainText('Customers');
  await expect(glyph(page)).toHaveAttribute('data-icon', 'Cloud');
  await picker.getByRole('button', { name: 'Users' }).click();
  await page.keyboard.press('Control+Enter');
  await expect(picker).toBeVisible();
  await page.keyboard.press(tabKey(browserName));
  await expect(picker.getByRole('button', { name: 'Reset to default' })).toBeFocused();
  await page.keyboard.press(tabKey(browserName));
  await page.keyboard.press('Enter');
  await expect(picker).toHaveCount(0);
  await expect(glyph(page, 'Customers')).toHaveAttribute('data-icon', 'Users');
  expect(await page.evaluate(() => window.__kurloE2E.sentRequests)).toHaveLength(0);
});

test('collection icons stay off request and folder tabs when the tab strip overflows', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 760 });
  const requests = Array.from({ length: 10 }, (_, i) => ({
    id: 'list-' + i, collectionId: 'orders', name: 'List orders ' + i, method: 'GET', url: 'https://example.test/orders/' + i, folderPath: ['Catalog'],
  }));
  await installKurloBridge(page, '', 'browser/e2e', false, {
    collections: [{ id: 'orders', name: 'Orders API', workspaceId: 'workspace-e2e', folderPaths: [['Catalog']] }],
    requests, activeId: requests[0].id, openIds: requests.map(request => request.id),
  });
  await page.goto('/');
  const picker = await openPicker(page);
  await picker.getByRole('button', { name: 'Cart' }).click();
  await picker.getByRole('button', { name: 'Done' }).click();
  await collectionRow(page, 'Orders API').locator('.collection-name').click();
  await expect(page.locator('.saved-request-tabs .collection-icon')).toHaveCount(1);
  const tabs = page.getByRole('button', { name: 'All open tabs' });
  await tabs.click();
  const options = page.getByRole('listbox', { name: 'Open tabs' });
  await expect(options.locator('.collection-icon')).toHaveCount(1);
  await expect(options.getByRole('option', { name: 'Orders API', exact: true }).locator('.collection-icon')).toHaveAttribute('data-icon', 'Cart');
  await options.getByRole('option', { name: 'Orders API', exact: true }).click();
  const folder = page.locator('.collection-subfolder').filter({ hasText: 'Catalog' });
  await folder.locator('.folder-menu-btn').click();
  await folder.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.locator('.collection-settings-tab')).toContainText('Catalog');
  await expect(page.locator('.saved-request-tabs .collection-icon')).toHaveCount(0);
  await expect(glyph(page)).toHaveAttribute('data-icon', 'Cart');
});

test('collection tabs fit short names and keep the close button clear when the strip overflows', async ({ page }) => {
  const requests = Array.from({ length: 10 }, (_, index) => ({
    id: 'tab-' + index, collectionId: 'ef', name: 'Request ' + index, method: 'GET', url: 'https://example.test/' + index,
  }));
  const longName = 'Extended financial services for business customers';
  await page.setViewportSize({ width: 1100, height: 760 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await installKurloBridge(page, '', 'darwin/e2e', false, {
    collections: [{ id: 'ef', workspaceId: 'workspace-e2e', name: 'EF', collapsed: true }, { id: 'long', workspaceId: 'workspace-e2e', name: longName }],
    requests, activeId: requests[0].id, openIds: requests.map(request => request.id),
  });
  await page.goto('/');
  const picker = await openPicker(page, 'EF');
  await picker.getByRole('button', { name: 'Key', exact: true }).click();
  await picker.getByRole('button', { name: 'Pink' }).click();
  await picker.getByRole('button', { name: 'Done' }).click();
  await collectionRow(page, 'EF').locator('.collection-name').click();
  const tab = page.locator('.collection-settings-tab');
  const label = tab.locator('.tab-title');
  const close = tab.getByRole('button', { name: 'Close collection settings' });
  const strip = page.locator('.request-tab-strip');
  await expect(label).toHaveText('EF');
  await expect(page.getByRole('button', { name: 'All open tabs' })).toBeVisible();
  await page.mouse.move(0, 100);
  await reviewShot(strip, { path: join(tmpdir(), 'kurlo-collection-tab.png'), animations: 'disabled' });
  const before = (await tab.boundingBox())!;
  const text = (await label.boundingBox())!;
  expect(before.x + before.width - text.x - text.width).toBeLessThan(38);
  await tab.hover();
  await expect(close).toHaveCSS('opacity', '1');
  expect(await tab.boundingBox()).toEqual(before);
  expect((await close.boundingBox())!.x).toBeGreaterThan(text.x + text.width);
  await reviewShot(strip, { path: join(tmpdir(), 'kurlo-collection-tab-hover.png'), animations: 'disabled' });
  await page.setViewportSize({ width: 880, height: 700 });
  await expect(label).toHaveText('EF');
  await expect.poll(async () => (await tab.boundingBox())!.width).toBeLessThan(95);
  await collectionRow(page, longName).locator('.collection-name').click();
  await expect(label).toHaveText(longName);
  expect(await label.evaluate(node => node.scrollWidth > node.clientWidth && node.clientWidth > 40)).toBe(true);
  await tab.hover();
  await reviewShot(strip, { path: join(tmpdir(), 'kurlo-collection-tab-long.png'), animations: 'disabled' });
  await close.click();
  await expect(tab).toHaveCount(0);
});
