import { addRequestFromFolder, chooseRequestSection, chooseRequestType, collectionRow, fillCodeEditor, fillPrompt, folderRow } from './support/actions';
import { reviewShot } from './support/reviewShot';

import { installKurloBridge } from './support/bridge';

import { DOCS_VIEWPORT, docsScreenshotDir } from './support/config';

import { captureDocsScreenshot } from './support/screenshots';

import { expect, test, type Page } from '@playwright/test';

import { tmpdir } from 'node:os';

import { join } from 'node:path';

test.describe("Kurlo desktop browser E2E", () => {
  test('sets NTLM auth on an HTTP request', async ({ page }) => {
    if (docsScreenshotDir) await page.setViewportSize(DOCS_VIEWPORT);
    await installKurloBridge(page);
    await page.goto('/');
    await page.getByLabel('New collection').click();
    await fillPrompt(page, 'New collection', 'Corporate API');
    await collectionRow(page, 'Corporate API').getByLabel('Collection menu').click();
    await collectionRow(page, 'Corporate API').locator('.collection-menu').getByRole('button', { name: 'Add request' }).click();
    await chooseRequestType(page, 'HTTP Request');
    await page.getByLabel('Request URL').fill('https://api.example.test/orders');
    await chooseRequestSection(page, 'Authorization');
    await page.getByLabel('Auth Type').click();
    await page.getByRole('option', { name: 'NTLM', exact: true }).click();
    await page.getByLabel('Username').fill('EXAMPLE\\api-user');
    await page.getByLabel('Password').fill('{{ntlmPassword}}');
    await captureDocsScreenshot(page, 'auth-ntlm');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect.poll(() => page.evaluate(() => window.__kurloE2E.sentRequests.at(-1))).toMatchObject({
      auth: { type: 'ntlm', username: 'EXAMPLE\\api-user', password: '{{ntlmPassword}}' },
    });
  });

  test('keeps a long request URL on one line and scrolls it sideways', async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');
    await page.getByLabel('New collection').click();
    await fillPrompt(page, 'New collection', 'Long URLs');
    await collectionRow(page, 'Long URLs').getByLabel('Collection menu').click();
    await collectionRow(page, 'Long URLs').locator('.collection-menu').getByRole('button', { name: 'Add request' }).click();
    await chooseRequestType(page, 'HTTP Request');
    const url = page.getByLabel('Request URL');
    const bar = page.locator('.request-bar');
    const before = await bar.boundingBox();
    const longUrl = `https://api.example.test/search?${Array.from({ length: 60 }, (_, i) => `filter${i}={{value${i}}}`).join('&')}`;
    await url.fill(longUrl.slice(0, -1));
    await url.pressSequentially(longUrl.slice(-1));
    await expect(url).toHaveValue(longUrl);
    expect(await url.evaluate((el) => el.tagName)).toBe('INPUT');
    const after = await bar.boundingBox();
    expect(after!.height).toBe(before!.height);
    expect(await url.evaluate((el) => el.scrollWidth > el.clientWidth && el.scrollLeft > 0)).toBe(true);
    await url.blur();
    expect((await bar.boundingBox())!.height).toBe(before!.height);
    await expect.poll(() => url.evaluate((el) => el.scrollLeft)).toBe(0);
    const box = (await url.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(300, 0);
    await expect.poll(() => url.evaluate((el) => el.scrollLeft)).toBeGreaterThan(100);
    const afterSwipe = await url.evaluate((el) => el.scrollLeft);
    await page.mouse.wheel(0, 200);
    await expect.poll(() => url.evaluate((el) => el.scrollLeft)).toBeGreaterThan(afterSwipe + 50);
    await page.mouse.wheel(0, -100000);
    await expect.poll(() => url.evaluate((el) => el.scrollLeft)).toBe(0);
    expect((await bar.boundingBox())!.height).toBe(before!.height);
  });

  test('sends a dropped or chosen file as the body with a workspace-relative path', async ({ page }) => {
    await installKurloBridge(page, '', 'darwin/e2e');
    await page.addInitScript(() => {
      const e2e = window.__kurloE2E as unknown as Record<string, unknown>;
      window.runtime!.OnFileDrop = (callback) => { e2e.dropFiles = callback; };
    });
    await page.goto('/');
    await page.getByLabel('New collection').click();
    await fillPrompt(page, 'New collection', 'Files API');
    await collectionRow(page, 'Files API').getByLabel('Collection menu').click();
    await collectionRow(page, 'Files API').locator('.collection-menu').getByRole('button', { name: 'Add request' }).click();
    await chooseRequestType(page, 'HTTP Request');
    await page.getByLabel('Request URL').fill('https://api.example.test/avatar');
    await chooseRequestSection(page, 'Body');
    await page.locator('.body-mode-label:has(input[value="binary"])').click();

    const panel = page.getByTestId('binary-body');
    await expect(panel.getByText('Drop a file here')).toBeVisible();
    await panel.getByRole('button', { name: 'Choose file…' }).click();
    await expect(panel.getByLabel('Body file path')).toHaveValue('fixtures/avatar.png');
    await expect(panel).toContainText('avatar.png');
    await expect(panel).toContainText('24.0 KB · image/png');
    await expect(panel).toContainText('Sent as application/octet-stream');
    await captureDocsScreenshot(page, 'request-binary-body');

    await panel.getByRole('button', { name: 'Use image/png' }).click();
    await expect(panel).toContainText('Sent as image/png from the Content-Type header');
    await panel.getByRole('button', { name: 'Show in Finder' }).click();
    await expect.poll(() => page.evaluate(() => window.__kurloE2E.calls.includes('RevealRequestFile:fixtures/avatar.png'))).toBe(true);

    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect.poll(() => page.evaluate(() => {
      const sent = window.__kurloE2E.sentRequests.at(-1) as { bodyType?: string; bodyFilePath?: string; headers?: Array<{ key: string; value: string; enabled: boolean }> } | undefined;
      return sent && { bodyType: sent.bodyType, path: sent.bodyFilePath, type: sent.headers?.find(row => row.enabled && row.key === 'Content-Type')?.value };
    })).toEqual({ bodyType: 'binary', path: 'fixtures/avatar.png', type: 'image/png' });

    await panel.getByLabel('Body file path').fill('fixtures/missing.png');
    await expect(panel.getByRole('alert')).toHaveText('File not found.');

    await panel.getByRole('button', { name: 'Remove', exact: true }).click();
    await expect(panel.getByText('Drop a file here')).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    await page.evaluate(({ x, y }) => {
      const drop = (window.__kurloE2E as unknown as { dropFiles: (x: number, y: number, paths: string[]) => void }).dropFiles;
      drop(x, y, ['/workspace/fixtures/report.pdf']);
    }, { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 });
    await expect(panel.getByLabel('Body file path')).toHaveValue('fixtures/report.pdf');
  });

  test('sends request vars from the Vars tab and saves them', async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');
    await page.getByLabel('New collection').click();
    await fillPrompt(page, 'New collection', 'Vars API');
    await collectionRow(page, 'Vars API').getByLabel('Collection menu').click();
    await collectionRow(page, 'Vars API').locator('.collection-menu').getByRole('button', { name: 'Add request' }).click();
    await chooseRequestType(page, 'HTTP Request');
    await page.getByLabel('Request URL').fill('https://api.example.test/users/{{userId}}');
    await chooseRequestSection(page, 'Vars');
    const tables = page.locator('.request-vars-table');
    await tables.nth(0).getByPlaceholder('Name', { exact: true }).first().fill('userId');
    await tables.nth(0).getByPlaceholder('Value').first().fill('42');
    await tables.nth(1).getByPlaceholder('Name', { exact: true }).first().fill('token');
    await tables.nth(1).getByPlaceholder('res.body.token').first().fill('res.body.token');
    await expect(page.locator('.request-editor-tabs-shell').getByRole('tab', { name: /Vars/ })).toContainText('2');
    await captureDocsScreenshot(page, 'request-vars');

    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect.poll(() => page.evaluate(() => window.__kurloE2E.sentRequests.at(-1))).toMatchObject({
      requestVariables: { userId: '42' },
      postResponseVars: [{ key: 'token', value: 'res.body.token', enabled: true }],
    });
    const sent = await page.evaluate(() => window.__kurloE2E.sentRequests.at(-1) as { url: string; templateValues?: Record<string, string> });
    expect(sent.url === 'https://api.example.test/users/42' || sent.templateValues?.userId === '42').toBe(true);

    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => page.evaluate(() => {
      const requests = (window.__kurloE2E.savedStores.at(-1)?.requests ?? []) as Array<{ vars?: Array<{ key: string; value: string }>; postResponseVars?: Array<{ key: string; value: string }> }>;
      const saved = requests.find(request => request.vars?.length);
      return saved ? { vars: saved.vars?.map(row => [row.key, row.value]), post: saved.postResponseVars?.map(row => [row.key, row.value]) } : null;
    })).toEqual({ vars: [['userId', '42']], post: [['token', 'res.body.token']] });
  });

  test('closes a labelled dropdown after an option is picked', async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');
    await page.getByLabel('New collection').click();
    await fillPrompt(page, 'New collection', 'Billing');
    await page.getByRole('button', { name: 'Collection runner' }).click();

    const picker = page.locator('.runner-select');
    const trigger = picker.locator('.app-select-trigger');
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await picker.getByRole('option', { name: 'Billing' }).click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(picker.getByRole('option')).toHaveCount(0);
    await expect(trigger).toContainText('Billing');
  });

  test('preserves source edits when duplicating before autosave fires', async ({ page }) => {
    await installKurloBridge(page, '', 'browser/e2e', false, {
      activeId: 'duplicate-source', openIds: ['duplicate-source'],
      collections: [{ id: 'col-duplicate', workspaceId: 'workspace-e2e', name: 'Duplicate API' }],
      requests: [{ id: 'duplicate-source', collectionId: 'col-duplicate', name: 'Source request', method: 'GET', url: 'https://source.kurlo.test' }],
    });
    await page.goto('/');
    const url = page.getByLabel('Request URL');
    await expect(url).toHaveValue('https://source.kurlo.test');
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('radio', { name: 'Autosave', exact: true }).click();
    await page.getByLabel('Close settings').click();
    await page.evaluate(() => {
      const original = window.setTimeout.bind(window);
      window.setTimeout = ((handler: TimerHandler, delay?: number, ...args: unknown[]) =>
        original(handler, delay === 1200 ? 60000 : delay, ...args)) as typeof window.setTimeout;
    });
    await url.fill('https://edited.kurlo.test');
    const source = page.locator('.collection-request-wrap').filter({ hasText: 'Source request' });
    await source.getByLabel('Request menu').click();
    await source.getByRole('button', { name: 'Duplicate', exact: true }).click();
    await expect(page.getByRole('tab', { name: /Source request Copy/ })).toBeVisible();
    await page.getByRole('tab', { name: /^GET Source request(?: \(Unsaved changes\))?$/ }).click();
    await expect(url).toHaveValue('https://edited.kurlo.test');
    expect(await page.evaluate(() => {
      const requests = window.__kurloE2E.store.requests as Array<{ id: string; url: string }>;
      return requests.find(request => request.id === 'duplicate-source')?.url;
    })).toBe('https://edited.kurlo.test');
  });

  test('does not mark a request from collection settings as changed after an edit is undone', async ({ page }) => {
    await installKurloBridge(page, '', 'browser/e2e', false, {
      collections: [{ id: 'col-clean', workspaceId: 'workspace-e2e', name: 'Clean API' }],
      requests: [],
    });
    await page.goto('/');
    await collectionRow(page, 'Clean API').getByLabel('Collection menu').click();
    await collectionRow(page, 'Clean API').locator('.collection-menu').getByRole('button', { name: 'Settings' }).click();
    await page.locator('.page-header-actions').getByRole('button', { name: 'New request' }).click();
    const url = page.getByLabel('Request URL');
    await expect(url).toBeVisible();
    const tab = page.locator('.saved-request-tab.active');
    await expect(tab).toHaveClass(/\bdraft\b/);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(tab).not.toHaveClass(/\bdraft\b/);
    await expect(tab).not.toHaveClass(/\bdirty\b/);
    await url.click();
    await page.keyboard.type(' ');
    await expect(tab).toHaveClass(/\bdirty\b/);
    await page.keyboard.press('Backspace');
    await expect(tab).not.toHaveClass(/\bdirty\b/);
  });

  test('sends the request when Enter is pressed in the URL field', async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');

    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'HTTP Request');
    const url = page.getByLabel('Request URL');
    await url.fill('https://api.kurlo.test/orders/8123');
    await url.press('Enter');

    await expect(page.getByText('200 OK')).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.__kurloE2E.sentRequests.length)).toBe(1);
    await expect(url).toHaveValue('https://api.kurlo.test/orders/8123');

    await url.press('Shift+Enter');
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.__kurloE2E.sentRequests.length)).toBe(1);
  });

  test('keeps a renamed request in the editor until it is saved', async ({ page }, testInfo) => {
    await installKurloBridge(page, '', 'browser/e2e', false, {
      collections: [{ id: 'col-names', workspaceId: 'workspace-e2e', name: 'Names' }],
      requests: [{ id: 'req-name', collectionId: 'col-names', name: 'Saved name', requestType: 'http', method: 'GET', url: 'https://example.test', auth: { type: 'none' } }],
      activeId: 'req-name', openIds: ['req-name'],
    });
    await page.goto('/');
    const row = page.locator('.collection-request .collection-title');
    const name = page.getByRole('textbox', { name: 'Request name', exact: true });
    await name.fill('Unsaved name');
    await name.press('Enter');
    await expect(row).toHaveText('Saved name');
    await expect(page.getByRole('tab', { name: /Unsaved name/ })).toBeVisible();
    await page.getByRole('button', { name: 'Revert unsaved changes', exact: true }).click();
    await expect(name).toHaveValue('Saved name');
    await name.fill('Renamed request');
    await name.press('Enter');
    await expect(row).toHaveText('Saved name');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(row).toHaveText('Renamed request');
    await expect.poll(() => page.evaluate(() => (window.__kurloE2E.store.requests as Array<{ name: string }>)[0].name)).toBe('Renamed request');
    await reviewShot(page, { path: join(tmpdir(), `kurlo-manual-name-${testInfo.project.name}.png`), animations: 'disabled' });
  });

  test('applies the headers and auth a folder sets to the requests inside it', async ({ page }) => {
    if (docsScreenshotDir) await page.setViewportSize(DOCS_VIEWPORT);
    await installKurloBridge(page);
    await page.goto('/');

    await page.getByLabel('New collection').click();
    await fillPrompt(page, 'New collection', 'Shop API');
    await collectionRow(page, 'Shop API').getByLabel('Collection menu').click();
    await collectionRow(page, 'Shop API').locator('.collection-menu').getByRole('button', { name: 'Add folder' }).click();
    await fillPrompt(page, 'New folder', 'Orders');

    await folderRow(page, 'Orders').getByLabel('Folder menu').click();
    await folderRow(page, 'Orders').locator('.folder-menu').getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByRole('heading', { name: 'Orders' })).toBeVisible();
    await expect(page.getByText('Folder in Shop API', { exact: false })).toBeVisible();
    const tabs = page.locator('.collection-tabs').getByRole('tab');
    await expect(tabs).toHaveText(['Headers', 'Auth', 'Script', 'Tests']);
    await expect(page.locator('.saved-request-tab.runner-tab .tab-title').last()).toHaveText('Orders');

    const content = page.locator('.collection-settings-content');
    await content.getByPlaceholder('Key', { exact: true }).first().fill('X-Scope');
    await content.getByPlaceholder('Value').first().fill('orders');
    await tabs.filter({ hasText: 'Auth' }).click();
    await expect(page.getByRole('button', { name: 'Auth type' })).toHaveText('Inherit from parent');
    await expect(page.getByText('take it from the collection, which sets no auth')).toBeVisible();
    await page.getByRole('button', { name: 'Auth type' }).click();
    await page.getByRole('option', { name: 'Bearer token' }).click();
    await page.locator('#collection-bearer-token').fill('folder-token');
    const save = page.getByRole('button', { name: 'Save', exact: true });
    if (await save.isVisible()) await save.click();
    await expect.poll(async () => {
      const store = await page.evaluate(() => window.__kurloE2E.store as { collections?: Array<{ name: string; folderDefaults?: Array<{ path: string[]; auth: { type: string }; headers: Array<{ key: string; value: string }> }> }> });
      const folder = store.collections?.find(item => item.name === 'Shop API')?.folderDefaults?.[0];
      return folder ? { path: folder.path, auth: folder.auth.type, headers: folder.headers.map(row => `${row.key}=${row.value}`) } : null;
    }).toEqual({ path: ['Orders'], auth: 'bearer', headers: ['X-Scope=orders'] });
    await captureDocsScreenshot(page, 'folder-settings');

    await addRequestFromFolder(page, 'Orders', 'HTTP Request');
    const url = page.getByLabel('Request URL');
    await url.fill('https://api.kurlo.test/orders');
    await url.press('Enter');
    await expect.poll(() => page.evaluate(() => {
      const sent = window.__kurloE2E.sentRequests.at(-1) as { headers?: Array<{ key: string; value: string }>; auth?: { type?: string; token?: string } } | undefined;
      return sent ? { headers: (sent.headers ?? []).filter(row => row.key === 'X-Scope').map(row => row.value), auth: sent.auth?.type, token: sent.auth?.token } : null;
    })).toEqual({ headers: ['orders'], auth: 'bearer', token: 'folder-token' });

    await page.getByRole('button', { name: 'Collections' }).click();
    await folderRow(page, 'Orders').getByLabel('Folder menu').click();
    await folderRow(page, 'Orders').locator('.folder-menu').getByRole('button', { name: 'Rename' }).click();
    await fillPrompt(page, 'Rename folder', 'Sales');
    await expect.poll(async () => {
      const store = await page.evaluate(() => window.__kurloE2E.store as { collections?: Array<{ name: string; folderDefaults?: Array<{ path: string[] }> }> });
      return store.collections?.find(item => item.name === 'Shop API')?.folderDefaults?.map(item => item.path.join('/'));
    }).toEqual(['Sales']);
  });

  test('duplicates a folder and a collection from the sidebar', async ({ page }, testInfo) => {
    await installKurloBridge(page);
    await page.goto('/');

    await page.getByLabel('New collection').click();
    await fillPrompt(page, 'New collection', 'Shop API');
    await collectionRow(page, 'Shop API').getByLabel('Collection menu').click();
    await collectionRow(page, 'Shop API').locator('.collection-menu').getByRole('button', { name: 'Add folder' }).click();
    await fillPrompt(page, 'New folder', 'Orders');
    await addRequestFromFolder(page, 'Orders', 'HTTP Request');
    await page.getByLabel('Request URL').fill('https://api.kurlo.test/orders');
    const saveButton = page.locator('.save-btn:not(.revert-btn)');
    await saveButton.click();
    await expect(saveButton).toBeDisabled();

    await folderRow(page, 'Orders').getByLabel('Folder menu').click();
    const duplicate = folderRow(page, 'Orders').locator('.folder-menu').getByRole('button', { name: 'Duplicate' });
    await expect(duplicate).toBeVisible();
    await reviewShot(page, { path: join(tmpdir(), `kurlo-duplicate-folder-menu-${testInfo.project.name}.png`), animations: 'disabled' });
    await duplicate.click();
    const folderName = page.getByRole('textbox', { name: 'Folder name' });
    await expect(folderName).toBeFocused();
    await expect(folderName).toHaveValue('Orders Copy');
    expect(await folderName.evaluate(input => [(input as HTMLInputElement).selectionStart, (input as HTMLInputElement).selectionEnd])).toEqual([0, 'Orders Copy'.length]);
    await reviewShot(page, { path: join(tmpdir(), `kurlo-duplicate-folder-rename-${testInfo.project.name}.png`), animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(folderRow(page, 'Orders Copy')).toBeVisible();
    await expect.poll(async () => {
      const store = await page.evaluate(() => window.__kurloE2E.store as { requests?: Array<{ url: string; folderPath?: string[] }> });
      return (store.requests ?? []).map(item => [item.folderPath?.join('/'), item.url]).sort();
    }).toEqual([['Orders Copy', 'https://api.kurlo.test/orders'], ['Orders', 'https://api.kurlo.test/orders']]);

    await collectionRow(page, 'Shop API').getByLabel('Collection menu').click();
    await collectionRow(page, 'Shop API').locator('.collection-menu').getByRole('button', { name: 'Duplicate' }).click();
    const collectionName = page.getByRole('textbox', { name: 'Collection name' });
    await expect(collectionName).toBeFocused();
    await expect(collectionName).toHaveValue('Shop API Copy');
    await page.keyboard.type('Shop API v2');
    await page.keyboard.press('Enter');
    await expect(collectionRow(page, 'Shop API v2')).toBeVisible();
    await reviewShot(page, { path: join(tmpdir(), `kurlo-duplicate-collection-${testInfo.project.name}.png`), animations: 'disabled' });
    await expect.poll(async () => {
      const store = await page.evaluate(() => window.__kurloE2E.store as { collections?: Array<{ name: string }>; requests?: unknown[] });
      return [store.collections?.map(item => item.name), store.requests?.length];
    }).toEqual([['Requests', 'Shop API', 'Shop API v2'], 4]);
  });

  test('sending a saved request leaves it saved', async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');

    await page.getByLabel('New collection').click();
    await fillPrompt(page, 'New collection', 'Orders API');
    await collectionRow(page, 'Orders API').getByLabel('Collection menu').click();
    await collectionRow(page, 'Orders API').locator('.collection-menu').getByRole('button', { name: 'Add request' }).click();
    await chooseRequestType(page, 'HTTP Request');
    await page.getByLabel('Request name').fill('Get order');
    await page.getByLabel('Request name').press('Enter');
    await page.getByLabel('Request URL').fill('https://api.kurlo.test/orders/8123');

    const saveButton = page.locator('.save-btn:not(.revert-btn)');
    await expect(saveButton).toBeEnabled();
    await saveButton.click();
    await expect(saveButton).toBeDisabled();

    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('200 OK')).toBeVisible();
    await expect(saveButton).toBeDisabled();
    await expect(saveButton).toHaveText('Saved');
    await expect(page.locator('.saved-request-tab.dirty')).toHaveCount(0);
  });

  test('suggests the rest of a URL and the next JSON key as ghost text', async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');

    await page.getByLabel('New collection').click();
    await fillPrompt(page, 'New collection', 'Orders API');
    await collectionRow(page, 'Orders API').getByLabel('Collection menu').click();
    await collectionRow(page, 'Orders API').locator('.collection-menu').getByRole('button', { name: 'Add request' }).click();
    await chooseRequestType(page, 'HTTP Request');
    await page.getByLabel('Request name').fill('Create order');
    await page.getByLabel('Request name').press('Enter');
    await page.getByLabel('Method and protocol').click();
    await page.getByRole('option', { name: 'POST' }).click();
    await page.getByLabel('Request URL').fill('https://api.kurlo.test/orders');
    await chooseRequestSection(page, 'Body');
    await page.locator('label.body-mode-label').filter({ hasText: 'raw' }).click();
    await fillCodeEditor(page, 'request-body-editor', '{\n  "customerId": "cus_1",\n  "currency": "EUR"\n}');
    await page.getByRole('button', { name: /^Send( |$)/ }).first().click();
    await expect(page.locator('.response-status-bar')).toContainText(/\d{3}/);
    await page.getByRole('button', { name: 'Save as example', exact: true }).click();
    await expect(page.locator('.examples-row')).toHaveCount(1);

    await chooseRequestSection(page, 'Body');
    await fillCodeEditor(page, 'request-body-editor', '{\n  "customerId": "cus_2",\n  ');
    const editorGhost = page.getByTestId('editor-ghost-text');
    await expect(editorGhost).toHaveText('"currency": ');
    await page.keyboard.press('Tab');
    await expect(editorGhost).toHaveCount(0);
    await expect(page.getByTestId('request-body-editor').locator('.cm-content')).toContainText('"currency":');

    await collectionRow(page, 'Orders API').getByLabel('Collection menu').click();
    await collectionRow(page, 'Orders API').locator('.collection-menu').getByRole('button', { name: 'Add request' }).click();
    await chooseRequestType(page, 'HTTP Request');
    await page.getByLabel('Request name').fill('Another');
    await page.getByLabel('Request name').press('Enter');
    const url = page.getByLabel('Request URL');
    await url.click();
    await url.pressSequentially('https://api.k');
    const urlGhost = page.getByTestId('ghost-text');
    await expect(urlGhost).toHaveText('urlo.test/orders');
    await url.press('Escape');
    await expect(urlGhost).toHaveCount(0);
    await url.pressSequentially('u');
    await expect(urlGhost).toHaveText('rlo.test/orders');
    await url.press('Tab');
    await expect(url).toHaveValue('https://api.kurlo.test/orders');
    await expect(urlGhost).toHaveCount(0);

    await url.fill('');
    await url.pressSequentially('crea');
    await expect(urlGhost).toHaveText('te order → https://api.kurlo.test/orders');
    await url.press('Tab');
    await expect(url).toHaveValue('https://api.kurlo.test/orders');
  });

  test('writes request docs in Markdown with a live preview and an automatic reference', async ({ page }) => {
    if (docsScreenshotDir) await page.setViewportSize(DOCS_VIEWPORT);
    await installKurloBridge(page);
    await page.goto('/');
    await page.getByLabel('New unsaved request').click();
    await page.getByLabel('Request URL').fill('https://api.kurlo.test/users?page=2');
    await page.getByRole('tab', { name: 'Docs' }).click();
    const docs = page.locator('.docs-tab');
    await expect(docs.getByRole('radio', { name: 'Edit' })).toHaveAttribute('aria-checked', 'true');
    await docs.getByLabel('Docs', { exact: true }).fill('# List users\n\nReturns **active** users.\n\n| Field | Type |\n|---|---|\n| id | `string` |\n\n[API guide](https://kurlo.dev/docs)');
    await expect(docs.locator('.docs-preview h2')).toHaveText('List users');
    await expect(docs.locator('.docs-preview strong')).toHaveText('active');
    await expect(docs.locator('.docs-preview table td').first()).toHaveText('id');
    await docs.getByRole('radio', { name: 'Preview' }).click();
    await expect(docs.locator('textarea')).toHaveCount(0);
    await expect(docs.locator('.docs-ref-url')).toHaveText('https://api.kurlo.test/users?page=2');
    await expect(docs.locator('.docs-ref-row').first()).toContainText('page');
    await expect(docs.locator('.md-link')).toHaveAttribute('href', 'https://kurlo.dev/docs');
    await captureDocsScreenshot(page, 'request-docs');
  });
});

