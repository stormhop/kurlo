import { installKurloBridge, type E2EWindow } from './support/bridge';
import { expect, test } from '@playwright/test';

test('traps YAML editor focus and restores the opener on Escape', async ({ page }) => {
  await installKurloBridge(page);
  await page.addInitScript(() => {
    const app = (window as E2EWindow).go.api.App;
    app.LoadWorkspaceDiagnostics = async () => [{ scope: 'workspace', severity: 'error', blocking: true, workspaceId: window.__kurloE2E.store.activeWorkspaceId, path: 'workspace.yml', line: 1, message: 'Invalid YAML' }];
    app.ReadWorkspaceYAMLFile = async () => ({ ok: true, path: 'workspace.yml', content: 'name: Example' });
  });
  await page.goto('/');
  const opener = page.locator('.overview-blocked').getByRole('button', { name: 'Edit YAML', exact: true });
  await opener.focus();
  await opener.press('Enter');
  const dialog = page.locator('.yaml-editor-modal');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Save YAML' }).focus();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('closes theme, protocol and send menus with Escape and keeps the opener focused', async ({ page }) => {
  await installKurloBridge(page);
  await page.goto('/');
  for (const name of ['Switch theme', 'Method and protocol', 'Send options']) {
    const trigger = page.getByRole('button', { name, exact: true });
    await trigger.focus();
    await page.keyboard.press('Enter');
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toBeFocused();
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toBeFocused();
  }
  expect(await page.evaluate(() => window.__kurloE2E.sentRequests)).toHaveLength(0);
});
