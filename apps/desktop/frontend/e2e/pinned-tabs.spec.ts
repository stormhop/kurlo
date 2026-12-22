import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openRecentlyDeleted } from './support/actions';
import { installKurloBridge } from './support/bridge';
import { reviewShot } from './support/reviewShot';

const names = ['Login', 'Refresh', 'Profile', 'List orders', 'Create order', 'Customers', 'Payments', 'Health', 'Invoices', 'Update address', 'Logout'];
const requests = names.map((name, i) => ({
  id: 'tab-' + i, name, collectionId: 'shop', collection: 'Shop API', requestType: 'http',
  method: [0, 1, 4, 10].includes(i) ? 'POST' : 'GET', url: 'https://api.example.test/' + name.toLowerCase().replace(' ', '-'),
}));

async function start(page: Page, count = 4, preview = false) {
  await page.setViewportSize({ width: 1360, height: 760 });
  await installKurloBridge(page, '', 'darwin/e2e', false, {
    workspaces: [{ id: 'workspace-e2e', name: 'Commerce' }, { id: 'second', name: 'Other' }],
    collections: [{ id: 'shop', workspaceId: 'workspace-e2e', name: 'Shop API' }, { id: 'other', workspaceId: 'second', name: 'Other API' }],
    requests: [...requests, { ...requests[0], id: 'other-login', name: 'Other login', collectionId: 'other', collection: 'Other API' }],
    activeId: 'tab-0', openIds: requests.slice(0, count).map(r => r.id),
  }, { preserveStorage: true });
  await page.addInitScript(enabled => {
    localStorage.setItem('kurlo.previewTabs.v1', String(enabled));
    localStorage.setItem('kurlo.autosave.v1', 'false');
    const saved = sessionStorage.getItem('saved-tab-view');
    if (saved) window.__kurloE2E.store = JSON.parse(saved);
  }, preview);
  await page.goto('/');
  await expect(page.getByLabel('Request URL')).toHaveValue(requests[0].url);
}

const tab = (page: Page, index: number) => page.locator(`[data-request-tab-id="tab-${index}"]`);
const pins = (page: Page) => page.locator('.pinned-tabs .saved-request-tab.pinned .tab-title');
const regular = (page: Page) => page.locator('.saved-request-tabs [data-request-tab-id] .tab-title');
const menu = (page: Page) => page.getByRole('menu', { name: 'Tab', exact: true });

async function action(page: Page, index: number, name = 'Pin tab') {
  await tab(page, index).getByRole('tab').click({ button: 'right' });
  await menu(page).getByRole('menuitem', { name, exact: true }).click();
}

async function reload(page: Page) {
  await page.evaluate(() => sessionStorage.setItem('saved-tab-view', JSON.stringify(window.__kurloE2E.store)));
  await page.reload();
}

test('pin and unpin a saved tab without changing the active request or the workspace files', async ({ page }) => {
  await start(page);
  const saves = await page.evaluate(() => window.__kurloE2E.savedStores.length);
  await action(page, 2);
  await expect(pins(page)).toHaveText(['Profile']);
  await expect(regular(page)).toHaveText(['Login', 'Refresh', 'List orders']);
  await expect(tab(page, 0)).toHaveClass(/active/);
  await expect(tab(page, 2).locator('.tab-close')).toHaveCount(0);
  await tab(page, 2).getByRole('button', { name: 'Unpin tab' }).click();
  await expect(pins(page)).toHaveCount(0);
  await expect(regular(page)).toHaveText(['Profile', 'Login', 'Refresh', 'List orders']);
  await action(page, 0);
  await action(page, 0, 'Unpin tab');
  await expect(page.locator('.pinned-tabs')).toHaveCount(0);
  expect(await page.evaluate(() => window.__kurloE2E.savedStores.length)).toBe(saves);
});

test('pinning promotes a preview and drafts cannot be pinned', async ({ page }) => {
  await start(page, 1, true);
  await page.locator('.collection-request').filter({ hasText: 'Refresh' }).click();
  await expect(tab(page, 1)).toHaveClass(/preview/);
  await action(page, 1);
  await expect(tab(page, 1)).not.toHaveClass(/preview/);
  await page.locator('.collection-request').filter({ hasText: 'Profile' }).click();
  await expect(tab(page, 2)).toHaveClass(/preview/);
  await expect(pins(page)).toHaveText(['Refresh']);
  await page.getByLabel('New unsaved request').click();
  await page.locator('.saved-request-tab.draft').click({ button: 'right' });
  await expect(menu(page)).toBeVisible();
  await expect(menu(page).getByRole('menuitem', { name: 'Pin tab', exact: true })).toHaveCount(0);
});

