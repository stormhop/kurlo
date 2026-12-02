import { expect, test, type Page } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installKurloBridge } from './support/bridge';
import { reviewShot } from './support/reviewShot';

const collection = { id: 'split-collection', workspaceId: 'workspace-e2e', name: 'Split requests' };
const requests = ['One', 'Two', 'Three'].map(name => ({
  id: name.toLowerCase(), name, collectionId: collection.id, collection: collection.name,
  requestType: 'http', method: 'GET', url: `https://example.test/${name.toLowerCase()}`, auth: { type: 'none' },
}));

async function start(page: Page, { autosave = true, preview = false, openIds = ['one', 'two'] } = {}, saved: Record<string, unknown>[] = requests) {
  await installKurloBridge(page, '', 'browser/e2e', false, { collections: [collection], requests: saved, activeId: 'one', openIds });
  await page.addInitScript(({ autosave, preview }) => {
    localStorage.setItem('kurlo.autosave.v1', String(autosave));
    localStorage.setItem('kurlo.previewTabs.v1', String(preview));
  }, { autosave, preview });
  await page.goto('/');
  await expect(page.getByLabel('Request URL')).toHaveValue(requests[0].url);
}

const side = (page: Page) => page.getByRole('region', { name: 'Side request' });
const editor = (page: Page) => page.locator('.request-panes > .request-pane');
const storedUrl = (page: Page, id: string) => page.evaluate(id => window.__kurloE2E.store.requests.find(request => request.id === id)?.url, id);

async function splitFromTab(page: Page, name: string) {
  await page.locator('.saved-request-tab').filter({ hasText: name }).getByRole('tab').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Open to the side' }).click();
  await expect(side(page).getByLabel('Request name')).toHaveValue(name);
}

async function sidebarSplit(page: Page, name: string) {
  await page.locator('.collection-list .collection-request').filter({ hasText: name }).click({ button: 'right' });
  await page.locator('.request-menu').getByText('Open to the side').click();
  await expect(side(page).getByLabel('Request name')).toHaveValue(name);
}

for (const autosave of [true, false]) {
  test(`keeps edits with their own request in split view with ${autosave ? 'autosave' : 'manual save'}`, async ({ page }) => {
    await start(page, { autosave });
    await splitFromTab(page, 'Two');
    const url = editor(page).getByLabel('Request URL');
    const sideUrl = side(page).getByLabel('Request URL');
    await expect(url).toHaveValue(requests[0].url);
    const editorLeft = (await url.boundingBox())!.x;

    await url.fill('https://edited.test/one');
    await side(page).getByRole('button', { name: 'Edit Two' }).click();
    await expect(url).toHaveValue(requests[1].url);
    await expect(sideUrl).toHaveValue('https://edited.test/one');
    expect((await url.boundingBox())!.x).toBeGreaterThan(editorLeft + 200);

    await url.fill('https://edited.test/two');
    await side(page).getByRole('button', { name: 'Edit One' }).click();
    await expect(url).toHaveValue('https://edited.test/one');
    await expect(sideUrl).toHaveValue('https://edited.test/two');
    expect(Math.abs((await url.boundingBox())!.x - editorLeft)).toBeLessThan(2);

    if (autosave) {
      await expect.poll(() => storedUrl(page, 'one')).toBe('https://edited.test/one');
      await expect.poll(() => storedUrl(page, 'two')).toBe('https://edited.test/two');
    } else {
      expect(await storedUrl(page, 'one')).toBe(requests[0].url);
      await editor(page).getByRole('button', { name: 'Save', exact: true }).click();
      await expect.poll(() => storedUrl(page, 'one')).toBe('https://edited.test/one');
      expect(await storedUrl(page, 'two')).toBe(requests[1].url);
    }
  });
}

