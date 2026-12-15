import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { installKurloBridge } from './support/bridge';
import { collectionRow, fillPrompt } from './support/actions';
import { reviewShot } from './support/reviewShot';

async function setup(page: Page) {
  await installKurloBridge(page, '', 'browser/e2e', false, {
    workspaces: [{ id: 'workspace-e2e', name: 'Commerce' }, { id: 'other', name: 'Other' }],
    collections: [
      { id: 'api', workspaceId: 'workspace-e2e', name: 'Shop API', folderPaths: [['Orders'], ['Orders', 'Drafts'], ['Orders', 'Archive'], ['Payments'], ['Payments', 'Refunds'], ['Authentication']] },
      { id: 'second', workspaceId: 'workspace-e2e', name: 'Back office', folderPaths: [['Internal']] },
      { id: 'other-api', workspaceId: 'other', name: 'Shop API', folderPaths: [['Orders']] },
    ],
    requests: [{ id: 'list', collectionId: 'api', name: 'List orders', folderPath: ['Orders', 'Drafts'], method: 'GET', url: 'https://example.test/orders' }],
    activeId: 'list',
    openIds: ['list'],
  }, { preserveStorage: true });
  await page.goto('/');
  await expect(folder(page, 'Orders')).toBeVisible();
}

function folder(page: Page, name: string) {
  return page.locator('.collection-subfolder').filter({ has: page.locator('.folder-title', { hasText: new RegExp('^' + name + '$') }) });
}

function glyph(page: Page, name: string) {
  return folder(page, name).locator('.folder-glyph .collection-icon');
}

async function action(page: Page, name: string, label: string) {
  const row = folder(page, name);
  await row.locator('.folder-menu-btn').click();
  await row.locator('.folder-menu').getByRole('button', { name: label }).click();
}

function picker(page: Page) {
  return page.getByRole('dialog', { name: 'Folder icon and color' });
}

async function customize(page: Page, name: string, icon: string, color: string) {
  await action(page, name, 'Change icon and color');
  for (const label of [icon, color, 'Done']) await picker(page).getByRole('button', { name: label, exact: true }).click();
  await expect(glyph(page, name)).toHaveAttribute('data-icon', icon);
  await expect(glyph(page, name)).toHaveAttribute('data-color', color.toLowerCase());
}

async function rename(page: Page, name: string, next: string) {
  await folder(page, name).locator('.folder-title').dblclick();
  await expect(page.locator('.collection-settings-tab.active')).toBeVisible();
  const input = page.locator('.folder-name-input');
  await input.fill(next);
  await input.press('Enter');
}

async function remove(page: Page, name: string) {
  await action(page, name, 'Delete folder');
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.locator('.undo-toast')).toBeVisible();
  await expect(folder(page, name)).toHaveCount(0);
}