test('pinned requests from two workspaces stay visible together after reload', async ({ page }) => {
  await start(page);
  await action(page, 1);
  await page.getByLabel('Workspace switcher').click();
  await page.locator('.workspace-menu-select').filter({ hasText: 'Other' }).click();
  await page.locator('.collection-request').filter({ hasText: 'Other login' }).click();
  await page.locator('[data-request-tab-id="other-login"]').click({ button: 'right' });
  await menu(page).getByRole('menuitem', { name: 'Pin tab', exact: true }).click();
  await expect(pins(page)).toHaveText(['Refresh', 'Other login']);
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.store.openIds?.slice(0, 2))).toEqual(['tab-1', 'other-login']);
  await reload(page);
  await expect(pins(page)).toHaveText(['Refresh', 'Other login']);
  await tab(page, 1).getByRole('tab').click();
  await expect(page.getByLabel('Workspace switcher')).toContainText('Commerce');
  await expect(pins(page)).toHaveText(['Refresh', 'Other login']);
});

test('pinned tabs survive middle click, close shortcuts and all batch close actions', async ({ page }) => {
  await start(page, 6);
  await action(page, 0);
  await action(page, 1);
  await tab(page, 0).click({ button: 'middle' });
  await page.keyboard.press('Meta+w');
  await page.keyboard.press('Alt+Meta+w');
  await expect(pins(page)).toHaveText(['Login', 'Refresh']);
  await action(page, 3, 'Close tabs to the right');
  await expect(regular(page)).toHaveText(['Profile', 'List orders']);
  await action(page, 2, 'Close other tabs');
  await expect(regular(page)).toHaveText(['Profile']);
  await action(page, 0, 'Close unpinned tabs');
  await expect(regular(page)).toHaveCount(0);
  await expect(pins(page)).toHaveText(['Login', 'Refresh']);
  await action(page, 1, 'Unpin and close');
  await expect(pins(page)).toHaveText(['Login']);
  await expect(tab(page, 1)).toHaveCount(0);
});

test('explicit close of a dirty pin keeps its edits and pin on cancel', async ({ page }) => {
  await start(page);
  await action(page, 0);
  const url = page.getByLabel('Request URL');
  await url.fill('https://api.example.test/edited');
  await expect(tab(page, 0).locator('.pinned-dirty')).toBeVisible();
  await action(page, 0, 'Unpin and close');
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(pins(page)).toHaveText(['Login']);
  await expect(url).toHaveValue('https://api.example.test/edited');
  await action(page, 0, 'Unpin and close');
  await page.getByRole('dialog').getByRole('button', { name: "Don't Save" }).click();
  await expect(tab(page, 0)).toHaveCount(0);
  await reload(page);
  await expect(tab(page, 1)).toBeVisible();
  await expect(pins(page)).toHaveCount(0);
});

test('undo restores the pin after deleting its request', async ({ page }) => {
  await start(page);
  await action(page, 1);
  const row = page.locator('.collection-request-wrap').filter({ hasText: 'Refresh' });
  await row.getByLabel('Request menu').click();
  await row.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.locator('.undo-toast')).toBeVisible();
  await expect(pins(page)).toHaveCount(0);
  await page.locator('.undo-toast').getByRole('button', { name: 'Undo' }).click();
  await expect(pins(page)).toHaveText(['Refresh']);
  await expect(tab(page, 1)).toHaveCount(1);
});