test('shows the inactive request exactly as in the editor and keeps its section', async ({ page }) => {
  const body = JSON.stringify({ rows: Array.from({ length: 60 }, (_, index) => index) }, null, 2);
  const post = { method: 'POST', bodyType: 'json', rawBodyType: 'json', headers: [{ id: 1, enabled: true, key: 'X-Trace', value: 'abc', description: '' }] };
  await page.setViewportSize({ width: 1600, height: 900 });
  await start(page, {}, [{ ...requests[0], ...post, bodyContent: body }, { ...requests[1], ...post, bodyContent: '{"name":"Two"}' }, requests[2]]);
  await splitFromTab(page, 'Two');
  await editor(page).getByRole('tab', { name: /^Body/ }).first().click();
  await editor(page).getByRole('button', { name: 'Send', exact: true }).click();
  await expect(editor(page).locator('.response-area .status-badge')).toBeVisible();
  const look = (root: ReturnType<typeof editor>) => root.evaluate(element => ({
    tabs: [...element.querySelectorAll('.request-editor-tabs-shell .tab, .response-mini-tabs .tab')].map(tab => `${tab.textContent?.replace(/\s+/g, ' ').trim()}:${tab.getAttribute('aria-selected')}`),
    status: element.querySelector('.response-status-bar .status-left')?.textContent,
    body: element.querySelector('.cm-content')?.textContent?.slice(0, 60),
    tops: ['.request-bar', '.request-editor-tabs-shell', '.tab-content', '.response-area', '.response-mini-tabs'].map(selector => Math.round(element.querySelector(selector)!.getBoundingClientRect().top)),
  }));
  const active = await look(editor(page));
  expect(active.body).toContain('rows');

  await side(page).getByRole('button', { name: 'Edit Two' }).click();
  await expect(editor(page).getByLabel('Request URL')).toHaveValue(requests[1].url);
  await expect.poll(() => look(side(page).locator('.request-pane'))).toEqual(active);
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-split-contents.png'), animations: 'disabled' });

  const scroller = side(page).locator('.cm-scroller').first();
  const box = (await scroller.boundingBox())!;
  await page.mouse.move(box.x + 100, box.y + 60);
  await page.mouse.wheel(0, 200);
  await expect.poll(() => scroller.evaluate(element => element.scrollTop)).toBeGreaterThan(50);
  await expect(side(page).getByLabel('Request URL')).toHaveValue(requests[0].url);

  await side(page).getByRole('button', { name: 'Edit One' }).click();
  await expect(editor(page).getByLabel('Request URL')).toHaveValue(requests[0].url);
  await expect.poll(() => look(editor(page))).toEqual(active);
  expect(await page.evaluate(() => window.__kurloE2E.store.requests.find(request => request.id === 'one')?.bodyContent)).toBe(body);
});

test('shows a response that arrives while its request is inactive', async ({ page }) => {
  await start(page);
  await splitFromTab(page, 'Two');
  await editor(page).getByRole('button', { name: 'Send', exact: true }).click();
  await side(page).getByRole('button', { name: 'Edit Two' }).click();
  await expect(editor(page).getByLabel('Request URL')).toHaveValue(requests[1].url);
  await expect(side(page).locator('.response-area .status-badge')).toBeVisible();
  await expect(editor(page).locator('.response-area .status-badge')).toHaveCount(0);
});

