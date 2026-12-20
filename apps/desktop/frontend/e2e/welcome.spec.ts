import { expect, test, type Page } from '@playwright/test';
import { reviewShot } from './support/reviewShot';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { installKurloBridge, type E2EWindow } from './support/bridge';
import { DOCS_VIEWPORT, docsScreenshotDir } from './support/config';
import { captureDocsScreenshot } from './support/screenshots';

async function firstLaunch(page: Page) {
  await installKurloBridge(page, '', 'browser/e2e', false, null, { firstLaunch: true, preserveStorage: true });
}

test('welcome appears once, survives reload as dismissed and reopens from commands', async ({ page }) => {
  await firstLaunch(page);
  await page.addInitScript(() => localStorage.setItem('kurlo.theme.v2', JSON.stringify({ mode: 'dark', light: 'light', dark: 'dark' })));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Welcome to Kurlo' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Welcome', exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('kurlo:welcome-seen'))).toBe('1');
  const bird = page.locator('.welcome-illustration .kurlo-bird');
  await expect(bird).toBeVisible();
  const animations = await bird.evaluate(element => element.getAnimations({ subtree: true }).length);
  expect(animations).toBe(0);
  await expect(page.locator('main.shell')).toHaveClass(/sidebar-hidden/);
  await expect(page.getByRole('tab', { name: /New Request/ })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'URL or cURL command' })).toBeFocused();
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-welcome-dark.png'), animations: 'disabled' });
  await page.getByRole('button', { name: 'Skip for now' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome to Kurlo' })).toBeHidden();
  await expect(page.locator('main.shell')).not.toHaveClass(/sidebar-hidden/);
  await expect(page.getByRole('tab', { name: /New Request/ })).toHaveCount(1);
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Overview', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Welcome to Kurlo' })).toBeHidden();
  await page.keyboard.press('Control+k');
  const search = page.getByRole('dialog', { name: 'Search requests, chats and commands' });
  await search.getByRole('combobox').fill('> Welcome screen');
  await search.getByRole('option', { name: /Welcome screen/ }).click();
  await expect(page.getByRole('heading', { name: 'Welcome to Kurlo' })).toBeVisible();
});

test('welcome sends a pasted URL or cURL through the startup draft and opens a blank one on empty submit', async ({ page }) => {
  await firstLaunch(page);
  await page.goto('/');
  const field = page.getByRole('textbox', { name: 'URL or cURL command' });
  await page.getByRole('button', { name: 'Open editor' }).click();
  await expect(page.locator('.welcome-workspace')).toBeHidden();
  await expect(page.locator('input.url-input')).toHaveValue('');
  expect(await page.evaluate(() => window.__kurloE2E.sentRequests.length)).toBe(0);
  await page.goto('/?welcome=1');
  await field.fill('https://api.kurlo.test/orders?status=open');
  await field.press('Enter');
  await expect(page.locator('.welcome-workspace')).toBeHidden();
  await expect(page.locator('input.url-input')).toHaveValue('https://api.kurlo.test/orders?status=open');
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.sentRequests.at(-1))).toMatchObject({ method: 'GET', url: 'https://api.kurlo.test/orders?status=open' });
  await expect(page.getByRole('tab', { name: /New Request|orders/ })).toHaveCount(1);
});

test('welcome imports a pasted cURL, keeps a bad one on screen and opens the example without sending', async ({ page }) => {
  await firstLaunch(page);
  await page.goto('/');
  const field = page.getByRole('textbox', { name: 'URL or cURL command' });
  await field.fill('curl -X');
  await field.press('Enter');
  await expect(page.getByText(/Couldn't import cURL/)).toBeVisible();
  await expect(page.locator('.welcome-workspace')).toBeVisible();
  expect(await page.evaluate(() => window.__kurloE2E.sentRequests.length)).toBe(0);
  await field.fill(`curl -X POST https://api.kurlo.test/orders -H 'Content-Type: application/json' -d '{"sku":"mug"}'`);
  await field.press('Enter');
  await expect(page.locator('.welcome-workspace')).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.sentRequests.at(-1))).toMatchObject({ method: 'POST', url: 'https://api.kurlo.test/orders', body: '{"sku":"mug"}' });
  await page.goto('/?welcome=1');
  const sent = await page.evaluate(() => window.__kurloE2E.sentRequests.length);
  await page.getByRole('button', { name: /Try an example/ }).click();
  await expect(page.locator('input.url-input')).toHaveValue('https://httpbin.org/get');
  expect(await page.evaluate(() => window.__kurloE2E.sentRequests.length)).toBe(sent);
});