test('pinned tabs stay fixed during scrolling and overflow into a separate list', async ({ page }) => {
  await start(page, 11);
  await action(page, 0);
  await action(page, 1);
  await tab(page, 3).getByRole('tab').click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.mouse.move(0, 80);
  const strip = page.locator('.request-tab-strip');
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-pinned-dark.png'), animations: 'disabled' });
  await tab(page, 2).getByRole('tab').click({ button: 'right' });
  await expect(menu(page)).toBeVisible();
  const anchor = (await tab(page, 2).boundingBox())!;
  expect((await menu(page).boundingBox())!.y).toBeGreaterThanOrEqual(anchor.y + anchor.height);
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-pin-menu.png'), animations: 'disabled' });
  await page.keyboard.press('Escape');
  const first = await tab(page, 0).boundingBox();
  const list = page.locator('.saved-request-tabs');
  await list.evaluate(node => { node.scrollLeft = node.scrollWidth; });
  await expect.poll(() => list.evaluate(node => node.scrollLeft)).toBeGreaterThan(0);
  expect(await tab(page, 0).boundingBox()).toEqual(first);
  await list.evaluate(node => { node.scrollLeft = 0; });
  for (const i of [2, 3, 4, 5]) await action(page, i);
  await page.setViewportSize({ width: 1000, height: 710 });
  await page.emulateMedia({ colorScheme: 'light' });
  const more = page.getByRole('button', { name: 'More pinned tabs' });
  await more.click();
  const pinList = page.getByRole('listbox', { name: 'Pinned tabs' });
  await expect(pinList.getByRole('option')).toHaveCount(6);
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-pinned-light.png'), animations: 'disabled' });
  await pinList.getByRole('option').filter({ hasText: 'Customers' }).click();
  await expect(tab(page, 5)).toHaveClass(/active/);
  await page.getByRole('button', { name: 'All open tabs' }).click();
  const all = page.getByRole('listbox', { name: 'Open tabs', exact: true });
  await expect(all.getByText('Pinned', { exact: true })).toBeVisible();
  await expect(all.getByText('Open tabs', { exact: true })).toBeVisible();
  await expect(all.getByRole('option')).toHaveCount(12);
  await page.keyboard.press('Escape');
  await expect(all).toHaveCount(0);
  await page.setViewportSize({ width: 840, height: 640 });
  expect(await strip.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});

test('pinned tabs can be reordered within their group and remember the order', async ({ page }) => {
  await start(page);
  await action(page, 0);
  await action(page, 1);
  const second = tab(page, 1);
  const box = (await second.boundingBox())!;
  await tab(page, 0).dragTo(second, { targetPosition: { x: box.width - 6, y: box.height / 2 } });
  await expect(pins(page)).toHaveText(['Refresh', 'Login']);
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.store.openIds)).toEqual(['tab-1', 'tab-0', 'tab-2', 'tab-3']);
  await reload(page);
  await expect(pins(page)).toHaveText(['Refresh', 'Login']);
});

test('pinned tab close shortcuts skip pins, and cancellation stops the batch at the edited request', async ({ page }) => {
  await start(page, 5);
  await action(page, 0);
  await action(page, 1);
  await tab(page, 3).getByRole('tab').click();
  await page.getByLabel('Request URL').fill('https://api.example.test/edited');
  await expect(tab(page, 3)).toHaveClass(/unsaved/);
  await page.locator('.request-editor').click({ position: { x: 8, y: 8 } });
  await page.keyboard.press('Meta+Shift+w');
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(pins(page)).toHaveText(['Login', 'Refresh']);
  await expect(regular(page)).toHaveText(['List orders', 'Create order']);
  await page.keyboard.press('Meta+Alt+Shift+w');
  await expect(regular(page)).toHaveText(['List orders']);
  await expect(pins(page)).toHaveText(['Login', 'Refresh']);
});

test('pinned tabs restore their positions when a collection is removed and restored', async ({ page }) => {
  await start(page);
  await action(page, 2);
  await action(page, 1);
  const row = page.locator('.collection-folder').filter({ hasText: 'Shop API' });
  await row.getByLabel('Collection menu').click();
  await row.getByRole('button', { name: 'Delete collection' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.locator('.undo-toast')).toBeVisible();
  await expect(pins(page)).toHaveCount(0);
  await page.locator('.undo-toast').getByRole('button', { name: 'Dismiss' }).click();
  await page.getByLabel('Workspace switcher').click();
  await page.locator('.workspace-menu-select').filter({ hasText: 'Commerce' }).click();
  await openRecentlyDeleted(page);
  await page.getByRole('menuitem', { name: 'Restore collection Shop API' }).click();
  await expect(pins(page)).toHaveText(['Profile', 'Refresh']);
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.store.openIds?.slice(0, 2))).toEqual(['tab-2', 'tab-1']);
  await reload(page);
  await expect(pins(page)).toHaveText(['Profile', 'Refresh']);
});

test('pinned tab order stays global when switching by number and closing the last regular tab', async ({ page }) => {
  await start(page, 3);
  await action(page, 2);
  await action(page, 1);
  await tab(page, 0).getByRole('tab').click();
  await page.keyboard.press('Meta+1');
  await expect(tab(page, 2)).toHaveClass(/active/);
  await page.keyboard.press('Meta+2');
  await expect(tab(page, 1)).toHaveClass(/active/);
  await action(page, 0, 'Close');
  await expect(regular(page)).toHaveCount(0);
  await expect(pins(page)).toHaveText(['Profile', 'Refresh']);
  await action(page, 2, 'Unpin and close');
  await action(page, 1, 'Unpin and close');
  await expect(page.locator('.pinned-tabs')).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Overview', exact: true })).toHaveAttribute('aria-selected', 'true');
});