async function restore(page: Page, name: string) {
  await page.getByRole('button', { name: 'Recently deleted', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Restore folder ' + name, exact: true }).click();
  await expect(folder(page, name)).toBeVisible();
}

async function createOrders(page: Page) {
  const row = collectionRow(page, 'Shop API');
  await row.getByLabel('Collection menu').click();
  await row.getByRole('button', { name: 'Add folder', exact: true }).click();
  await fillPrompt(page, 'New folder', 'Orders');
  await expect(folder(page, 'Orders')).toBeVisible();
}

test('folder icons align only direct siblings and stay local to the workspace', async ({ page }) => {
  await setup(page);
  const original = await page.evaluate(() => window.__kurloE2E.store.collections);
  await expect(page.locator('.folder-glyph')).toHaveCount(0);
  await customize(page, 'Drafts', 'Flask', 'Purple');
  await expect(glyph(page, 'Archive')).toHaveAttribute('data-icon', 'Folder');
  await expect(page.locator('.folder-glyph')).toHaveCount(2);
  await customize(page, 'Orders', 'Box', 'Blue');
  await expect(glyph(page, 'Payments')).toHaveAttribute('data-color', 'default');
  await expect(glyph(page, 'Internal')).toHaveCount(0);
  await expect(glyph(page, 'Refunds')).toHaveCount(0);
  await expect(page.locator('.collection-glyph')).toHaveCount(0);
  expect(await page.evaluate(() => window.__kurloE2E.store.collections)).toEqual(original);
  for (const name of ['Other', 'Commerce']) {
    await page.getByRole('button', { name: 'Workspace switcher' }).click();
    await page.locator('.workspace-menu-select').filter({ hasText: name }).click();
    await expect(page.getByRole('button', { name: 'Workspace switcher' })).toContainText(name);
    if (name === 'Other') await expect(page.locator('.folder-glyph')).toHaveCount(0);
  }
  await expect(glyph(page, 'Drafts')).toHaveAttribute('data-icon', 'Flask');
  await expect(glyph(page, 'Orders')).toHaveAttribute('data-icon', 'Box');
});

test('inline rename of a long name shows its beginning with the whole name selected', async ({ page }) => {
  await setup(page);
  const longName = 'Orders and fulfillment for every regional warehouse';
  await action(page, 'Orders', 'Rename');
  await fillPrompt(page, 'Rename folder', longName);
  await folder(page, longName).locator('.folder-title').dblclick();
  const input = page.locator('.folder-name-input');
  await expect(input).toBeFocused();
  const state = () => input.evaluate((node: HTMLInputElement) => ({
    start: node.selectionStart, end: node.selectionEnd, scroll: node.scrollLeft, overflow: node.scrollWidth > node.clientWidth,
  }));
  await expect.poll(state).toEqual({ start: 0, end: longName.length, scroll: 0, overflow: true });
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-folder-rename-long.png'), animations: 'disabled' });
  await input.press('Escape');
});

test('request rows are highlighted across the whole row, like folders', async ({ page }) => {
  await setup(page);
  const request = page.locator('.collection-request-wrap').filter({ hasText: 'List orders' });
  const drafts = folder(page, 'Drafts');
  await drafts.getByRole('button', { name: 'Expand folder' }).click();
  await expect(request).toHaveClass(/\bactive\b/);
  await expect(request.locator('.collection-request')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  expect(await request.evaluate(node => getComputedStyle(node).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  const [row, folderBox] = [(await request.boundingBox())!, (await drafts.boundingBox())!];
  expect(Math.abs(row.x - folderBox.x)).toBeLessThan(1);
  expect(Math.abs(row.x + row.width - (folderBox.x + folderBox.width))).toBeLessThan(1);
  await drafts.hover();
  for (const colorScheme of ['dark', 'light'] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
    await reviewShot(page.locator('.sidebar'), { path: join(tmpdir(), `kurlo-sidebar-request-highlight-${colorScheme}.png`), animations: 'disabled' });
  }
});

test('folder picker previews, cancels and resets a single level after reload', async ({ page }) => {
  await setup(page);
  await customize(page, 'Orders', 'Box', 'Blue');
  await customize(page, 'Archive', 'Database', 'Amber');
  await folder(page, 'Drafts').locator('.folder-title').click({ button: 'right' });
  await folder(page, 'Drafts').locator('.folder-menu').getByRole('button', { name: 'Change icon and color' }).click();
  const dialog = picker(page);
  await dialog.getByRole('button', { name: 'Card', exact: true }).click();
  await dialog.getByRole('button', { name: 'Green' }).click();
  await expect(glyph(page, 'Drafts')).toHaveAttribute('data-icon', 'Card');
  for (const colorScheme of ['dark', 'light'] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
    await page.mouse.move(0, 0);
    await reviewShot(page, { path: join(tmpdir(), `kurlo-folder-icons-${colorScheme}.png`), animations: 'disabled' });
  }
  await page.keyboard.press('Escape');
  await expect(glyph(page, 'Drafts')).toHaveAttribute('data-icon', 'Folder');
  await page.reload();
  await expect(glyph(page, 'Archive')).toHaveAttribute('data-icon', 'Database');
  await glyph(page, 'Archive').click();
  await dialog.getByRole('button', { name: 'Reset to default' }).click();
  await expect(glyph(page, 'Drafts')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Done' }).click();
  await page.reload();
  await expect(glyph(page, 'Orders')).toHaveAttribute('data-icon', 'Box');
  await expect(glyph(page, 'Archive')).toHaveCount(0);
});

test('folder rename moves the entire branch, active settings and requests without styling a reused path', async ({ page }) => {
  await setup(page);
  await customize(page, 'Drafts', 'Card', 'Green');
  await customize(page, 'Orders', 'Box', 'Blue');
  await action(page, 'Drafts', 'Settings');
  const tab = page.locator('.collection-settings-tab .collection-icon');
  await expect(tab).toHaveAttribute('data-icon', 'Card');
  await action(page, 'Orders', 'Rename');
  await fillPrompt(page, 'Rename folder', '  Fulfillment  ');
  await expect(glyph(page, 'Fulfillment')).toHaveAttribute('data-icon', 'Box');
  await expect(glyph(page, 'Drafts')).toHaveAttribute('data-icon', 'Card');
  await expect(tab).toHaveAttribute('data-icon', 'Card');
  await action(page, 'Drafts', 'Rename');
  await fillPrompt(page, 'Rename folder', 'Ready');
  await expect(glyph(page, 'Ready')).toHaveAttribute('data-color', 'green');
  await expect(page.locator('.collection-settings-tab')).toContainText('Ready');
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.store.requests.find(r => r.id === 'list')?.folderPath)).toEqual(['Fulfillment', 'Ready']);
  await createOrders(page);
  await expect(glyph(page, 'Orders')).toHaveAttribute('data-color', 'default');
  const saved = await page.evaluate(() => window.__kurloE2E.store);
  await page.addInitScript(store => { window.__kurloE2E.store = store; }, saved);
  await page.reload();
  await expect(glyph(page, 'Orders')).toHaveAttribute('data-icon', 'Folder');
  await expect(glyph(page, 'Fulfillment')).toHaveAttribute('data-icon', 'Box');
  await expect(glyph(page, 'Ready')).toHaveAttribute('data-icon', 'Card');
});

test('folder rename conflicts leave both icons in place', async ({ page }) => {
  await setup(page);
  await customize(page, 'Orders', 'Box', 'Blue');
  await customize(page, 'Payments', 'Key', 'Amber');
  await rename(page, 'Payments', 'Orders');
  await expect(page.getByRole('dialog')).toContainText('already has a folder');
  await page.keyboard.press('Escape');
  await expect(glyph(page, 'Payments')).toHaveAttribute('data-icon', 'Key');
  await expect(glyph(page, 'Orders')).toHaveAttribute('data-icon', 'Box');
});

test('folder icons survive Undo and Recently deleted, including empty children', async ({ page }) => {
  await setup(page);
  await customize(page, 'Orders', 'Box', 'Blue');
  await customize(page, 'Archive', 'Database', 'Amber');
  await customize(page, 'Drafts', 'Card', 'Green');
  await remove(page, 'Orders');
  await expect(page.locator('.folder-glyph')).toHaveCount(0);
  await page.locator('.undo-toast').getByRole('button', { name: 'Undo' }).click();
  await expect(glyph(page, 'Archive')).toHaveAttribute('data-icon', 'Database');
  await remove(page, 'Orders');
  await page.locator('.undo-toast').getByRole('button', { name: 'Dismiss' }).click();
  await restore(page, 'Orders');
  await expect(glyph(page, 'Orders')).toHaveAttribute('data-icon', 'Box');
  await expect(glyph(page, 'Archive')).toHaveAttribute('data-color', 'amber');
  await expect(glyph(page, 'Drafts')).toHaveAttribute('data-color', 'green');
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.store.requests.filter(r => r.id === 'list').length)).toBe(1);
});

test('folder restore keeps the replacement icon and brings back missing child icons', async ({ page }) => {
  await setup(page);
  await customize(page, 'Orders', 'Box', 'Blue');
  await customize(page, 'Drafts', 'Card', 'Green');
  await remove(page, 'Orders');
  await page.locator('.undo-toast').getByRole('button', { name: 'Dismiss' }).click();
  await createOrders(page);
  await expect(glyph(page, 'Orders')).toHaveCount(0);
  await customize(page, 'Orders', 'Key', 'Pink');
  await restore(page, 'Orders');
  await expect(glyph(page, 'Orders')).toHaveAttribute('data-icon', 'Key');
  await expect(glyph(page, 'Drafts')).toHaveAttribute('data-icon', 'Card');
});

test('folder icons and requests return under a renamed parent when a deleted child is restored', async ({ page }) => {
  await setup(page);
  await customize(page, 'Drafts', 'Cart', 'Purple');
  await remove(page, 'Drafts');
  await page.locator('.undo-toast').getByRole('button', { name: 'Dismiss' }).click();
  await rename(page, 'Orders', 'Sales');
  await expect(folder(page, 'Sales')).toBeVisible();
  await restore(page, 'Drafts');
  await expect(folder(page, 'Orders')).toHaveCount(0);
  await expect(glyph(page, 'Drafts')).toHaveAttribute('data-icon', 'Cart');
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.store.requests.find(r => r.id === 'list')?.folderPath)).toEqual(['Sales', 'Drafts']);
});