test('welcome closes with Escape, and Escape in a filled field only clears it', async ({ page }) => {
  await firstLaunch(page);
  await page.goto('/');
  const field = page.getByRole('textbox', { name: 'URL or cURL command' });
  await field.fill('https://api.kurlo.test');
  await field.press('Escape');
  await expect(field).toHaveValue('');
  await expect(page.locator('.welcome-workspace')).toBeVisible();
  await field.press('Escape');
  await expect(page.locator('.welcome-workspace')).toBeHidden();
  await expect(page.getByRole('tab', { name: 'Overview', exact: true })).toBeVisible();
});

test('showing the sidebar while welcome is open keeps welcome and the user choice', async ({ page }) => {
  await firstLaunch(page);
  await page.goto('/');
  await expect(page.locator('main.shell')).toHaveClass(/sidebar-hidden/);
  await page.getByRole('button', { name: 'Collections', exact: true }).first().click();
  await expect(page.locator('main.shell')).not.toHaveClass(/sidebar-hidden/);
  await expect(page.locator('.welcome-workspace')).toBeVisible();
});

test('welcome opens real import and agent settings, and canceled workspace selection keeps it visible', async ({ page }) => {
  if (docsScreenshotDir) await page.setViewportSize(DOCS_VIEWPORT);
  await firstLaunch(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Welcome to Kurlo' })).toBeVisible();
  await captureDocsScreenshot(page, 'welcome');
  await page.getByRole('button', { name: /Import a collection Postman/ }).click();
  const importer = page.getByRole('dialog', { name: 'Import collection' });
  await expect(importer).toBeVisible();
  await importer.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Welcome to Kurlo' })).toBeVisible();
  await page.evaluate(() => { (window as E2EWindow).go.api.App.OpenDirectoryDialog = async () => ''; });
  await page.getByRole('button', { name: 'Open a folder' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome to Kurlo' })).toBeVisible();
  await page.getByRole('button', { name: /Let an agent help/ }).click();
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
  await expect(page.locator('.settings-nav-item.active')).toContainText('AI');
});

test('welcome debug override works for returning users and supports a compact light window', async ({ page }) => {
  await installKurloBridge(page);
  await page.addInitScript(() => localStorage.setItem('kurlo.theme.v2', JSON.stringify({ mode: 'light', light: 'light', dark: 'dark' })));
  await page.setViewportSize({ width: 850, height: 650 });
  await page.goto('/?welcome=1');
  await expect(page.getByRole('heading', { name: 'Welcome to Kurlo' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Try an example/ })).toBeVisible();
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-welcome-light.png'), animations: 'disabled' });
  const overflow = await page.locator('.welcome-workspace').evaluate(element => element.scrollWidth > element.clientWidth);
  expect(overflow).toBe(false);
  await page.getByRole('button', { name: 'Skip for now' }).click();
  await page.goto('/');
  await expect(page.getByRole('tab', { name: 'Overview', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Welcome to Kurlo' })).toBeHidden();
});

test('welcome does not replace startup after an upgrade, or cover first-launch release notes', async ({ page }) => {
  await firstLaunch(page);
  await page.addInitScript(() => {
    (window as E2EWindow).go.api.App.AppInfo = async () => ({ name: 'Kurlo', version: '3.1.3', runtime: 'browser/e2e' });
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Welcome to Kurlo' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('kurlo:last-seen-version'))).toBe('3.1.3');
  await expect(page.locator('.whats-new-modal')).toHaveCount(0);
  await page.evaluate(() => localStorage.removeItem('kurlo:welcome-seen'));
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Overview', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Welcome to Kurlo' })).toBeHidden();
});

test('welcome opens a selected workspace with the real workspace loader', async ({ page }) => {
  await firstLaunch(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Welcome to Kurlo' })).toBeVisible();
  await page.evaluate(() => {
    (window as E2EWindow).go.api.App.OpenWorkspaceRoot = async path => ({
      ok: true,
      root: path,
      payload: JSON.stringify({
        ...window.__kurloE2E.store,
        activeWorkspaceId: 'opened-workspace',
        workspaces: [{ id: 'opened-workspace', name: 'Opened API', description: '' }],
        collections: [], requests: [], history: [],
      }),
      git: { isRepo: false, workspaceRoot: path },
      diagnostics: [],
    });
  });
  await page.getByRole('button', { name: 'Open a folder' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome to Kurlo' })).toBeHidden();
  await page.getByRole('tab', { name: 'Overview', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Rename workspace Opened API' })).toBeVisible();
});
