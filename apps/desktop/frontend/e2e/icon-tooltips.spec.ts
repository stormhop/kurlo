import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { installKurloBridge } from './support/bridge';
import { reviewShot } from './support/reviewShot';

test('icon tooltips cover the rail, status bar and request controls', async ({ page }) => {
  await installKurloBridge(page, '', 'darwin/e2e');
  await page.addInitScript(() => localStorage.setItem('kurlo.shortcuts.v1', JSON.stringify({
    settings: 'Meta+Shift+Y', 'go-history': '',
  })));
  await page.goto('/');
  const tip = page.locator('.icon-tooltip');
  const buttons = page.locator('.activity-rail button, .status-bar button[aria-label]:visible, .new-request-tab-btn');
  await expect(page.locator('.activity-rail button')).toHaveCount(9);
  for (const button of await buttons.all()) {
    const label = await button.getAttribute('aria-label');
    await button.hover();
    await expect(tip).toContainText(label!);
    await expect(tip).toBeInViewport({ ratio: 1 });
    if (label === 'Settings') {
      await expect(tip.locator('.keycaps')).toHaveAttribute('aria-label', /⌘.*Y/);
      await reviewShot(page, { path: join(tmpdir(), 'kurlo-tooltip.png') });
    }
    if (label === 'History') await expect(tip.locator('kbd')).toHaveCount(0);
  }
  await page.keyboard.press('Escape');
  await expect(tip).toHaveCount(0);
  await page.locator('.activity-rail button').first().focus();
  await page.keyboard.press('Tab');
  await expect(tip).toContainText('Environments');
  await page.keyboard.press('Tab');
  await expect(tip).toContainText('History');
  await page.locator('.new-request-tab-btn').click();
  await expect(tip).toHaveCount(0);
  await page.getByRole('button', { name: 'Code snippet', exact: true }).hover();
  await expect(tip).toContainText('Code snippet');
  await page.mouse.move(400, 300);
  await expect(tip).toHaveCount(0);
});

test('icon tooltips fit a compact dark window and appear above dialogs', async ({ page }) => {
  await page.setViewportSize({ width: 940, height: 620 });
  await installKurloBridge(page, '', 'linux/e2e');
  await page.addInitScript(() => localStorage.setItem('kurlo.theme.v2', JSON.stringify('dark')));
  await page.goto('/');
  const tip = page.locator('.icon-tooltip');
  await page.locator('.response-layout-btn').hover();
  await expect(tip).toContainText('Show the response');
  await expect(tip.locator('.keycaps')).toHaveAttribute('aria-label', /Ctrl/);
  await expect(tip).toBeInViewport({ ratio: 1 });
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-tooltip-dark.png') });
  await page.locator('.activity-rail [aria-label="Settings"]').click();
  await page.getByRole('button', { name: 'Close settings' }).hover();
  await expect(tip).toContainText('Close settings');
  await expect(tip.locator('kbd')).toHaveText('Esc');
  await page.getByRole('button', { name: 'Close settings' }).click();
  await expect(tip).toHaveCount(0);
});

test('panel shortcuts open the same views and menus as their buttons', async ({ page }) => {
  await installKurloBridge(page, '', 'linux/e2e');
  await page.goto('/');
  await expect(page.locator('.activity-rail')).toBeVisible();
  for (const [key, selector] of [['5', '.mock-workspace:not(.capture)'], ['6', '.mock-workspace.capture'], ['7', '.cookie-workspace'], ['g', '.git-workspace']]) {
    await page.keyboard.press('Control+Alt+' + key);
    await expect(page.locator(selector)).toBeVisible();
  }
  await page.keyboard.press('Control+Alt+9');
  await expect(page.locator('.theme-menu-mode.active')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('.theme-menu')).toBeHidden();
  await page.keyboard.press('Control+Alt+Shift+g');
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.calls)).toContain('open:https://github.com/stormhop/kurlo/releases');
  await page.locator('[data-shortcut="go-agent"]').click();
  const details = page.locator('[data-shortcut="toggle-chat-details"]');
  await expect(details).toBeVisible();
  const open = await details.getAttribute('aria-pressed');
  await page.keyboard.press('Control+Alt+0');
  await expect(details).toHaveAttribute('aria-pressed', open === 'true' ? 'false' : 'true');
});

test('panel shortcuts can be reassigned from settings and update the tooltip', async ({ page }) => {
  await installKurloBridge(page, '', 'darwin/e2e');
  await page.goto('/');
  const mock = page.locator('[data-shortcut="go-mock"]');
  await expect(mock).toBeVisible();
  await page.keyboard.press('Meta+/');
  const row = page.locator('.shortcut-row').filter({ hasText: 'Open mock server' });
  await row.locator('.shortcut-combo').click();
  await page.keyboard.press('Meta+Shift+y');
  await expect(row.locator('.keycaps')).toHaveAttribute('aria-label', /Y$/);
  await page.keyboard.press('Escape');
  await mock.hover();
  await expect(page.locator('.icon-tooltip .keycaps')).toHaveAttribute('aria-label', /Y$/);
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-mock-shortcut.png') });
  await page.keyboard.press('Meta+Shift+y');
  await expect(page.locator('.mock-workspace')).toBeVisible();
});