test('folder icons survive deleting the whole collection and restoring it before a separately deleted folder', async ({ page }) => {
  await setup(page);
  await customize(page, 'Payments', 'Card', 'Green');
  await customize(page, 'Archive', 'Database', 'Amber');
  await remove(page, 'Archive');
  await page.locator('.undo-toast').getByRole('button', { name: 'Dismiss' }).click();
  const row = collectionRow(page, 'Shop API');
  await row.getByLabel('Collection menu').click();
  await row.getByRole('button', { name: 'Delete collection' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(row).toHaveCount(0);
  await page.locator('.undo-toast').getByRole('button', { name: 'Undo' }).click();
  await expect(glyph(page, 'Payments')).toHaveAttribute('data-icon', 'Card');
  await expect(folder(page, 'Archive')).toHaveCount(0);
  await restore(page, 'Archive');
  await expect(glyph(page, 'Archive')).toHaveAttribute('data-icon', 'Database');
});

test('folder rename keeps unsaved changes out of storage until manual save', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('kurlo.autosave.v1', 'false'));
  await setup(page);
  await customize(page, 'Drafts', 'Flask', 'Red');
  const url = page.getByLabel('Request URL');
  await url.fill('https://example.test/unsaved');
  const tab = page.locator('.saved-request-tab.active');
  await expect(tab).toHaveClass(/unsaved/);
  await action(page, 'Orders', 'Rename');
  await fillPrompt(page, 'Rename folder', 'Sales');
  const stored = () => page.evaluate(() => window.__kurloE2E.store.requests.find(r => r.id === 'list'));
  await expect.poll(stored).toMatchObject({ folderPath: ['Sales', 'Drafts'], url: 'https://example.test/orders' });
  await expect(tab).toHaveClass(/unsaved/);
  await expect(url).toHaveValue('https://example.test/unsaved');
  await expect(glyph(page, 'Drafts')).toHaveAttribute('data-icon', 'Flask');
  await url.press('Control+s');
  await expect.poll(stored).toMatchObject({ folderPath: ['Sales', 'Drafts'], url: 'https://example.test/unsaved' });
});

