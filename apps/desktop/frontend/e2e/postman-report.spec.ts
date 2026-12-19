import { ALL_THEMES, applyTheme, lowContrastText } from './support/contrast';
import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openCollectionImport } from './support/actions';
import { installKurloBridge, type E2EWindow } from './support/bridge';
import { captureDocsScreenshot } from './support/screenshots';
import { reviewShot } from './support/reviewShot';

const report = (page: Page) => page.getByRole('dialog', { name: 'Postman import report' });
const item = (name: string) => ({ name, request: { url: 'https://example.test/items', method: 'GET' } });

async function chooseSource(page: Page, name: string) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Collections', exact: true }).click();
  await openCollectionImport(page);
  const dialog = page.getByRole('dialog', { name: 'Import collection' });
  await dialog.getByText(name, { exact: true }).click();
  await dialog.getByRole('button', { name: 'Import', exact: true }).click();
}

async function importJson(page: Page, payload: unknown) {
  await chooseSource(page, 'Postman collection');
  await page.setInputFiles('input[type="file"]', {
    name: 'catalogue.postman_collection.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(payload)),
  });
}

async function reopen(page: Page) {
  await page.getByRole('button', { name: 'Collection tree menu' }).click();
  await page.getByRole('menuitem', { name: 'Last Postman report' }).click();
  await expect(report(page)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await installKurloBridge(page);
});

test('Postman v3 report links the exact test, environment and permission without sending', async ({ page }) => {
  await page.addInitScript(() => {
    const app = (window as unknown as E2EWindow).go.api.App;
    app.ReadCollectionTextFiles = async root => ({
      root, name: 'Checkout', error: '', files: [
        { path: '.resources/definition.yaml', content: '$kind: collection\nname: Checkout' },
        { path: 'Orders/Get order.request.yaml', content: '$kind: http-request\nurl: https://example.test\nscripts:\n  - type: afterResponse\n    code: |-\n      const a = 1;\n      pm.visualizer.set("private-data", a);' },
        { path: 'Orders/Create order.request.yaml', content: '$kind: http-request\nurl: https://example.test\nscripts:\n  - type: beforeRequest\n    code: pm.sendRequest("https://example.test/session")' },
        { path: 'Orders/Replay order.request.yaml', content: '$kind: http-request\nmethod: POST' },
        { path: 'Billing/Payment.request.yaml', content: '$kind: http-request\nurl: https://example.test\nauth:\n  type: bearer\n  credentials:\n    token: "{{vault:billingToken}}"' },
        { path: 'Billing/Receipt.request.yaml', content: '$kind: mqtt-request' },
        { path: 'Staging.environment.yaml', content: 'name: Staging\nvalues:\n  baseUrl: https://example.test' },
      ],
    });
  });
  await chooseSource(page, 'Postman v3 collection folder');
  const dialog = report(page);
  await expect(dialog).toContainText('3 of 5 requests imported');
  await expect(dialog.getByRole('button', { name: /Issues 5/ })).toBeVisible();
  await captureDocsScreenshot(page, 'postman-import-report');
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-postman-v3.png') });
  await dialog.getByRole('button', { name: 'Open script' }).click();
  await expect(page.locator('.cm-activeLine').filter({ hasText: 'pm.visualizer.set' })).toBeVisible();
  const back = page.getByRole('button', { name: 'Back to report' });
  await back.click();
  const filter = dialog.getByRole('textbox');
  await filter.fill('Billing');
  await expect(dialog.locator('.postman-report-issue')).toHaveCount(2);
  await dialog.getByRole('button', { name: /Vault reference/ }).click();
  await dialog.getByRole('button', { name: 'Open environment' }).click();
  await expect(page.getByText('billingToken', { exact: true })).toBeVisible();
  await expect(page.locator('.env-kv-row.postman-highlight')).toHaveCount(1);
  await back.click();
  await expect(filter).toHaveValue('Billing');
  await filter.fill('no-match');
  await dialog.getByRole('button', { name: 'Clear filter' }).click();
  await dialog.getByRole('button', { name: /pm.sendRequest/ }).click();
  await dialog.getByRole('button', { name: 'Open settings' }).click();
  await expect(page.locator('.postman-highlight input')).not.toBeChecked();
  await back.click();
  await dialog.getByRole('button', { name: 'Share summary…' }).click();
  const preview = page.getByRole('dialog', { name: 'Share summary' }).locator('pre');
  await expect(preview).toContainText('Static check only');
  await expect(preview).not.toContainText(/Checkout|billingToken|example.test|private-data|yaml/);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async (value: string) => { sessionStorage.setItem('test-summary', value); },
    } });
  });
  await page.getByRole('button', { name: 'Copy summary' }).click();
  expect(await page.evaluate(() => sessionStorage.getItem('test-summary'))).toBe(await preview.innerText());
  await page.keyboard.press('Escape');
  await dialog.getByRole('button', { name: 'Done' }).click();
  await reopen(page);
  await expect(dialog).toContainText('Script network access is off');
  expect(await page.evaluate(() => window.__kurloE2E.sentRequests)).toHaveLength(0);
});