test.describe('Key-value tables', () => {
  test('centres the row checkbox in its column', async ({ page }) => {
    await installKurloBridge(page);
    await page.addInitScript(() => localStorage.setItem('kurlo.responseLayout.v1', 'below'));
    await page.goto('/');
    await expect(page.getByPlaceholder('Enter request URL or paste cURL…')).toBeVisible();
    await page.getByRole('tab', { name: /^Headers/ }).click();
    const row = page.getByTestId('request-header-row').first();
    await row.getByPlaceholder('Key').fill('Accept');
    const offsets = await row.evaluate(rowEl => {
      const check = rowEl.querySelector('.check')!.getBoundingClientRect();
      const rowBox = rowEl.getBoundingClientRect();
      const column = parseFloat(getComputedStyle(rowEl).gridTemplateColumns.split(' ')[0]);
      return { left: check.left - rowBox.left, centre: check.left + check.width / 2 - rowBox.left, column };
    });
    expect(offsets.left).toBeGreaterThan(0);
    expect(Math.abs(offsets.centre - offsets.column / 2)).toBeLessThan(1);
  });
});

test.describe('Send races', () => {
  async function openRequest(page: Page, url: string) {
    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'HTTP Request');
    await page.getByLabel('Request URL').fill(url);
  }

  test('twenty rapid Send clicks settle on the last send', async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');
    await openRequest(page, 'https://api.kurlo.test/slow?ms=600&cancelLag=200');

    const send = page.locator('.send-split .btn-send');
    for (let click = 0; click < 21; click += 1) await send.click({ delay: 0 });

    await expect(send).toHaveText(/^Send/, { timeout: 10_000 });
    const sent = await page.evaluate(() => (window.__kurloE2E.sentRequests as unknown[]).length);
    expect(sent).toBe(11);
    const viewer = page.getByRole('textbox', { name: 'Response body', exact: true });
    await expect(viewer).toContainText(`"sequence": ${sent}`);
    await page.waitForTimeout(600);
    await expect(viewer).toContainText(`"sequence": ${sent}`);
    await expect(page.getByText('Request canceled')).toHaveCount(0);
    await expect(send).toHaveText(/^Send/);
  });

  test('the bird waits in an empty response and while a request is out, and the status lands', async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');
    await openRequest(page, 'https://api.kurlo.test/slow?ms=1600');

    await expect(page.locator('.response-empty-state .kurlo-bird-perched')).toBeVisible();

    await page.locator('.send-split .btn-send').click();
    await expect(page.locator('.response-loading-state .kurlo-bird-flying')).toBeVisible();
    await expect(page.locator('.response-waiting-time')).toHaveText(/^1\.\d s$/);

    const badge = page.locator('.response-status-bar .status-badge');
    await expect(badge).toHaveText(/200 OK/);
    await expect(badge).toHaveClass(/status-arrived/);
    await expect(badge).not.toHaveClass(/status-arrived/);
    await expect(page.locator('.response-loading-state')).toHaveCount(0);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByLabel('Request URL').fill('https://api.kurlo.test/slow?ms=400');
    await page.locator('.send-split .btn-send').click();
    await expect(page.locator('.send-split .btn-send')).toHaveText(/^Send/);
    await expect(badge).not.toHaveClass(/status-arrived/);
  });

  test('a narrow response pane shrinks the status to its code and then to the dot instead of cutting it', async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 800 });
    await installKurloBridge(page);
    await page.addInitScript(() => localStorage.setItem('kurlo.responseLayout.v1', 'right'));
    await page.goto('/');
    await openRequest(page, 'https://api.kurlo.test/orders/8123');
    await page.locator('.send-split .btn-send').click();

    const badge = page.locator('.response-status-bar .status-badge');
    await expect(badge).toHaveText(/200 OK/);
    await expect(badge).not.toHaveClass(/status-arrived/);
    const state = () => badge.evaluate(el => {
      const visible = (selector: string) => el.querySelector(selector)!.getBoundingClientRect().width > 0;
      const left = el.closest('.status-left')!.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      const dot = getComputedStyle(el, '::before');
      const dotTop = box.top + (box.height - parseFloat(dot.height)) / 2;
      const toolbar = el.closest('.response-status-bar')!.querySelector('.status-right')!.getBoundingClientRect();
      const centred = Math.abs(dotTop + parseFloat(dot.height) / 2 - (toolbar.top + toolbar.height / 2)) <= 2;
      return { code: visible('.status-code'), text: visible('.status-text'), fits: box.right <= left.right + 0.5 && el.scrollWidth <= el.clientWidth + 0.5, centred };
    });

    await page.locator('.response-mini-tabs').getByRole('tab', { name: /^Body/ }).click();
    const divider = page.getByRole('button', { name: 'Resize panels' });
    await divider.focus();
    for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowRight');
    const narrow = await state();
    expect(narrow).toEqual({ code: false, text: false, fits: true, centred: true });
    const format = page.locator('.response-status-bar .response-format-select');
    const [select, toolbar] = await Promise.all([format, page.locator('.response-status-bar .status-right')].map(target => target.evaluate(node => node.getBoundingClientRect().toJSON())));
    expect(select.left).toBeGreaterThanOrEqual(toolbar.left - 0.5);
    await expect(format.locator('.app-select-chevron')).toBeInViewport({ ratio: 0.99 });
    await expect(page.locator('.response-status-bar').getByRole('button', { name: 'Save to file' })).toBeInViewport({ ratio: 0.99 });
    await page.locator('.response-status-bar').screenshot({ path: test.info().outputPath('narrow-status.png') });

    await page.setViewportSize({ width: 1800, height: 800 });
    await expect.poll(state).toEqual({ code: true, text: true, fits: true, centred: true });
  });

  test('Send, Cancel, Send keeps the spinner until the second answer', async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');
    await openRequest(page, 'https://api.kurlo.test/slow?ms=1500&cancelLag=500');

    const send = page.locator('.send-split .btn-send');
    await send.click();
    await expect(send).toHaveText(/Cancel/);
    await send.click();
    await expect(send).toHaveText(/^Send/);
    await send.click();
    await expect(send).toHaveText(/Cancel/);
    await page.waitForTimeout(300);
    await expect(send).toHaveText(/Cancel/);
    await expect(page.getByText('Request canceled')).toHaveCount(0);
    const viewer = page.getByRole('textbox', { name: 'Response body', exact: true });
    await expect(viewer).toContainText('"sequence": 2', { timeout: 5_000 });
    await expect(send).toHaveText(/^Send/);
  });

  test('switching environment mid-request keeps script changes in the environment the request used', async ({ page }) => {
    await installKurloBridge(page);
    await page.addInitScript(() => {
      const row = (key: string, value: string) => ({ id: `${key}-${value}`, key, value, enabled: true, description: '' });
      const store = window.__kurloE2E.store as Record<string, unknown>;
      store.environments = [
        { id: 'env-a', workspaceId: 'workspace-e2e', name: 'Alpha', values: [row('host', 'a.kurlo.test')] },
        { id: 'env-b', workspaceId: 'workspace-e2e', name: 'Beta', values: [row('host', 'b.kurlo.test'), row('only-b', 'yes')] },
      ];
      store.activeEnvironmentId = 'env-a';
    });
    await page.goto('/');
    await openRequest(page, 'https://{{host}}/slow?ms=800&setenv=token:from-alpha');

    await page.locator('.send-split .btn-send').click();
    await page.locator('.environment-select').click();
    await page.getByRole('button', { name: 'Beta' }).click();
    await expect(page.locator('.environment-select')).toContainText('Beta');

    await expect(page.getByRole('textbox', { name: 'Response body', exact: true })).toContainText('a.kurlo.test', { timeout: 5_000 });
    await expect.poll(async () => page.evaluate(() => {
      const stores = window.__kurloE2E.savedStores as Array<{ environments?: Array<{ id: string; values: Array<{ key: string; value: string }> }> }>;
      const last = stores[stores.length - 1];
      const values = (id: string) => Object.fromEntries((last?.environments?.find(env => env.id === id)?.values ?? []).filter(row => row.key).map(row => [row.key, row.value]));
      return { alpha: values('env-a'), beta: values('env-b') };
    })).toEqual({
      alpha: { host: 'a.kurlo.test', token: 'from-alpha' },
      beta: { host: 'b.kurlo.test', 'only-b': 'yes' },
    });
    expect(await page.evaluate(() => window.__kurloE2E.environment)).toEqual({ host: 'b.kurlo.test', 'only-b': 'yes' });
  });

  test('deleting a request while it is in flight does not bring it back', async ({ page }) => {
    await installKurloBridge(page);
    await page.addInitScript(() => {
      const store = window.__kurloE2E.store as Record<string, unknown>;
      store.collections = [{ id: 'collection-race', workspaceId: 'workspace-e2e', name: 'Race', filesystemName: 'Race' }];
      store.requests = [{ id: 'req-doomed', name: 'Doomed', collectionId: 'collection-race', collection: 'Race', folderPath: [], method: 'GET', url: 'https://api.kurlo.test/slow?ms=800' }];
      store.activeId = 'req-doomed';
      store.openIds = ['req-doomed'];
    });
    const pageErrors: string[] = [];
    page.on('pageerror', error => pageErrors.push(String(error)));
    await page.goto('/');
    await expect(page.getByLabel('Request URL')).toHaveValue('https://api.kurlo.test/slow?ms=800');

    await page.locator('.send-split .btn-send').click();
    const row = page.locator('.sidebar').getByText('Doomed', { exact: true }).first();
    await row.hover();
    await page.getByLabel('Request menu').first().click();
    await page.locator('.request-menu').getByRole('button', { name: 'Delete' }).click();
    const confirm = page.getByRole('dialog').getByRole('button', { name: /Delete/ });
    if (await confirm.count()) await confirm.click();

    await page.waitForTimeout(1_200);
    const stored = await page.evaluate(() => {
      const stores = window.__kurloE2E.savedStores as Array<{ requests: Array<{ id: string }> }>;
      return stores[stores.length - 1]?.requests.map(request => request.id) ?? [];
    });
    expect(stored).not.toContain('req-doomed');
    await expect(page.getByText('Doomed', { exact: true })).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  });
});