test('folder icons stay on an expanded fourth-level branch after renaming its root', async ({ page }) => {
  await installKurloBridge(page, '', 'browser/e2e', false, {
    collections: [{ id: 'api', workspaceId: 'workspace-e2e', name: 'API', folderPaths: [['Orders', 'Public', 'Version', 'Drafts'], ['Orders', 'Public', 'Version', 'Sent']] }],
    folderCollapsed: { 'api:Orders/Public': false, 'api:Orders/Public/Version': false },
  });
  await page.goto('/');
  await customize(page, 'Drafts', 'Mail', 'Teal');
  await rename(page, 'Orders', 'Sales');
  await expect(folder(page, 'Sales')).toBeVisible();
  await expect(glyph(page, 'Drafts')).toHaveAttribute('data-icon', 'Mail');
  await expect(glyph(page, 'Sent')).toHaveAttribute('data-icon', 'Folder');
  await expect(glyph(page, 'Public')).toHaveCount(0);
  await expect(glyph(page, 'Version')).toHaveCount(0);
});

test('folder icons keep the last saved path if a workspace rename cannot be written', async ({ page }) => {
  await setup(page);
  await customize(page, 'Drafts', 'Cart', 'Purple');
  await page.evaluate(() => { window.__kurloE2E.failSaves = true; });
  await rename(page, 'Orders', 'Sales');
  await expect(page.getByText(/changes could not be saved/i)).toBeVisible();
  await expect(glyph(page, 'Drafts')).toHaveAttribute('data-icon', 'Cart');
  await page.reload();
  await expect(folder(page, 'Orders')).toBeVisible();
  await expect(glyph(page, 'Drafts')).toHaveAttribute('data-icon', 'Cart');
});

test('folder icons stay usable on long names at high zoom without moving the count and menu', async ({ page }) => {
  const name = 'Order reporting and failed payments in the European region';
  await page.setViewportSize({ width: 900, height: 610 });
  await page.addInitScript(() => localStorage.setItem('kurlo.uiScale.v1', '1.5'));
  await installKurloBridge(page, '', 'browser/e2e', false, {
    collections: [{ id: 'api', workspaceId: 'workspace-e2e', name: 'API', folderPaths: [[name], ['Returns']] }],
  }, { preserveStorage: true });
  await page.goto('/');
  const row = folder(page, name);
  const position = () => row.evaluate(el => Array.from(el.querySelectorAll('.collection-count, .folder-menu-btn')).map(node => {
    const rect = node.getBoundingClientRect();
    return [rect.x, rect.y];
  }));
  await expect(row).toBeVisible();
  const before = await position();
  await customize(page, name, 'Key', 'Pink');
  expect(await position()).toEqual(before);
  await glyph(page, name).click();
  await expect(picker(page)).toBeInViewport({ ratio: 1 });
  await expect(picker(page).locator('.picker-head')).toContainText(name);
  await picker(page).getByRole('button', { name: 'Shield' }).click();
  await glyph(page, name).click();
  await expect(picker(page)).toHaveCount(0);
  await expect(glyph(page, name)).toHaveAttribute('data-icon', 'Key');
});

test('folder icons do not change on a declined deletion or a cancelled rename', async ({ page }) => {
  await setup(page);
  await customize(page, 'Drafts', 'Star', 'Orange');
  await folder(page, 'Drafts').locator('.folder-title').dblclick();
  await page.locator('.folder-name-input').fill('Discarded');
  await page.keyboard.press('Escape');
  await action(page, 'Orders', 'Delete folder');
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(glyph(page, 'Drafts')).toHaveAttribute('data-icon', 'Star');
  await expect(page.locator('.undo-toast')).toHaveCount(0);
  await page.reload();
  await expect(glyph(page, 'Drafts')).toHaveAttribute('data-color', 'orange');
});