test('Postman report handles clean imports, large folders and filtering the last item', async ({ page }) => {
  const size = 1000;
  await importJson(page, { info: { name: 'Catalogue' }, item: [
    { name: 'Root', item: [item('First')] },
    { name: 'Nested', item: Array.from({ length: size - 1 }, (_, i) => item(`Product ${i + 2}`)) },
  ] });
  await expect(report(page)).toBeHidden();
  await page.getByRole('button', { name: 'View report' }).click();
  const dialog = report(page);
  await expect(dialog).toContainText('No known compatibility issues found');
  await dialog.getByRole('button', { name: /Nested/ }).click();
  expect(await dialog.locator('.postman-report-request').count()).toBeLessThan(150);
  await dialog.getByRole('textbox').fill('Product 1000');
  await dialog.getByRole('button', { name: /Product 1000/ }).click();
  await page.getByRole('button', { name: 'Back to report' }).click();
  await expect(dialog.getByRole('textbox')).toHaveValue('Product 1000');
  await page.keyboard.press('Escape');
  await expect(dialog.getByRole('textbox')).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await reopen(page);
  await expect(dialog).toContainText('1000 of 1000 requests imported');
});

test('Postman report opens a request with lost auth and a partial multipart body', async ({ page }) => {
  await importJson(page, { info: { name: 'Legacy' }, item: [
    { name: 'Sync', request: { url: 'https://example.test', auth: { type: 'ntlm' } } },
    { name: 'Upload', request: { method: 'POST', url: 'https://example.test', body: { mode: 'formdata', formdata: [{ key: 'file', type: 'file', src: ['a.csv', 'b.csv'] }] } } },
    { name: 'Blank', request: { method: 'GET' } },
  ] });
  const dialog = report(page);
  await expect(dialog).toContainText('2 of 3 requests imported');
  await dialog.getByRole('button', { name: 'Open Auth' }).click();
  await expect(page.getByText('No authentication will be added to this request.')).toBeVisible();
  await page.getByRole('button', { name: 'Back to report' }).click();
  await dialog.getByRole('button', { name: /Additional file paths/ }).click();
  await dialog.getByRole('button', { name: 'Open Body' }).click();
  await expect(page.getByRole('textbox', { name: 'File for file' })).toHaveValue('a.csv');
});

test('Postman globals report never labels changed keys as requests', async ({ page }) => {
  await importJson(page, { _postman_variable_scope: 'globals', values: [{ key: 'site', value: 'public' }, { key: '', value: 'skipped' }] });
  await expect(report(page)).toContainText('1 global variable saved');
  await report(page).getByRole('button', { name: 'Open Globals' }).click();
  await expect(page.locator('.globals-row input[placeholder=name]').first()).toHaveValue('site');
});


test('Postman report never opens a deleted request and retains the original result', async ({ page }) => {
  await importJson(page, { info: { name: 'Retired' }, item: [
    { ...item('Old query'), event: [{ listen: 'test', script: { exec: ['pm.visualizer.set("test");'] } }] },
  ] });
  await report(page).getByRole('button', { name: 'Done' }).click();
  const row = page.locator('.collection-folder').filter({ hasText: 'Retired' });
  await row.getByLabel('Collection menu').click();
  await row.getByRole('button', { name: 'Delete collection' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await reopen(page);
  await expect(report(page)).toContainText('This item is no longer available.');
  await expect(report(page).getByRole('button', { name: 'Open script' })).toHaveCount(0);
  await expect(report(page)).toContainText('1 of 1 request imported');
});

test('Postman report keeps a skipped-only v3 import out of the editor', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as E2EWindow).go.api.App.ReadCollectionTextFiles = async root => ({
      root, name: 'Local tools', error: '',
      files: [{ path: 'Tools.request.yaml', content: '$kind: mcp-request\ntransport: stdio\ncommand: never-run' }],
    });
  });
  await chooseSource(page, 'Postman v3 collection folder');
  const dialog = report(page);
  await expect(dialog).toContainText('Nothing imported');
  await expect(dialog).toContainText('MCP over stdio');
  await expect(dialog.getByRole('button', { name: 'Imported' })).toHaveCount(0);
  expect(await page.evaluate(() => window.__kurloE2E.sentMcpRequests)).toHaveLength(0);
});

test('Postman report opens shared folder tests at their source', async ({ page }) => {
  await importJson(page, { info: { name: 'Shared scripts' }, item: [
    { name: 'Checkout', item: [item('First'), item('Second')], event: [
      { listen: 'test', script: { exec: ['const n = 1;', 'pm.visualizer.set("a", n);'] } },
    ] },
  ] });
  const dialog = report(page);
  await expect(dialog.getByRole('button', { name: /Issues 1/ })).toBeVisible();
  await expect(dialog.getByLabel('Affected requests').getByRole('button')).toHaveCount(2);
  await dialog.getByRole('button', { name: 'Open script' }).click();
  await expect(page.locator('.cm-activeLine').filter({ hasText: 'pm.visualizer.set' })).toBeVisible();
});