for (const platform of ['darwin', 'windows', 'linux']) {
  test(`pinned tabs remain accessible at high zoom in a narrow ${platform} window`, async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 760 });
    await installKurloBridge(page, '', platform + '/e2e', false, {
      collections: [{ id: 'shop', workspaceId: 'workspace-e2e', name: 'Shop API' }],
      requests, openIds: requests.map(r => r.id), activeId: 'tab-0',
    }, { preserveStorage: true });
    await page.goto('/');
    for (const index of [0, 1, 2, 3, 4, 5]) await action(page, index);
    await page.evaluate(() => localStorage.setItem('kurlo.uiScale.v1', '1.5'));
    await reload(page);
    for (const width of [1100, 950, 850]) {
      await page.setViewportSize({ width, height: 680 });
      const all = page.getByRole('button', { name: 'All open tabs' });
      await expect(all).toBeVisible();
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const compact = await page.locator('.request-tab-strip.compact-pins').count() > 0;
      const more = compact ? all : page.getByRole('button', { name: 'More pinned tabs' });
      const bounds = await page.locator('.request-tab-strip').evaluate(el => {
        const controls = el.parentElement!.querySelector('.searchbar-right')!.getBoundingClientRect();
        const all = el.querySelector('.tab-overflow-btn')!.getBoundingClientRect();
        return { width: el.clientWidth, overflow: el.scrollWidth - el.clientWidth, gap: controls.left - all.right };
      });
      expect(bounds.gap, JSON.stringify({ width, bounds })).toBeGreaterThanOrEqual(0);
      expect(bounds.overflow, JSON.stringify({ width, bounds })).toBeLessThanOrEqual(1);
      await more.click();
      const choices = page.getByRole('listbox', { name: compact ? 'Open tabs' : 'Pinned tabs', exact: true });
      await expect(choices).toBeInViewport({ ratio: 1 });
      await expect(choices.getByRole('option')).toHaveCount(compact ? requests.length + 1 : 6);
      if (width === 850) await reviewShot(page, { path: join(tmpdir(), `kurlo-pins-zoom-${platform}.png`), animations: 'disabled' });
      await page.keyboard.press('End');
      await expect(choices.getByRole('option').last()).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(choices).toHaveCount(0);
    }
  });
}

test('pinned request deletion and Undo retain unsaved edits without writing them to the collection', async ({ page }) => {
  await start(page);
  await action(page, 0);
  await action(page, 1);
  const url = page.getByLabel('Request URL');
  await url.fill('https://api.example.test/local-only');
  await expect(tab(page, 0)).toHaveClass(/unsaved/);
  const row = page.locator('.collection-request-wrap').filter({ hasText: 'Login' });
  await row.getByLabel('Request menu').click();
  await row.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await page.locator('.undo-toast').getByRole('button', { name: 'Undo' }).click();
  await expect(pins(page)).toHaveText(['Login', 'Refresh']);
  await tab(page, 0).getByRole('tab').click();
  await expect(url).toHaveValue('https://api.example.test/local-only', { timeout: 2000 });
  await expect(tab(page, 0)).toHaveClass(/unsaved/);
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.store.requests.find(r => r.id === 'tab-0')?.url)).toBe(requests[0].url);
});

test('pinned request keeps its identity after rename, side view and reopening other tabs', async ({ page }) => {
  await start(page);
  await action(page, 1);
  await action(page, 1, 'Open to the side');
  await expect(page.getByRole('region', { name: 'Side request' }).getByLabel('Request name')).toHaveValue('Refresh');
  await tab(page, 1).getByRole('tab').click();
  const editor = page.locator('.request-panes > .request-pane');
  await editor.getByLabel('Request name').fill('Refresh credentials');
  await editor.getByLabel('Request name').press('Enter');
  await expect(pins(page)).toHaveText(['Refresh credentials']);
  await editor.getByLabel('Request URL').press('Meta+s');
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.store.requests.find(r => r.id === 'tab-1')?.name)).toBe('Refresh credentials');
  await reload(page);
  await expect(pins(page)).toHaveText(['Refresh credentials']);
  await action(page, 2, 'Close');
  await page.keyboard.press('Meta+Shift+t');
  await expect(tab(page, 2)).toBeVisible();
  await expect(pins(page)).toHaveText(['Refresh credentials']);
});

