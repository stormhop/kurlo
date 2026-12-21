import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { installKurloBridge } from './support/bridge';
import { reviewShot } from './support/reviewShot';

import { expect, test } from '@playwright/test';

test('encodes and decodes selected text from the context menu', async ({ page }) => {
  await installKurloBridge(page);
  await page.goto('/');
  await page.getByLabel('New unsaved request').click();
  const url = page.getByLabel('Request URL');
  await url.fill('https://api.kurlo.test/users?name=Ada Lovelace');
  const select = (from: string) => url.evaluate((input: HTMLInputElement, from) => {
    input.focus();
    input.setSelectionRange(input.value.indexOf(from), input.value.length);
  }, from);

  await select('Ada');
  await url.click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Decode URI component' })).toBeDisabled();
  await page.getByRole('menuitem', { name: 'Encode URI component' }).click();
  await expect(url).toHaveValue('https://api.kurlo.test/users?name=Ada%20Lovelace');
  expect(await url.evaluate((input: HTMLInputElement) => input.value.slice(input.selectionStart!, input.selectionEnd!))).toBe('Ada%20Lovelace');

  await url.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Encode Base64' }).click();
  await expect(url).toHaveValue('https://api.kurlo.test/users?name=QWRhJTIwTG92ZWxhY2U=');
  await url.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Decode Base64' }).click();
  await url.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Decode URI component' }).click();
  await expect(url).toHaveValue('https://api.kurlo.test/users?name=Ada Lovelace');
});

test('opens a context menu on request tabs', async ({ page }) => {
  await installKurloBridge(page);
  await page.goto('/');
  const newTab = page.getByLabel('New unsaved request');
  for (let i = 0; i < 4; i += 1) await newTab.click();
  const tabs = page.locator('.saved-request-tab:not(.runner-tab):not(.overview-request-tab)');
  const count = await tabs.count();
  expect(count).toBeGreaterThanOrEqual(4);

  await tabs.nth(1).click({ button: 'right' });
  const menu = page.getByRole('menu', { name: 'Tab' });
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitem', { name: 'Close tabs to the right' }).click();
  await expect(tabs).toHaveCount(2);

  await tabs.nth(1).click();
  await page.getByLabel('Request URL').fill('https://api.kurlo.test/copy-me');
  await tabs.nth(1).click({ button: 'right' });
  await menu.getByRole('menuitem', { name: 'Copy URL' }).click();
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.clipboard)).toBe('https://api.kurlo.test/copy-me');

  await tabs.nth(1).click({ button: 'right' });
  await menu.getByRole('menuitem', { name: 'Duplicate', exact: true }).click();
  await expect(tabs).toHaveCount(3);

  await tabs.nth(0).click({ button: 'right' });
  await menu.getByRole('menuitem', { name: 'Close other tabs' }).click();
  const discard = page.getByRole('button', { name: 'Discard' });
  for (let i = 0; i < 2; i += 1) {
    await expect(discard).toBeVisible();
    await discard.click();
  }
  await expect(tabs).toHaveCount(1);
  await tabs.nth(0).click({ button: 'right' });
  await expect(menu.getByRole('menuitem', { name: 'Close other tabs' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
});

test('duplicates a request with a new name and method using Duplicate as… without changing instant Duplicate', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await installKurloBridge(page, '', 'darwin/e2e', false, {
    collections: [{ id: 'col-crud', workspaceId: 'workspace-e2e', name: 'Users' }],
    requests: [
      {
        id: 'req-get',
        collectionId: 'col-crud',
        name: 'Get user',
        requestType: 'http',
        method: 'GET',
        url: 'https://api.kurlo.test/users/{{id}}',
        headers: [{ id: 1, enabled: true, key: 'X-Api', value: '1', description: '' }],
      },
      {
        id: 'req-gql',
        collectionId: 'col-crud',
        name: 'Users query',
        requestType: 'graphql',
        method: 'POST',
        url: 'https://api.kurlo.test/graphql',
      },
    ],
    openIds: ['req-get'],
    activeId: 'req-get',
  });
  await page.goto('/');

  const sourceRow = page.locator('[data-sidebar-hover-key="request:req-get"]');
  await sourceRow.hover();
  await sourceRow.getByLabel('Request menu').click();
  await sourceRow.getByRole('button', { name: 'Duplicate', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.saved-request-tab.active .tab-title')).toHaveText('Get user Copy');

  await sourceRow.hover();
  await sourceRow.getByLabel('Request menu').click();
  await sourceRow.getByRole('button', { name: 'Duplicate as…', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Duplicate request as' });
  await expect(dialog).toBeVisible();
  const nameInput = dialog.locator('#app-dialog-input');
  await expect(nameInput).toHaveValue('Get user Copy');
  await expect(dialog.getByRole('radio', { name: 'GET' })).toHaveAttribute('aria-checked', 'true');
  await reviewShot(page, { path: join(tmpdir(), `kurlo-duplicate-as-light-${testInfo.project.name}.png`), animations: 'disabled' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await reviewShot(page, { path: join(tmpdir(), `kurlo-duplicate-as-dark-${testInfo.project.name}.png`), animations: 'disabled' });
  await page.emulateMedia({ colorScheme: 'light' });

  await page.keyboard.type('Create user');
  await dialog.getByRole('radio', { name: 'POST' }).click();
  await page.keyboard.press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.saved-request-tab.active .tab-title')).toHaveText('Create user');
  await expect(page.locator('.method-trigger')).toContainText('POST');
  await expect(page.getByLabel('Request URL')).toHaveValue('https://api.kurlo.test/users/{{id}}');

  await page.locator('.saved-request-tab.active').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Duplicate as…', exact: true }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.type('Delete user');
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(dialog.getByRole('radio', { name: 'DELETE' })).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.saved-request-tab.active .tab-title')).toHaveText('Delete user');
  await expect(page.locator('.method-trigger')).toContainText('DELETE');

  const gqlRow = page.locator('[data-sidebar-hover-key="request:req-gql"]');
  await gqlRow.hover();
  await gqlRow.getByLabel('Request menu').click();
  await expect(gqlRow.getByRole('button', { name: 'Duplicate', exact: true })).toBeVisible();
  await expect(gqlRow.getByRole('button', { name: 'Duplicate as…', exact: true })).toHaveCount(0);
  await gqlRow.getByRole('button', { name: /Users query/ }).click();
  await page.locator('.saved-request-tab.active').click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Duplicate', exact: true })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Duplicate as…', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
});