for (const requestType of ['graphql', 'ws', 'socketio', 'grpc', 'kafka', 'mqtt', 'mcp', 'ai', 'sse']) {
  test(`renders an inactive ${requestType} request without errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await start(page, {}, [requests[0], { ...requests[1], requestType: requestType === 'sse' ? 'http' : requestType, method: requestType === 'sse' ? 'SSE' : 'GET', url: 'localhost:9092' }, requests[2]]);
    await splitFromTab(page, 'Two');
    await expect(side(page).locator('.tab-content > *').first()).toBeAttached();
    await expect(side(page).locator('.request-split > *').nth(2)).toBeVisible();
    await expect(editor(page).getByLabel('Request URL')).toHaveValue(requests[0].url);
    await side(page).getByRole('button', { name: 'Edit Two' }).click();
    await expect(side(page).getByLabel('Request URL')).toHaveValue(requests[0].url);
    expect(errors).toEqual([]);
  });
}

test('resizes the two requests within limits and keeps the sizes when switching', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await start(page);
  await splitFromTab(page, 'Two');
  const divider = page.getByRole('button', { name: 'Resize split view' });
  const panes = (await page.locator('.request-panes').boundingBox())!;
  const share = async () => ((await divider.boundingBox())!.x - panes.x) / panes.width;
  const drag = async (delta: number) => {
    const box = (await divider.boundingBox())!;
    await page.mouse.move(box.x + 2, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x + 2 + delta, box.y + 200, { steps: 5 });
    await page.mouse.up();
  };
  expect(await share()).toBeCloseTo(0.5, 2);
  await drag(60);
  expect(await share()).toBeCloseTo(0.5 + 60 / panes.width, 2);
  await expect(editor(page).getByLabel('Request URL')).toHaveValue(requests[0].url);
  await drag(600);
  expect(await share()).toBeCloseTo(0.6, 2);
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-split-resized.png'), animations: 'disabled' });

  await side(page).getByRole('button', { name: 'Edit Two' }).click();
  await expect(editor(page).getByLabel('Request URL')).toHaveValue(requests[1].url);
  expect(await share()).toBeCloseTo(0.6, 2);
  await drag(-900);
  expect(await share()).toBeCloseTo(0.4, 2);
  await divider.press('ArrowRight');
  expect(await share()).toBeCloseTo(0.42, 2);

  await side(page).getByRole('button', { name: 'Close split view' }).click();
  await expect(divider).toHaveCount(0);
  expect((await editor(page).boundingBox())!.width).toBeCloseTo(panes.width, 0);
});

test('follows tabs and closes', async ({ page }) => {
  await start(page, { openIds: ['one', 'two', 'three'] });
  await splitFromTab(page, 'Two');
  await page.setViewportSize({ width: 960, height: 640 });
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-split-view-narrow.png'), animations: 'disabled' });
  await page.locator('.saved-request-tab').filter({ hasText: 'Three' }).getByRole('tab').click();
  await expect(editor(page).getByLabel('Request URL')).toHaveValue(requests[2].url);
  await expect(side(page).getByLabel('Request URL')).toHaveValue(requests[1].url);
  await side(page).getByRole('button', { name: 'Close split view' }).click();
  await expect(side(page)).toHaveCount(0);
  await expect(editor(page).getByLabel('Request URL')).toHaveValue(requests[2].url);
});

test('opens from the sidebar, closes the menu, keeps preview tabs and ends when a tab closes', async ({ page }) => {
  await start(page, { preview: true, openIds: ['one'] });
  await sidebarSplit(page, 'Two');
  await expect(page.locator('.request-menu')).toHaveCount(0);
  await expect(page.locator('.saved-request-tab.preview')).toHaveCount(0);
  await page.locator('.collection-list .collection-request').filter({ hasText: 'Three' }).click();
  await expect(editor(page).getByLabel('Request URL')).toHaveValue(requests[2].url);
  await expect(side(page).getByLabel('Request URL')).toHaveValue(requests[1].url);

  await page.locator('.saved-request-tab').filter({ hasText: 'Three' }).getByRole('tab').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Close', exact: true }).click();
  await expect(side(page)).toHaveCount(0);
  await expect(editor(page).getByLabel('Request URL')).toHaveValue(requests[1].url);

  await sidebarSplit(page, 'One');
  await page.locator('.saved-request-tab').filter({ hasText: 'One' }).getByRole('tab').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Close', exact: true }).click();
  await expect(side(page)).toHaveCount(0);
  await page.locator('.collection-list .collection-request').filter({ hasText: 'One' }).click();
  await expect(editor(page).getByLabel('Request URL')).toHaveValue(requests[0].url);
  await expect(side(page)).toHaveCount(0);
});