test('keeps import controls visible at 150% and scrolls through 300 Postman issues', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 680 });
  await page.addInitScript(() => localStorage.setItem('kurlo.uiScale.v1', '1.5'));
  await page.goto('/');
  await page.getByRole('button', { name: 'Collections', exact: true }).click();
  await openCollectionImport(page);
  const picker = page.getByRole('dialog', { name: 'Import collection' });
  await expect(page.locator('.boot-screen')).toBeHidden();
  const title = picker.getByRole('heading', { name: 'Import collection' });
  const submit = picker.getByRole('button', { name: 'Import', exact: true });
  const formats = picker.getByRole('radiogroup');
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-postman-picker-150.png') });
  await expect(title).toBeInViewport({ ratio: 1 });
  await expect(submit).toBeInViewport({ ratio: 1 });
  await expect(picker.getByRole('button', { name: 'Cancel' })).toBeInViewport({ ratio: 1 });
  const initial = await submit.boundingBox();
  const direction = picker.getByRole('img', { name: 'Postman to Kurlo' });
  await expect(direction).toBeVisible();
  await formats.hover();
  await page.mouse.wheel(0, 2000);
  const last = picker.getByRole('radio', { name: /.http \/ .rest file/ });
  await expect(last).toBeInViewport({ ratio: 1 });
  await last.click();
  await expect(direction).toHaveCount(0);
  await expect(picker.getByRole('img', { name: 'HTTP file to Kurlo' })).toBeVisible();
  expect(await submit.boundingBox()).toEqual(initial);
  await expect(title).toBeInViewport({ ratio: 1 });
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-postman-picker-bottom.png') });
  await picker.getByRole('radio', { name: /^Postman collection / }).click();
  await expect(direction).toBeVisible();
  await submit.click();
  const rows = Array.from({ length: 300 }, (_, i) => {
    const name = `Order ${String(i + 1).padStart(3, '0')}`;
    if (i >= 100 && i < 200) return { name, request: { method: 'GET', url: '' } };
    const exec = i < 100 ? 'pm.visualizer.set("<h1>Order</h1>");' : 'pm.sendRequest("https://example.test/session");';
    return { ...item(name), event: [{ listen: i < 100 ? 'test' : 'prerequest', script: { exec: [exec] } }] };
  });
  await page.setInputFiles('input[type="file"]', {
    name: 'Orders-300.postman_collection.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ info: { name: 'Orders' }, item: rows })),
  });
  const dialog = report(page);
  await expect(dialog.getByRole('img', { name: 'Postman to Kurlo' })).toBeVisible();
  await expect(dialog).toContainText('200 of 300 requests imported');
  await expect(dialog.getByRole('button', { name: 'Issues 300' })).toBeVisible();
  const issues = dialog.getByLabel('Compatibility issues');
  await issues.hover();
  await page.mouse.wheel(0, 50000);
  const finalIssue = issues.getByRole('button', { name: /Order 300/ });
  await expect(finalIssue).toBeInViewport();
  await finalIssue.click();
  const detail = dialog.locator('.postman-report-detail');
  await expect(detail).toContainText('Order 300');
  await detail.hover();
  await page.mouse.wheel(0, 1500);
  await expect(detail.getByRole('button', { name: 'Open settings' })).toBeInViewport();
  await expect(finalIssue).toBeInViewport();
  await expect(dialog.getByRole('button', { name: 'Done' })).toBeInViewport({ ratio: 1 });
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-postman-300.png') });
  await dialog.getByRole('textbox').fill('Order 154');
  await expect(issues.getByRole('button')).toHaveCount(1);
  await expect(detail).toContainText('Order 154');
  expect(await page.evaluate(() => window.__kurloE2E.sentRequests)).toHaveLength(0);
});

test('keeps the issue count and selected Postman issue readable in every theme', async ({ page }) => {
  await importJson(page, { info: { name: 'Orders' }, item: [
    { ...item('Get order'), event: [{ listen: 'test', script: { exec: ['pm.visualizer.set("Order");'] } }] },
  ] });
  await expect(report(page).locator('.postman-report-issue.selected')).toBeVisible();
  await expect(report(page).getByRole('button', { name: 'Issues 1' })).toBeVisible();
  for (const { theme, variant } of ALL_THEMES) {
    await applyTheme(page, theme, variant);
    expect(await lowContrastText(page, '.postman-report-tabs b'), variant).toEqual([]);
    expect(await lowContrastText(page, '.postman-report-issue.selected'), variant).toEqual([]);
  }
});