test.describe('Starred requests', () => {
  const collections = [{ id: 'col-api', workspaceId: 'workspace-e2e', name: 'API' }];
  const requestsFor = (count: number) => Array.from({ length: count }, (_, index) => ({
    id: `req-${index + 1}`, collectionId: 'col-api', collection: 'API', name: `Order ${index + 1}`, method: 'GET', url: `https://example.test/orders/${index + 1}`, auth: { type: 'none' },
  }));

  for (const scale of [1, 1.5]) {
    test(`keeps 40 starred requests in a ten-row list above the collections at ${scale}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width: 1100, height: 900 });
      const requests = requestsFor(40);
      await installKurloBridge(page, '', 'browser/e2e', false, {
        collections,
        requests,
        starredRequestIds: requests.map(request => request.id),
        activeId: 'req-1',
        openIds: ['req-1'],
      });
      await page.addInitScript(value => localStorage.setItem('kurlo.uiScale.v1', String(value)), scale);
      await page.goto('/');
      const head = page.getByRole('button', { name: 'Starred 40' });
      await expect(head).toHaveAttribute('aria-expanded', 'true');
      const list = page.locator('.starred-list');
      const collectionsHead = page.locator('.collections-head').filter({ hasText: 'Collections' });

      const geometry = await list.evaluate(node => {
        const row = node.querySelector('.collection-request-wrap')!.getBoundingClientRect().height;
        return { rows: Math.round(node.clientHeight / row), scrolls: node.scrollHeight > node.clientHeight };
      });
      expect(geometry.rows).toBe(10);
      expect(geometry.scrolls).toBe(true);
      await expect.poll(() => list.locator('.collection-request-wrap').count()).toBe(40);
      const listBottom = await list.evaluate(node => node.getBoundingClientRect().bottom);
      const headTop = await collectionsHead.evaluate(node => node.getBoundingClientRect().top);
      expect(headTop).toBeGreaterThanOrEqual(listBottom - 1);

      await list.hover();
      for (let step = 0; step < 4; step += 1) await page.mouse.wheel(0, 3000);
      await expect.poll(() => list.evaluate(node => Math.ceil(node.scrollTop + node.clientHeight) >= node.scrollHeight)).toBe(true);
      const last = list.locator('.collection-request-wrap').filter({ hasText: 'Order 40' });
      await expect(last).toBeVisible();
      expect(await collectionsHead.evaluate(node => node.getBoundingClientRect().top)).toBe(headTop);

      await last.hover();
      await last.getByRole('button', { name: 'Request menu' }).click();
      const menu = last.locator('.request-menu');
      await expect(menu.getByRole('button', { name: 'Unstar' })).toBeVisible();
      const menuShown = await menu.evaluate(node => {
        const box = node.getBoundingClientRect();
        const corners = [[box.left + 4, box.top + 4], [box.right - 4, box.bottom - 4]];
        return corners.every(([x, y]) => node.contains(document.elementFromPoint(x, y)));
      });
      expect(menuShown).toBe(true);
      await reviewShot(page, { path: join(tmpdir(), `kurlo-starred-40-${scale}-${testInfo.project.name}.png`), animations: 'disabled' });

      await menu.getByRole('button', { name: 'Unstar' }).click();
      await expect(page.getByRole('button', { name: 'Starred 39' })).toBeVisible();
      await expect.poll(() => page.evaluate(() => (window.__kurloE2E.store as { starredRequestIds?: string[] }).starredRequestIds?.length)).toBe(39);

      await page.getByRole('button', { name: 'Starred 39' }).click();
      await expect(list).toHaveCount(0);
      expect(await page.evaluate(() => localStorage.getItem('kurlo.sidebar.starredCollapsed.v1'))).toBe('1');
    });
  }

  test('moves stars from request files into the local store', async ({ page }) => {
    await installKurloBridge(page, '', 'browser/e2e', false, {
      collections,
      requests: requestsFor(3).map((request, index) => ({ ...request, isPinned: index === 1 })),
      activeId: 'req-1',
      openIds: ['req-1'],
    });
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Starred 1' })).toBeVisible();
    await expect(page.locator('.starred-list')).toContainText('Order 2');

    await page.locator('.collection-list .collection-request-wrap').filter({ hasText: 'Order 3' }).getByRole('button', { name: 'Star request' }).click();
    await expect(page.getByRole('button', { name: 'Starred 2' })).toBeVisible();
    const saved = await page.evaluate(() => window.__kurloE2E.store as { starredRequestIds?: string[]; requests: Array<Record<string, unknown>> });
    expect(saved.starredRequestIds).toEqual(['req-2', 'req-3']);
    expect(saved.requests.some(request => 'isPinned' in request)).toBe(false);
  });
});

test('replaces an unavailable JWT private key in its multiline field', async ({ page }) => {
  await installKurloBridge(page, '', 'darwin/e2e', false, {
    activeId: 'signing', openIds: ['signing'],
    collections: [{ id: 'api', workspaceId: 'workspace-e2e', name: 'API' }],
    requests: [{
      id: 'signing', name: 'Signed request', collectionId: 'api', requestTab: 'auth', method: 'GET',
      auth: { type: 'jwt', jwtAlgorithm: 'RS256', jwtPrivateKey: '{{kurloSecret:request.signing.auth.jwtPrivateKey}}' },
    }],
  });
  await page.goto('/');
  const key = page.getByLabel('Private key (PEM)', { exact: false });
  await expect(key).toHaveAttribute('placeholder', 'Secret unavailable on this device');
  await expect(key).toHaveValue('');
  const replacement = 'first line\nsecond line';
  await key.fill(replacement);
  await page.keyboard.press('Meta+s');
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.store.requests[0].auth.jwtPrivateKey)).toBe(replacement);
});

test('signs a request with JWT Bearer auth and previews the token', async ({ page }, testInfo) => {
  if (docsScreenshotDir) await page.setViewportSize(DOCS_VIEWPORT);
  await installKurloBridge(page);
  await page.goto('/');
  await page.getByLabel('New collection').click();
  await fillPrompt(page, 'New collection', 'Partner API');
  await collectionRow(page, 'Partner API').getByLabel('Collection menu').click();
  await collectionRow(page, 'Partner API').locator('.collection-menu').getByRole('button', { name: 'Add request' }).click();
  await chooseRequestType(page, 'HTTP Request');
  await page.getByLabel('Request URL').fill('https://api.example.test/me');
  await chooseRequestSection(page, 'Authorization');
  await page.getByLabel('Auth Type').click();
  await page.getByRole('option', { name: 'JWT Bearer', exact: true }).click();
  await page.getByLabel('Secret', { exact: true }).fill('{{jwtSigningKey}}');
  const payload = page.getByLabel('JWT payload');
  await page.getByRole('button', { name: 'Preview token', exact: true }).click();
  const inspector = page.locator('.jwt-inspector');
  await expect(inspector.getByText('No claims')).toBeVisible();
  await expect(inspector.locator('.jwt-state')).toHaveText('No expiry');
  await expect(page.getByTestId('jwt-preview-token')).toHaveText(/^eyJ[\w-]+\.e30\.[\w-]+$/);
  await page.getByLabel('Expires in, seconds (adds iat and exp)').fill('300');
  await payload.click();
  await page.keyboard.insertText('{ "sub": "user-42", "role": "admin" }');
  await expect(inspector).toHaveCount(0);
  await page.getByRole('button', { name: 'Preview token', exact: true }).click();
  await expect(inspector).toContainText('With the active environment');
  await expect(inspector).toContainText('user-42');
  await expect(inspector).toContainText('exp');
  await expect(inspector.locator('.jwt-state')).toHaveText('Valid time window');
  const token = page.getByTestId('jwt-preview-token');
  await expect(token).toHaveText(/^eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+$/);
  await inspector.getByRole('button', { name: 'Copy token' }).click();
  await expect(inspector.getByRole('button', { name: 'Copied' })).toBeVisible();
  await page.getByLabel('Auth Type').scrollIntoViewIfNeeded();
  await captureDocsScreenshot(page, 'auth-jwt');
  if (!docsScreenshotDir) {
    await page.getByLabel('Auth Type').scrollIntoViewIfNeeded();
    await reviewShot(page, { path: join(tmpdir(), `kurlo-auth-jwt-top-${testInfo.project.name}.png`), animations: 'disabled' });
    await inspector.scrollIntoViewIfNeeded();
    await reviewShot(page, { path: join(tmpdir(), `kurlo-auth-jwt-${testInfo.project.name}.png`), animations: 'disabled' });
  }

  await page.getByRole('radio', { name: 'Query string' }).check();
  await expect(page.getByLabel('Query parameter', { exact: true })).toHaveValue('token');
  await page.getByRole('radio', { name: 'Header' }).check();
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.sentRequests.at(-1))).toMatchObject({
    auth: { type: 'jwt', token: '', jwtAlgorithm: 'HS256', jwtSecret: '{{jwtSigningKey}}', jwtExpiresIn: '300', jwtAddTo: 'header', jwtHeaderPrefix: 'Bearer', jwtPayload: '{ "sub": "user-42", "role": "admin" }' },
  });

  await page.getByLabel('JWT algorithm').click();
  await page.getByRole('option', { name: 'ES256', exact: true }).click();
  await expect(page.getByLabel('Secret', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel(/Private key \(PEM\)/)).toBeVisible();
});

test('checks a response with assertions and sends them with the request', async ({ page }, testInfo) => {
  if (docsScreenshotDir) await page.setViewportSize(DOCS_VIEWPORT);
  await installKurloBridge(page);
  await page.goto('/');
  await page.getByLabel('New collection').click();
  await fillPrompt(page, 'New collection', 'Orders API');
  await collectionRow(page, 'Orders API').getByLabel('Collection menu').click();
  await collectionRow(page, 'Orders API').locator('.collection-menu').getByRole('button', { name: 'Add request' }).click();
  await chooseRequestType(page, 'HTTP Request');
  await page.getByLabel('Request URL').fill('https://api.example.test/orders');
  await chooseRequestSection(page, 'Scripts');
  await page.getByRole('tab', { name: 'Assertions' }).click();
  await expect(page.locator('.assertions-empty')).toContainText('Check the response without code');
  await reviewShot(page, { path: join(tmpdir(), `kurlo-assertions-empty-${testInfo.project.name}.png`), animations: 'disabled' });
  await page.getByRole('button', { name: 'Status is 200', exact: true }).click();
  await page.getByRole('button', { name: 'JSON response', exact: true }).click();
  await page.getByRole('button', { name: 'Assertion', exact: true }).click();
  const rows = page.getByTestId('assertion-row');
  await expect(rows).toHaveCount(3);
  await rows.nth(2).getByLabel('Assertion target').fill('body.items');
  await rows.nth(2).getByLabel('Assertion check').click();
  await page.getByRole('option', { name: 'has length', exact: true }).click();
  await rows.nth(2).getByLabel('Expected value').fill('{{expectedCount}}');
  await rows.nth(1).getByLabel('Enable assertion').uncheck();
  await expect(page.getByRole('tab', { name: /Assertions\s*3/ })).toBeVisible();
  await captureDocsScreenshot(page, 'request-assertions');
  await reviewShot(page, { path: join(tmpdir(), `kurlo-assertions-${testInfo.project.name}.png`), animations: 'disabled' });

  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.sentRequests.at(-1)?.assertions)).toEqual([
    { enabled: true, target: 'status', operator: 'eq', value: '200' },
    { enabled: true, target: 'body.items', operator: 'length', value: '{{expectedCount}}' },
  ]);

  await rows.nth(0).getByLabel('Assertion check').click();
  await page.getByRole('option', { name: 'exists', exact: true }).click();
  await expect(rows.nth(0).getByLabel('Expected value')).toHaveCount(0);
  await page.mouse.move(0, 0);
  await expect(rows.nth(0).getByLabel('Remove assertion')).toHaveCSS('opacity', '0');
  await rows.nth(0).hover();
  await expect(rows.nth(0).getByLabel('Remove assertion')).toHaveCSS('opacity', '1');
  await reviewShot(page, { path: join(tmpdir(), `kurlo-assertions-remove-${testInfo.project.name}.png`), animations: 'disabled' });
  await rows.nth(0).getByLabel('Remove assertion').click();
  await expect(rows).toHaveCount(2);
});

for (const count of [200, 250]) {
  test(`edits a request with ${count} assertions without losing any`, async ({ page }, testInfo) => {
    const assertions = Array.from({ length: count }, (_, index) => ({ enabled: true, target: `body.items[${index}].id`, operator: 'exists', value: '' }));
    await installKurloBridge(page, '', 'browser/e2e', false, {
      collections: [{ id: 'col-checks', workspaceId: 'workspace-e2e', name: 'Checks' }],
      requests: [{ id: 'checked', collectionId: 'col-checks', collection: 'Checks', name: 'Checked', requestType: 'http', method: 'GET', url: 'https://api.example.test/items', auth: { type: 'none' }, assertions }],
      activeId: 'checked',
      openIds: ['checked'],
    });
    await page.goto('/');
    await chooseRequestSection(page, 'Scripts');
    await page.getByRole('tab', { name: /Assertions/ }).click();
    const rows = page.getByTestId('assertion-row');
    await expect(rows).toHaveCount(count);
    await expect(page.getByRole('tab', { name: new RegExp(`Assertions\\s*${count}`) })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Assertion', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Status is 200', exact: true })).toBeDisabled();
    await expect(page.locator('.assertions-limit')).toContainText('Up to 200 assertions');

    const last = rows.nth(count - 1);
    await last.scrollIntoViewIfNeeded();
    const started = Date.now();
    await last.getByLabel('Assertion check').click();
    await page.getByRole('option', { name: 'equals', exact: true }).click();
    await last.getByLabel('Expected value').fill('42');
    expect(Date.now() - started).toBeLessThan(5000);
    await reviewShot(page, { path: join(tmpdir(), `kurlo-assertions-${count}-${testInfo.project.name}.png`), animations: 'disabled' });
    await page.keyboard.press('Control+s');
    await expect.poll(() => page.evaluate(() => (window as any).__kurloE2E.store.requests.find((request: { id: string }) => request.id === 'checked')?.assertions?.length)).toBe(count);
    await expect.poll(() => page.evaluate(() => (window as any).__kurloE2E.store.requests.find((request: { id: string }) => request.id === 'checked')?.assertions?.at(-1))).toMatchObject({ operator: 'eq', value: '42' });

    await rows.nth(0).getByLabel('Remove assertion').click();
    await expect(rows).toHaveCount(count - 1);
    if (count - 1 < 200) await expect(page.getByRole('button', { name: 'Assertion', exact: true })).toBeEnabled();
  });
}

test('takes a {{variable}} in the bearer token and shows it instead of dots', async ({ page }) => {
  await installKurloBridge(page, '', 'browser/e2e', false, {
    activeEnvironmentId: 'env-local',
    environments: [{ id: 'env-local', workspaceId: 'workspace-e2e', name: 'Local', filesystemName: 'Local', values: [{ id: 'v1', key: 'token', value: 'secret-123', enabled: true }] }],
  });
  await page.goto('/');
  await page.getByLabel('New unsaved request').click();
  await page.getByLabel('Request URL').fill('https://api.kurlo.test/me');
  await page.getByRole('tab', { name: /^Auth/ }).click();
  await page.getByRole('button', { name: 'Auth type' }).click();
  await page.getByRole('option', { name: 'Bearer token' }).click();

  const token = page.locator('#bearer-token');
  await token.pressSequentially('{{tok');
  const menu = page.getByRole('listbox', { name: 'Environment variables' });
  await expect(menu).toContainText('token');
  await menu.getByRole('option', { name: /token/ }).first().click();
  await expect(token).toHaveValue('{{token}}');
  await expect(token).toHaveAttribute('type', 'text');
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-bearer-variable.png'), animations: 'disabled' });

  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window.__kurloE2E.sentRequests.at(-1) as { auth?: { token?: string } } | undefined)?.auth?.token)).toBe('secret-123');

  await token.fill('raw-secret');
  await expect(token).toHaveAttribute('type', 'password');
  await token.fill('{{missing}}');
  await expect(page.locator('.auth-fields .var-token-err')).toHaveText('{{missing}}');
});

test('marks unknown variables when no environment or collection defines any', async ({ page }) => {
  await installKurloBridge(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'New unsaved request' }).click();
  await page.getByLabel('Request URL').fill('{{host}}/users/{{$randomUUID}}');
  await expect(page.locator('.url-field .var-token-err')).toHaveText('{{host}}');
  await page.getByLabel('Request URL').fill('https://api.kurlo.test/users');
  await expect(page.locator('.url-field .var-token-err')).toHaveCount(0);
});

test('checks a header name built from collection and request variables', async ({ page }) => {
  await installKurloBridge(page, '', 'browser/e2e', false, {
    collections: [{ id: 'vars-col', workspaceId: 'workspace-e2e', name: 'Vars', defaults: { variables: [{ key: 'collectionHeader', value: 'Bad Name', enabled: true }] } }],
    activeId: 'vars', openIds: ['vars'],
    requests: [{ id: 'vars', name: 'Header vars', collectionId: 'vars-col', collection: 'Vars', requestType: 'http', method: 'GET', url: 'https://example.test',
      vars: [{ key: 'requestHeader', value: 'X-Good', enabled: true }],
      headers: [{ key: '{{collectionHeader}}', value: '1', enabled: true }, { key: '{{requestHeader}}', value: '2', enabled: true }],
      auth: { type: 'none' } }],
  });
  await page.goto('/');
  await chooseRequestSection(page, 'Headers');
  const names = page.getByTestId('request-header-row').locator('input[placeholder="Key"]');
  await expect(names.nth(0)).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('button', { name: 'Header name contains invalid characters.' })).toHaveCount(1);
  await expect(names.nth(1)).not.toHaveAttribute('aria-invalid', 'true');
});

test.describe('Variable hover card', () => {
  async function hoverVariable(page: Page, key: string) {
    const mark = page.locator(`.url-field mark[data-var-key="${key}"]`);
    const box = await mark.boundingBox();
    if (!box) throw new Error(`no token for ${key}`);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const card = page.getByRole('dialog', { name: `Variable ${key}` });
    await expect(card).toBeVisible();
    return card;
  }

  test('shows where a variable comes from and edits or adds its value', async ({ page }) => {
    await installKurloBridge(page, '', undefined, false, {
      activeEnvironmentId: 'env-staging',
      environments: [{ id: 'env-staging', workspaceId: 'workspace-e2e', name: 'Staging', values: [
        { key: 'host', value: 'https://staging.kurlo.test', enabled: true },
        { key: 'token', value: 'hidden-token', enabled: true, secret: true },
      ] }],
      collections: [{ id: 'vars-col', workspaceId: 'workspace-e2e', name: 'Shop', defaults: { variables: [{ key: 'apiVersion', value: 'v1', enabled: true }] } }],
      activeId: 'vars', openIds: ['vars'],
      requests: [{ id: 'vars', name: 'Users', collectionId: 'vars-col', collection: 'Shop', requestType: 'http', method: 'GET',
        url: '{{host}}/{{apiVersion}}/users/{{userId}}?trace={{$randomUUID}}&t={{token}}',
        auth: { type: 'none' } }],
    });
    await page.setViewportSize(DOCS_VIEWPORT);
    await page.goto('/');

    const host = await hoverVariable(page, 'host');
    await expect(host).toContainText('Environment · Staging');
    const hostValue = host.getByLabel('Value of host');
    await expect(hostValue).toHaveValue('https://staging.kurlo.test');
    await expect(host.getByRole('button', { name: 'Save' })).toBeDisabled();
    await captureDocsScreenshot(page, 'variable-hover');
    await hostValue.fill('https://edited.kurlo.test');
    await hostValue.press('Enter');
    await expect(host.getByRole('status')).toHaveText('Saved');
    await expect(host.getByRole('button', { name: 'Save' })).toBeDisabled();

    const token = await hoverVariable(page, 'token');
    await expect(token.getByLabel('Value of token')).toHaveAttribute('type', 'password');
    await expect(token).not.toContainText('hidden-token');

    const version = await hoverVariable(page, 'apiVersion');
    await expect(version).toContainText('Collection · Shop');
    await version.getByLabel('Value of apiVersion').fill('v2');
    await version.getByRole('button', { name: 'Save' }).click();

    const dynamic = await hoverVariable(page, '$randomUUID');
    await expect(dynamic).toContainText('Dynamic');
    await expect(dynamic.getByRole('textbox')).toHaveCount(0);

    await expect(page.locator('.url-field .var-token-err')).toHaveText('{{userId}}');
    const missing = await hoverVariable(page, 'userId');
    await expect(missing).toContainText('Not defined');
    await missing.getByLabel('Value of userId').fill('42');
    await missing.getByRole('button', { name: 'Add to Staging' }).click();
    await expect(page.locator('.url-field .var-token-err')).toHaveCount(0);
    await expect(missing).toContainText('Environment · Staging');

    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: /^Variable / })).toHaveCount(0);
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window.__kurloE2E.sentRequests.at(-1) as { url?: string } | undefined)?.url ?? ''))
      .toMatch(/^https:\/\/edited\.kurlo\.test\/v2\/users\/42\?trace=/);
  });

  test('removes a variable when its value is cleared and falls back to the next scope', async ({ page }) => {
    await installKurloBridge(page, '', 'browser/e2e', false, {
      activeEnvironmentId: 'env-dev',
      environments: [{ id: 'env-dev', workspaceId: 'workspace-e2e', name: 'Dev', values: [{ key: 'test', value: 'from-dev', enabled: true }] }],
      collections: [{ id: 'vars-col', workspaceId: 'workspace-e2e', name: 'Shop', defaults: { variables: [{ key: 'test', value: 'from-shop', enabled: true }] } }],
      activeId: 'vars', openIds: ['vars'],
      requests: [{ id: 'vars', name: 'Users', collectionId: 'vars-col', collection: 'Shop', requestType: 'http', method: 'GET', url: 'https://api.kurlo.test/{{test}}', auth: { type: 'none' } }],
    });
    await page.goto('/');

    const card = await hoverVariable(page, 'test');
    await expect(card).toContainText('Environment · Dev');
    await card.getByLabel('Value of test').fill('');
    await expect(card.getByRole('button', { name: 'Save' })).toHaveCount(0);
    await expect(card).toContainText('Removes test from Environment · Dev');
    await card.getByRole('button', { name: 'Remove' }).click();
    await expect(card.getByRole('status')).toHaveText('Removed');
    await expect(card).toContainText('Collection · Shop');
    await expect(card.getByLabel('Value of test')).toHaveValue('from-shop');

    await card.getByLabel('Value of test').fill('');
    await card.getByLabel('Value of test').press('Enter');
    await expect(card).toContainText('Not defined');
    await expect(page.locator('.url-field .var-token-err')).toHaveText('{{test}}');
  });

  test('edits the request variable that Send uses from a JSON body', async ({ page }) => {
    await installKurloBridge(page, '', 'browser/e2e', false, {
      activeId: 'vars', openIds: ['vars'],
      requests: [{ id: 'vars', name: 'Regions', requestType: 'http', method: 'POST', url: 'https://api.kurlo.test/regions',
        vars: [{ key: 'region', value: 'eu', enabled: true }, { key: 'region', value: 'us', enabled: true }],
        bodyType: 'json', rawBodyType: 'json', bodyContent: '{"region":"{{region}}"}', auth: { type: 'none' } }],
    });
    await page.goto('/');
    await chooseRequestSection(page, 'Body');
    const box = await page.locator('.cm-content').evaluate(content => {
      const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const at = node.textContent?.indexOf('region}}') ?? -1;
        if (at < 0) continue;
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + 3);
        const rect = range.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      }
      return null;
    });
    if (!box) throw new Error('no region token in the body');
    await page.mouse.move(box.x, box.y);
    const card = page.getByRole('dialog', { name: 'Variable region' });
    await expect(card).toBeVisible();
    await expect(card).toContainText('Request vars');
    await expect(card.getByLabel('Value of region')).toHaveValue('us');
    await card.getByLabel('Value of region').fill('ap');
    await card.getByRole('button', { name: 'Save' }).click();
    await expect(card.getByRole('status')).toHaveText('Saved');
    await page.mouse.move(5, 5);
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window.__kurloE2E.sentRequests.at(-1) as { body?: string } | undefined)?.body ?? ''))
      .toBe('{"region":"ap"}');
  });

  test('keeps the card of a body variable open while its value is selected or edited', async ({ page }, testInfo) => {
    await installKurloBridge(page, '', 'browser/e2e', false, {
      activeId: 'vars', openIds: ['vars'],
      requests: [{ id: 'vars', name: 'Templates', requestType: 'http', method: 'POST', url: 'https://api.kurlo.test/templates',
        vars: [{ key: 'template', value: '1Ci3uFm7b4VBdPimg7jYn3', enabled: true }],
        bodyType: 'json', rawBodyType: 'json', bodyContent: '{\n  "template": "{{template}}",\n  "area": "{{area}}"\n}', auth: { type: 'none' } }],
    });
    await page.goto('/');
    await chooseRequestSection(page, 'Body');
    const hoverToken = async () => {
      const box = await page.locator('.cm-content').evaluate(content => {
        const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const at = node.textContent?.indexOf('template}}') ?? -1;
          if (at < 0) continue;
          const range = document.createRange();
          range.setStart(node, at);
          range.setEnd(node, at + 3);
          const rect = range.getBoundingClientRect();
          return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
        }
        return null;
      });
      if (!box) throw new Error('no template token in the body');
      await page.mouse.move(box.x, box.y);
    };
    await hoverToken();
    const card = page.getByRole('dialog', { name: 'Variable template' });
    await expect(card).toBeVisible();
    const value = card.getByLabel('Value of template');
    const field = (await value.boundingBox())!;
    await page.mouse.move(field.x + 4, field.y + field.height / 2, { steps: 4 });
    await page.mouse.down();
    await page.mouse.move(field.x + field.width + 200, field.y + 160, { steps: 12 });
    await page.waitForTimeout(500);
    await expect(card).toBeVisible();
    await page.mouse.up();
    await page.waitForTimeout(500);
    await expect(card).toBeVisible();
    expect(await value.evaluate(input => (input as HTMLInputElement).selectionEnd! - (input as HTMLInputElement).selectionStart!)).toBe('1Ci3uFm7b4VBdPimg7jYn3'.length);
    await reviewShot(page, { path: join(tmpdir(), `kurlo-variable-card-selection-${testInfo.project.name}.png`) });

    await value.click();
    await page.mouse.move(field.x + field.width / 2, field.y + 220, { steps: 8 });
    await page.waitForTimeout(500);
    await expect(card).toBeVisible();
    await value.press('Escape');
    await expect(card).toHaveCount(0);

    await hoverToken();
    await expect(card).toBeVisible();
    await page.mouse.move(field.x + field.width / 2, field.y + 260, { steps: 8 });
    await expect(card).toHaveCount(0);
  });

  test('keeps the value field and a long Add to button inside the card', async ({ page }) => {
    await installKurloBridge(page, '', 'browser/e2e', false, {
      activeEnvironmentId: 'env-2',
      environments: [{ id: 'env-2', workspaceId: 'workspace-e2e', name: 'Environment 2', values: [{ key: 'host', value: 'https://x.test', enabled: true }] }],
      collections: [{ id: 'card-col', workspaceId: 'workspace-e2e', name: 'Shop' }],
      activeId: 'card', openIds: ['card'],
      requests: [{ id: 'card', name: 'Users', collectionId: 'card-col', collection: 'Shop', requestType: 'http', method: 'GET', url: '{{host}}/users?ts={{ts}}', auth: { type: 'none' } }],
    });
    await page.setViewportSize({ width: 1400, height: 820 });
    await page.goto('/');
    const card = await hoverVariable(page, 'ts');
    const outer = (await card.boundingBox())!;
    for (const part of [card.getByLabel('Value of ts'), card.getByRole('button', { name: 'Add to Environment 2' }), card.getByText('Not defined')]) {
      const box = (await part.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(outer.x);
      expect(box.x + box.width).toBeLessThanOrEqual(outer.x + outer.width);
    }
    const add = card.getByRole('button', { name: 'Add to Environment 2' });
    const label = (await add.locator('span').boundingBox())!;
    const button = (await add.boundingBox())!;
    const padding = await add.evaluate(node => parseFloat(getComputedStyle(node).paddingLeft));
    expect(label.x - button.x).toBeGreaterThanOrEqual(padding - 0.5);
    expect(button.x + button.width - (label.x + label.width)).toBeGreaterThanOrEqual(padding - 0.5);
  });

  test('offers Add to for an undefined name with a colon', async ({ page }) => {
    await installKurloBridge(page, '', 'browser/e2e', false, {
      activeEnvironmentId: 'env-dev',
      environments: [{ id: 'env-dev', workspaceId: 'workspace-e2e', name: 'Dev', values: [{ key: 'host', value: 'https://dev.kurlo.test', enabled: true }] }],
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'New unsaved request' }).click();
    await page.getByLabel('Request URL').fill('{{host}}/items/{{custom:id}}');
    await page.getByLabel('Request URL').blur();
    const card = await hoverVariable(page, 'custom:id');
    await card.getByLabel('Value of custom:id').fill('7');
    await card.getByRole('button', { name: 'Add to Dev' }).click();
    await expect(page.locator('.url-field .var-token-err')).toHaveCount(0);
  });

  test('gives way to the variable menu when the token is clicked', async ({ page }) => {
    await installKurloBridge(page, '', 'browser/e2e', false, {
      activeEnvironmentId: 'env-dev',
      environments: [{ id: 'env-dev', workspaceId: 'workspace-e2e', name: 'Dev', values: [{ key: 'host', value: 'https://dev.kurlo.test', enabled: true }] }],
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'New unsaved request' }).click();
    await page.getByLabel('Request URL').fill('{{host}}/users');
    await page.getByLabel('Request URL').blur();
    await hoverVariable(page, 'host');
    const box = await page.locator('.url-field mark[data-var-key="host"]').boundingBox();
    await page.mouse.click(box!.x + box!.width - 14, box!.y + box!.height / 2);
    await expect(page.getByRole('listbox', { name: 'Environment variables' })).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Variable host' })).toHaveCount(0);
    await page.mouse.move(box!.x + 10, box!.y + box!.height / 2);
    await page.waitForTimeout(600);
    await expect(page.getByRole('dialog', { name: 'Variable host' })).toHaveCount(0);
  });

  test('closes the card when the pointer leaves and while typing', async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'New unsaved request' }).click();
    const url = page.getByLabel('Request URL');
    await url.fill('{{host}}/users');
    await hoverVariable(page, 'host');
    await page.mouse.move(5, 5);
    await expect(page.getByRole('dialog', { name: 'Variable host' })).toHaveCount(0);
    await hoverVariable(page, 'host');
    await url.press('End');
    await url.pressSequentially('/1');
    await expect(page.getByRole('dialog', { name: 'Variable host' })).toHaveCount(0);
  });

  test('shows a long value in full across several lines and edits it', async ({ page }, testInfo) => {
    const long = `https://search.kurlo.test/find?q=${'%D0%BC%D0%B8%D1%80'.repeat(12)}&source=chrome&ie=UTF-8&session=${'a1b2c3d4'.repeat(6)}`;
    await installKurloBridge(page, '', 'browser/e2e', false, {
      activeEnvironmentId: 'env-dev',
      environments: [{ id: 'env-dev', workspaceId: 'workspace-e2e', name: 'Dev', values: [
        { key: 'spa', value: long, enabled: true },
        { key: 'short', value: 'ok', enabled: true },
      ] }],
      activeId: 'long', openIds: ['long'],
      requests: [{ id: 'long', name: 'Search', requestType: 'http', method: 'GET', url: '{{spa}}&x={{short}}', auth: { type: 'none' } }],
    });
    await page.setViewportSize({ width: 1400, height: 820 });
    await page.goto('/');

    const short = await hoverVariable(page, 'short');
    const shortBox = (await short.getByLabel('Value of short').boundingBox())!;
    await page.mouse.move(5, 5);
    await expect(short).toHaveCount(0);

    const card = await hoverVariable(page, 'spa');
    const value = card.getByLabel('Value of spa');
    await expect(value).toHaveValue(long);
    const fit = await value.evaluate(node => ({ client: node.clientHeight, scroll: node.scrollHeight, width: node.scrollWidth - node.clientWidth }));
    expect(fit.width).toBe(0);
    expect(fit.scroll).toBeLessThanOrEqual(fit.client + 1);
    const box = (await value.boundingBox())!;
    expect(box.height).toBeGreaterThan(shortBox.height * 3);
    const outer = (await card.boundingBox())!;
    const save = (await card.getByRole('button', { name: 'Save' }).boundingBox())!;
    expect(save.y).toBeGreaterThanOrEqual(box.y + box.height);
    expect(save.x + save.width).toBeLessThanOrEqual(outer.x + outer.width);
    await reviewShot(page, { path: join(tmpdir(), `kurlo-variable-card-long-${testInfo.project.name}.png`) });

    await value.click();
    await value.evaluate(node => { const field = node as HTMLTextAreaElement; field.setSelectionRange(field.value.length, field.value.length); });
    await value.press('Shift+Enter');
    await expect(value).toHaveValue(`${long}\n`);
    await value.press('Backspace');
    await value.pressSequentially('&edited=1');
    await value.press('Enter');
    await expect(card.getByRole('status')).toHaveText('Saved');
    await expect(value).toHaveValue(`${long}&edited=1`);

    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window.__kurloE2E.sentRequests.at(-1) as { url?: string } | undefined)?.url ?? ''))
      .toBe(`${long}&edited=1&x=ok`);
  });

  test('opens the scope a variable comes from and copies its value', async ({ page }, testInfo) => {
    await installKurloBridge(page, '', 'browser/e2e', false, {
      activeEnvironmentId: 'env-dev',
      environments: [{ id: 'env-dev', workspaceId: 'workspace-e2e', name: 'Dev', values: [{ key: 'host', value: 'https://dev.kurlo.test', enabled: true }] }],
      collections: [{ id: 'scope-col', workspaceId: 'workspace-e2e', name: 'Shop', defaults: { variables: [{ key: 'apiVersion', value: 'v1', enabled: true }] } }],
      activeId: 'scope', openIds: ['scope'],
      requests: [{ id: 'scope', name: 'Users', collectionId: 'scope-col', collection: 'Shop', requestType: 'http', method: 'GET',
        url: '{{host}}/{{apiVersion}}/{{region}}', vars: [{ key: 'region', value: 'eu', enabled: true }], auth: { type: 'none' } }],
    });
    await page.setViewportSize({ width: 1400, height: 820 });
    await page.goto('/');

    await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } }); });
    const host = await hoverVariable(page, 'host');
    await host.getByRole('button', { name: 'Copy' }).click();
    await expect(host.getByRole('status')).toHaveText('Copied');
    await expect.poll(() => page.evaluate(() => window.__kurloE2E.clipboard)).toBe('https://dev.kurlo.test');
    await reviewShot(page, { path: join(tmpdir(), `kurlo-variable-card-copy-${testInfo.project.name}.png`) });

    const region = await hoverVariable(page, 'region');
    await region.getByRole('button', { name: 'Open Request vars' }).click();
    await expect(page.getByRole('dialog', { name: /^Variable / })).toHaveCount(0);
    const compactSection = page.getByRole('button', { name: 'Request section', exact: true });
    await expect(compactSection.or(page.locator('.request-editor-tabs-shell').getByRole('tab', { name: /^Vars/, selected: true }))).toContainText('Vars');

    const version = await hoverVariable(page, 'apiVersion');
    await version.getByRole('button', { name: 'Open Collection · Shop' }).click();
    await expect(page.locator('.collection-workspace').getByRole('tab', { name: /^Vars/ })).toHaveAttribute('aria-selected', 'true');

    await page.locator('.sidebar').getByText('Users', { exact: true }).click();
    const again = await hoverVariable(page, 'host');
    await again.getByRole('button', { name: 'Open Environment · Dev' }).click();
    await expect(page.locator('.environment-workspace')).toBeVisible();
  });

  test('never opens the card over the variable menu after a quick click', async ({ page }, testInfo) => {
    await installKurloBridge(page, '', 'browser/e2e', false, {
      activeEnvironmentId: 'env-dev',
      environments: [{ id: 'env-dev', workspaceId: 'workspace-e2e', name: 'Dev', values: [{ key: 'spa', value: 'https://spa.kurlo.test', enabled: true }] }],
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'New unsaved request' }).click();
    await page.getByLabel('Request URL').fill('{{spa}}/users');
    await page.getByLabel('Request URL').blur();
    const box = (await page.locator('.url-field mark[data-var-key="spa"]').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.getByRole('listbox', { name: 'Environment variables' })).toBeVisible();
    await page.mouse.move(box.x + box.width / 2 + 2, box.y + box.height / 2);
    await page.waitForTimeout(700);
    await expect(page.getByRole('dialog', { name: 'Variable spa' })).toHaveCount(0);
    await reviewShot(page, { path: join(tmpdir(), `kurlo-variable-menu-quick-click-${testInfo.project.name}.png`) });
  });

  test('shows the full value of a cut-off variable under the menu and nothing for a short one', async ({ page }, testInfo) => {
    const long = `[{"id":"1Ci3uFftK8ec68FBFQ","name":"${'enum-value-'.repeat(60)}"}]`;
    await installKurloBridge(page, '', 'browser/e2e', false, {
      activeEnvironmentId: 'env-dev',
      environments: [{ id: 'env-dev', workspaceId: 'workspace-e2e', name: 'Dev', values: [
        { key: 'enumsResp', value: long, enabled: true },
        { key: 'enumsShort', value: 'ok', enabled: true },
      ] }],
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'New unsaved request' }).click();
    const url = page.getByLabel('Request URL');
    await url.fill('{{enum');
    const menu = page.getByRole('listbox', { name: 'Environment variables' });
    await expect(menu.getByRole('option', { selected: true })).toContainText('enumsResp');
    const rows = await menu.getByRole('option').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().height));
    expect(Math.max(...rows) - Math.min(...rows)).toBeLessThan(1);
    const preview = page.getByTestId('variable-menu-preview');
    await expect(preview).toHaveText(long);
    const scroll = await preview.evaluate(node => ({ overflow: getComputedStyle(node).overflowY, client: node.clientHeight, full: node.scrollHeight }));
    expect(scroll.overflow).toBe('auto');
    expect(scroll.full).toBeGreaterThan(scroll.client);
    await reviewShot(page, { path: join(tmpdir(), `kurlo-variable-menu-long-${testInfo.project.name}.png`) });

    await url.press('ArrowDown');
    await expect(menu.getByRole('option', { selected: true })).toContainText('enumsShort');
    await expect(preview).toHaveCount(0);
    await expect(menu.getByRole('option', { name: /enumsShort/ })).toHaveClass(/active/);
    await expect(menu.getByRole('option', { name: /enumsResp/ })).not.toHaveClass(/active/);
    await reviewShot(page, { path: join(tmpdir(), `kurlo-variable-menu-short-${testInfo.project.name}.png`), animations: 'disabled' });

    await url.press('ArrowUp');
    await expect(preview).toHaveText(long);
    const first = (await menu.getByRole('option').first().boundingBox())!;
    const box = (await preview.boundingBox())!;
    await page.mouse.move(first.x + 20, first.y + first.height / 2);
    await page.mouse.move(box.x + 20, box.y + box.height / 2, { steps: 3 });
    await page.waitForTimeout(400);
    await expect(preview).toHaveText(long);
  });

  test('lists the same variables whether the name inside the braces is clicked or selected', async ({ page }) => {
    await installKurloBridge(page, '', 'browser/e2e', false, {
      activeEnvironmentId: 'env-dev',
      environments: [{ id: 'env-dev', workspaceId: 'workspace-e2e', name: 'Dev', values: [
        { key: 'fixtureRun', value: 'heavy-21', enabled: true },
        { key: 'spa', value: 'https://spa.kurlo.test', enabled: true },
        { key: 'specsDir', value: '/tmp/specs', enabled: true },
      ] }],
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'New unsaved request' }).click();
    const url = page.getByLabel('Request URL');
    await url.fill('{{spa}}/users');
    const menu = page.getByRole('listbox', { name: 'Environment variables' });
    const options = () => menu.getByRole('option').allTextContents();

    await url.blur();
    const mark = (await page.locator('.url-field mark[data-var-key="spa"]').boundingBox())!;
    const x = mark.x + mark.width / 2;
    const y = mark.y + mark.height / 2;
    await page.mouse.click(x, y);
    await expect(menu.getByRole('option', { selected: true })).toContainText('spa');
    const clicked = await options();
    expect(clicked.some(text => text.startsWith('fixtureRun'))).toBe(false);

    await page.mouse.dblclick(x, y);
    await expect(menu.getByRole('option', { selected: true })).toContainText('spa');
    expect(await options()).toEqual(clicked);

    await page.mouse.click(x, y);
    await url.press('Enter');
    await expect(url).toHaveValue('{{spa}}/users');
  });
});

