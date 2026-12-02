import { expect, test, type Page } from '@playwright/test';
import { installKurloBridge } from './support/bridge';

function request(id: string, name: string, folderPath: string[] = []) {
  return { id, name, collectionId: 'col', collection: 'Shop', folderPath, requestType: 'http', method: 'GET', url: `https://example.test/${id}` };
}

const filler = Array.from({ length: 60 }, (_, index) => request(`fill-${index}`, `Filler ${String(index).padStart(2, '0')}`, ['Catalog']));

async function open(page: Page, autosave: boolean) {
  await installKurloBridge(page, '', 'browser/e2e', false, {
    collections: [{ id: 'col', workspaceId: 'workspace-e2e', name: 'Shop' }],
    requests: [request('first', 'First', ['Catalog']), ...filler, request('deep', 'Deep refund', ['Orders', 'Refunds']), request('root', 'Root request')],
    activeId: 'root',
    openIds: ['deep', 'root', 'first'],
  } as never);
  await page.addInitScript(value => localStorage.setItem('kurlo.autosave.v1', String(value)), autosave);
  await page.goto('/');
}

const tab = (page: Page, name: string) => page.locator('.saved-request-tab').filter({ hasText: name }).getByText(name);
const row = (page: Page, name: string) => page.locator('.collection-list .collection-request-wrap').filter({ hasText: name });

test('shows the request of the opened tab in the sidebar tree', async ({ page }) => {
  await open(page, true);
  await expect(row(page, 'Deep refund')).toHaveCount(0);
  await tab(page, 'Deep refund').click();
  await expect(row(page, 'Deep refund')).toHaveClass(/\bactive\b/);
  await expect(row(page, 'Deep refund')).toBeInViewport({ ratio: 1 });
  await tab(page, 'First').click();
  await expect(row(page, 'First')).toBeInViewport({ ratio: 1 });

  await tab(page, 'Deep refund').click();
  await expect(row(page, 'Deep refund')).toBeInViewport({ ratio: 1 });
  await page.locator('.collection-subfolder').filter({ hasText: 'Refunds' }).getByLabel('Collapse folder').click();
  await expect(row(page, 'Deep refund')).toHaveCount(0);
  await page.waitForTimeout(400);
  await expect(row(page, 'Deep refund')).toHaveCount(0);

  await page.keyboard.press('Control+K');
  await page.getByPlaceholder('Search requests, chats and commands…').fill('> show in sidebar');
  await expect(page.locator('[data-command-id="request-show-in-sidebar"]')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(row(page, 'Deep refund')).toBeInViewport({ ratio: 1 });
});

test('saves every changed tab with one shortcut', async ({ page }) => {
  await open(page, false);
  const url = page.getByLabel('Request URL');
  await url.fill('https://example.test/root-edited');
  await tab(page, 'First').click();
  await expect(url).toHaveValue('https://example.test/first');
  await url.fill('https://example.test/first-edited');
  await expect(page.locator('.saved-request-tab.unsaved')).toHaveCount(2);
  await page.keyboard.press('Control+Shift+S');
  await expect(page.locator('.saved-request-tab.unsaved')).toHaveCount(0);
  await expect(page.getByText('Saved 2 requests')).toBeVisible();
  const urls = await page.evaluate(() => {
    const saved = (window as unknown as { __kurloE2E: { store: { requests: Array<{ id: string; url: string }> } } }).__kurloE2E.store.requests;
    return saved.filter(item => ['root', 'first'].includes(item.id)).map(item => item.url).sort();
  });
  expect(urls).toEqual(['https://example.test/first-edited', 'https://example.test/root-edited']);
});

test('lists the runs of the open request and opens one', async ({ page }) => {
  await open(page, false);
  await expect(page.getByRole('button', { name: 'Request runs' })).toHaveCount(0);
  for (const count of [1, 2]) {
    await page.getByRole('button', { name: /^Send/ }).first().click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __kurloE2E: { sentRequests: unknown[] } }).__kurloE2E.sentRequests.length)).toBe(count);
    await expect(page.locator('.response-status-bar')).toBeVisible();
  }
  await page.getByRole('button', { name: 'Request runs' }).click();
  const runs = page.getByRole('menu', { name: 'Request runs' }).getByRole('menuitem');
  await expect(runs).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(runs).toHaveCount(0);
  await page.getByRole('button', { name: 'Request runs' }).click();
  await runs.last().click();
  await expect(page.getByRole('region', { name: 'History entry' })).toContainText('Root request');
  await page.locator('.history-detail-link').click();
  await expect(page.getByLabel('Request URL')).toHaveValue('https://example.test/root');
  await tab(page, 'First').click();
  await expect(page.getByRole('button', { name: 'Request runs' })).toHaveCount(0);
});
