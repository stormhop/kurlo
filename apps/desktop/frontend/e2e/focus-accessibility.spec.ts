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

for (const { protocol, control, next } of [
  { protocol: 'Kafka', control: 'Kafka operation', next: 'Consume' },
  { protocol: 'NATS', control: 'NATS operation', next: 'Publish' },
  { protocol: 'RabbitMQ', control: 'RabbitMQ operation', next: 'Consume' },
  { protocol: 'MQTT', control: 'MQTT version', next: 'MQTT 3.1.1' },
  { protocol: 'MCP', control: 'MCP transport', next: 'stdio' },
]) {
  test(`leaves no focus ring in the URL bar after picking ${control} with the mouse`, async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');
    const field = page.locator('.url-field');
    await expect(field).toBeVisible();
    await page.mouse.move(0, 0);
    const idleShadow = await field.evaluate(element => getComputedStyle(element).boxShadow);
    await page.getByRole('button', { name: 'Method and protocol', exact: true }).click();
    await page.getByRole('option', { name: protocol, exact: true }).click();
    await page.mouse.move(0, 0);
    await expect(field).toHaveCSS('box-shadow', idleShadow);
    const trigger = field.getByRole('button', { name: new RegExp(`^${control}`) });
    await field.locator('.url-input').click();
    await trigger.click();
    await page.getByRole('option', { name: next, exact: true }).click();
    await page.mouse.move(0, 0);
    await expect(trigger).toHaveAccessibleName(`${control}: ${next}`);
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveCSS('box-shadow', 'none');
    await expect(trigger).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(field).toHaveCSS('box-shadow', idleShadow);
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(trigger).toBeFocused();
    await expect(field).not.toHaveCSS('box-shadow', idleShadow);
    await field.locator('.url-input').click();
    await expect(field).not.toHaveCSS('box-shadow', idleShadow);
  });
}