test.describe('Pasting cURL', () => {
  async function pasteIntoUrl(page: Page, text: string) {
    await page.getByLabel('Request URL').evaluate((input, value) => {
      const data = new DataTransfer();
      data.setData('text', value);
      input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    }, text);
  }

  test('imports the bearer token and refuses options it would drop', async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');
    await pasteIntoUrl(page, 'curl -sSL --oauth2-bearer SECRET https://api.example.test/me');
    await expect(page.locator('.curl-toast')).toHaveText('cURL imported');
    await expect(page.getByLabel('Request URL')).toHaveValue('https://api.example.test/me');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect.poll(() => page.evaluate(() => window.__kurloE2E.sentRequests.at(-1))).toMatchObject({
      url: 'https://api.example.test/me',
      auth: { type: 'bearer', token: 'SECRET' },
    });

    await pasteIntoUrl(page, 'curl -H @headers.txt https://other.example.test');
    await expect(page.locator('.curl-toast')).toContainText("Couldn't import cURL: headers read from a file");
    await expect(page.getByLabel('Request URL')).toHaveValue('https://api.example.test/me');
  });
});

test('keeps the empty response actions reachable in a short window', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 600 });
  await installKurloBridge(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'New unsaved request' }).click();
  const load = page.getByRole('button', { name: 'Load response from file' });
  await expect(load).toBeVisible();
  const [box, panel] = await Promise.all([load.boundingBox(), page.locator('.response-idle').boundingBox()]);
  expect(box!.y + box!.height).toBeLessThanOrEqual(panel!.y + panel!.height + 1);
});