test('pinned tabs and the saved request survive a failed save on explicit close', async ({ page }) => {
  await start(page);
  await action(page, 0);
  await page.getByLabel('Request URL').fill('https://api.example.test/edited');
  await expect(tab(page, 0)).toHaveClass(/unsaved/);
  await page.evaluate(() => { window.__kurloE2E.failSaves = true; });
  await action(page, 0, 'Unpin and close');
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText(/changes could not be saved/i)).toBeVisible();
  await expect(tab(page, 0)).toHaveClass(/pinned/);
  await expect(tab(page, 0)).toHaveClass(/unsaved/);
  expect(await page.evaluate(() => window.__kurloE2E.store.requests.find(r => r.id === 'tab-0')?.url)).toBe(requests[0].url);
  await page.evaluate(() => { window.__kurloE2E.failSaves = false; });
  await action(page, 0, 'Unpin and close');
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
  await expect(tab(page, 0)).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.store.requests.find(r => r.id === 'tab-0')?.url)).toBe('https://api.example.test/edited');
});

test('pinned tabs restore valid IDs only, and the overflow menu can unpin a hidden request', async ({ page }) => {
  await start(page, 1);
  await action(page, 0);
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find(name => name.startsWith('kurlo.pinned-tabs.v1.'))!;
    localStorage.setItem(key, JSON.stringify(['missing', 'tab-0', 0, 'tab-0', 'tab-1', 'tab-2', 'tab-3', 'tab-4', 'tab-5']));
  });
  await page.setViewportSize({ width: 1000, height: 660 });
  await reload(page);
  const more = page.getByRole('button', { name: 'More pinned tabs' });
  await more.click();
  const list = page.getByRole('listbox', { name: 'Pinned tabs' });
  await expect(list.getByRole('option')).toHaveCount(6);
  await list.getByRole('option').last().click({ button: 'right' });
  await menu(page).getByRole('menuitem', { name: 'Unpin tab', exact: true }).click();
  await expect(regular(page)).toHaveText(['Customers']);
  await expect(tab(page, 0)).toHaveClass(/active/);
  await more.click();
  await expect(list.getByRole('option')).toHaveCount(5);
  await page.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
});

test('pinned connection stays open across batch close and does not reconnect on unpin', async ({ page }) => {
  const ws = { ...requests[0], requestType: 'ws', name: 'Events', method: 'GET', url: 'wss://api.example.test/events' };
  await installKurloBridge(page, '', 'browser/e2e', false, {
    collections: [{ id: 'shop', workspaceId: 'workspace-e2e', name: 'Shop API' }],
    requests: [ws, requests[1]], activeId: ws.id, openIds: [ws.id, requests[1].id],
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  const disconnect = page.getByRole('button', { name: 'Disconnect', exact: true });
  await expect(disconnect).toBeVisible();
  await action(page, 0);
  await tab(page, 1).getByRole('tab').click();
  await action(page, 1, 'Close unpinned tabs');
  await expect(disconnect).toBeVisible();
  await expect(pins(page)).toHaveText(['Events']);
  await action(page, 0, 'Unpin tab');
  await expect(disconnect).toBeVisible();
  expect(await page.evaluate(() => window.__kurloE2E.webSocketConnects.length)).toBe(1);
});

test('pinned tabs show a local preference error and remain usable if storage is blocked', async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('kurlo.pinned-tabs.v1.')) throw new DOMException('Storage full', 'QuotaExceededError');
      set.call(this, key, value);
    };
  });
  await action(page, 1);
  await expect(page.getByText('Could not save pinned tabs on this device.')).toBeVisible();
  await expect(pins(page)).toHaveText(['Refresh']);
  await action(page, 0, 'Close unpinned tabs');
  await expect(pins(page)).toHaveText(['Refresh']);
  await expect(page.getByLabel('Request URL')).toHaveValue(requests[1].url);
});

test('pinned tabs and ordinary tabs can be reordered independently', async ({ page }) => {
  await start(page, 5);
  await action(page, 1);
  await action(page, 2);
  const target = tab(page, 0);
  await tab(page, 4).dragTo(target, { targetPosition: { x: 5, y: 12 } });
  await expect(regular(page)).toHaveText(['Create order', 'Login', 'List orders']);
  await expect(pins(page)).toHaveText(['Refresh', 'Profile']);
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.store.openIds)).toEqual(['tab-1', 'tab-2', 'tab-4', 'tab-0', 'tab-3']);
  await reload(page);
  await expect(pins(page)).toHaveText(['Refresh', 'Profile']);
  await expect(regular(page)).toHaveText(['Create order', 'Login', 'List orders']);
});