test('finds text in pre-request and test scripts with case, word and regex options', async ({ page }, testInfo) => {
  await installKurloBridge(page);
  await page.goto('/');
  await page.getByLabel('New unsaved request').click();
  await chooseRequestType(page, 'HTTP Request');
  await chooseRequestSection(page, 'Scripts');
  await page.getByRole('tab', { name: /Tests/ }).click();
  const testsEditor = page.getByTestId('test-script-editor');
  await fillCodeEditor(page, 'test-script-editor', 'const total = pm.response.json().totalCount;\npm.test("Total", () => pm.expect(total).to.be.above(0));');
  await page.keyboard.press(`${process.platform === 'darwin' ? 'Meta' : 'Control'}+F`);
  const panel = testsEditor.getByRole('search', { name: 'Find in editor' });
  const find = panel.getByRole('textbox', { name: 'Find' });
  await expect(find).toBeFocused();
  await find.pressSequentially('total');
  await expect(testsEditor.locator('.cm-searchMatch')).toHaveCount(4);
  await expect(panel.locator('.editor-search-count')).toHaveText('4 found');
  await panel.getByRole('button', { name: 'Match case', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'Match case', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(testsEditor.locator('.cm-searchMatch')).toHaveCount(3);
  await find.press('Alt+W');
  await expect(panel.getByRole('button', { name: 'Match whole word', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(testsEditor.locator('.cm-searchMatch')).toHaveCount(2);
  await find.press('Enter');
  await expect(panel.locator('.editor-search-count')).toHaveText('1/2');
  await find.press('Enter');
  await expect(panel.locator('.editor-search-count')).toHaveText('2/2');
  await reviewShot(page, { path: join(tmpdir(), `kurlo-script-search-${testInfo.project.name}.png`), animations: 'disabled' });
  const replaceBox = panel.getByRole('textbox', { name: 'Replace' });
  await expect(replaceBox).toBeHidden();
  const toggleReplace = panel.getByRole('button', { name: 'Toggle replace' });
  await expect(toggleReplace).toHaveAttribute('aria-expanded', 'false');
  const firstLine = await testsEditor.locator('.cm-line').first().boundingBox();
  const card = await panel.boundingBox();
  const editorBox = await testsEditor.boundingBox();
  expect(card!.width).toBeLessThan(editorBox!.width * 0.6);
  expect(card!.x + card!.width).toBeGreaterThan(editorBox!.x + editorBox!.width - 40);
  expect(card!.y).toBeLessThan(firstLine!.y + firstLine!.height);
  await toggleReplace.click();
  await expect(toggleReplace).toHaveAttribute('aria-expanded', 'true');
  await expect(replaceBox).toBeFocused();
  await replaceBox.fill('sum');
  const findBox = await panel.locator('.editor-search-field').first().boundingBox();
  expect(Math.abs(findBox!.width - (await panel.locator('.editor-search-field').last().boundingBox())!.width)).toBeLessThan(1);
  await panel.getByRole('button', { name: 'Replace', exact: true }).hover();
  await expect(panel.locator('.editor-search-tip').filter({ hasText: /^Replace/ }).first()).toBeVisible();
  await reviewShot(page, { path: join(tmpdir(), `kurlo-script-search-tip-${testInfo.project.name}.png`), animations: 'disabled' });
  await panel.getByRole('button', { name: 'Replace all', exact: true }).click();
  await expect(testsEditor.locator('.cm-content')).toContainText('const sum = pm.response.json().totalCount;');
  await expect(testsEditor.locator('.cm-content')).toContainText('pm.expect(sum)');
  await find.press('Escape');
  await expect(panel).toHaveCount(0);

  await page.getByRole('tab', { name: /Pre-request/ }).click();
  const preEditor = page.getByTestId('pre-request-script-editor');
  await fillCodeEditor(page, 'pre-request-script-editor', 'pm.environment.set("token1", "a");\npm.environment.set("token22", "b");');
  await page.keyboard.press(`${process.platform === 'darwin' ? 'Meta' : 'Control'}+F`);
  const prePanel = preEditor.getByRole('search', { name: 'Find in editor' });
  await expect(prePanel.getByRole('textbox', { name: 'Replace' })).toBeHidden();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Alt+F' : 'Control+H');
  await expect(prePanel.getByRole('textbox', { name: 'Replace' })).toBeFocused();
  await prePanel.getByRole('button', { name: 'Use regular expression', exact: true }).click();
  await prePanel.getByRole('textbox', { name: 'Find' }).fill('token\\d{2}');
  await expect(preEditor.locator('.cm-searchMatch')).toHaveCount(1);
  await prePanel.getByRole('textbox', { name: 'Find' }).fill('token(');
  await expect(prePanel.locator('.editor-search-field').first()).toHaveClass(/invalid/);
});

test('shows every assertion check in the menu of a single assertion row', async ({ page }, testInfo) => {
  await installKurloBridge(page);
  await page.goto('/');
  await page.getByLabel('New unsaved request').click();
  await chooseRequestType(page, 'HTTP Request');
  await chooseRequestSection(page, 'Scripts');
  await page.getByRole('tab', { name: 'Assertions' }).click();
  await page.getByRole('button', { name: 'Status is 200', exact: true }).click();
  const row = page.getByTestId('assertion-row');
  await expect(row).toHaveCount(1);
  await row.getByLabel('Assertion check').click();
  const options = page.getByRole('option');
  expect(await options.count()).toBeGreaterThan(5);
  const hidden = await options.evaluateAll(nodes => nodes.filter(node => {
    node.scrollIntoView({ block: 'nearest' });
    const box = node.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return !hit || !node.contains(hit);
  }).map(node => node.textContent?.trim()));
  expect(hidden).toEqual([]);
  await reviewShot(page, { path: join(tmpdir(), `kurlo-assertions-check-menu-${testInfo.project.name}.png`), animations: 'disabled' });
  await page.getByRole('option', { name: 'contains', exact: true }).click();
  await expect(row.getByLabel('Assertion check')).toContainText('contains');
});
