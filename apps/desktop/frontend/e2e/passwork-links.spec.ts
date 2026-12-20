import { test, expect, type Page } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installKurloBridge } from './support/bridge';
import { expectNoOverflow, installSecretProviderBridge, openSecretTestWindow } from './support/secretProviders';
import { captureDocsScreenshot } from './support/screenshots';
import { reviewShot, reviewShots } from './support/reviewShot';

const path = '6941ab2ec4a8f52b8d210a73';
test.use({ locale: 'en-US', viewport: { width: 1344, height: 856 } });

for (const theme of ['light', 'dark'] as const) {
  test(`Passwork searches by name, localizes fields and saves the item ID in ${theme} mode`, async ({ page }) => {
    await installKurloBridge(page, '', 'browser/e2e', false, {
      environments: [{
        id: 'env-prod', workspaceId: 'workspace-e2e', name: 'Staging',
        values: [
          { id: 1, key: 'baseUrl', value: 'https://ci.example.test', description: 'Build service', enabled: true },
          { id: 2, key: 'jenkinsLogin', value: '', secret: true, description: 'Service account', enabled: true, secretRef: { provider: 'passwork', path, field: 'login' } },
          { id: 3, key: 'jenkinsPassword', value: '', description: 'API authentication', enabled: true },
          { id: 4, key: 'project', value: 'checkout', description: 'Build pipeline', enabled: true },
          { id: 5, key: 'branch', value: 'main', description: 'Default branch', enabled: true },
        ],
      }],
      activeEnvironmentId: 'env-prod',
    });
    await installSecretProviderBridge(page, { providers: [{
      id: 'passwork', type: 'passwork', name: 'Engineering',
      config: { address: 'https://vault.example.test', auth: { method: 'token' } },
      trusted: true, savedCredentials: ['passworkToken'], fieldLanguage: 'ru',
      passworkItems: [
        { path: '6741ab2ec4a8f52b8d210ab8', name: 'Jenkins', detail: 'Engineering / Production' },
        { path, name: 'Jenkins', detail: 'Engineering / Staging' },
      ],
    }], secrets: { [`passwork:${path}`]: { login: 'sample-login', password: 'sample-password', API_KEY: 'test-key' } } });
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await page.getByRole('button', { name: 'Environments', exact: true }).click();
    await page.getByRole('button', { name: 'Secret providers', exact: true }).click();
    await page.locator('.secret-provider-open').filter({ hasText: 'Engineering' }).click();
    const shot = async (label: string) => {
      if (!reviewShots) return;
      await page.mouse.move(20, 20);
      await page.evaluate(() => document.fonts.ready);
      await reviewShot(page, { path: join(process.env.KURLO_E2E_ARTIFACT_DIR ?? tmpdir(), `${label}-${theme}.png`), animations: 'disabled', caret: 'hide' });
    };
    const refresh = page.getByLabel('Refresh token', { exact: true });
    const row = page.locator('.settings-row').filter({ has: refresh });
    await expect(refresh).toHaveAttribute('type', 'password');
    await refresh.fill('two words');
    await expect(refresh).toHaveAttribute('aria-invalid', 'true');
    await expect(row.getByRole('button', { name: 'Save' })).toBeDisabled();
    await refresh.fill('sample-refresh+/=');
    await row.getByRole('button', { name: 'Save' }).click();
    await expect(refresh).toHaveValue('');
    await expect(row).toContainText('renews both tokens');
    if (reviewShots) await expect(page.getByText('Saved on this device', { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Test connection' }).click();
    await expect(page.locator('.secret-provider-form .secret-status')).toHaveText('Connected');
    if (reviewShots) await page.setViewportSize({ width: 1344, height: 1100 });
    await shot('connection');
    const device = page.locator('.settings-block').filter({ hasText: 'On this device' }).last();
    await reviewShot(device, { path: join(process.env.KURLO_E2E_ARTIFACT_DIR ?? tmpdir(), `device-${theme}.png`), animations: 'disabled' });
    if (reviewShots) await page.setViewportSize({ width: 1344, height: 856 });
    await page.locator('.environment-item-main').filter({ hasText: 'Staging' }).click();
    await page.getByRole('button', { name: 'Link jenkinsPassword to a secret manager' }).click();
    const popover = page.getByRole('dialog', { name: 'Link jenkinsPassword' });
    const query = popover.getByLabel('Item name', { exact: true });
    await expect(popover.getByRole('button', { name: 'Link', exact: true })).toBeDisabled();
    await expect(popover.getByRole('button', { name: 'Search', exact: true })).toBeDisabled();
    await query.fill('Jenkins');
    expect(await page.evaluate(() => window.__kurloSecrets.calls.filter(call => call.startsWith('browse:')))).toEqual([]);
    await query.press('Enter');
    const choices = popover.locator('.passwork-match');
    await expect(choices).toHaveCount(2);
    await expect(choices.first()).toBeFocused();
    await expect(choices.last()).toContainText('Engineering / Staging');
    await expect(choices.last()).toContainText(path);
    await page.keyboard.press('ArrowDown');
    await expect(choices.last()).toBeFocused();
    await shot('search');
    await reviewShot(popover, { path: join(process.env.KURLO_E2E_ARTIFACT_DIR ?? tmpdir(), `picker-${theme}.png`), animations: 'disabled' });
    await page.keyboard.press('Enter');
    await expect(popover.locator('.passwork-selected')).toHaveText('Jenkins');
    await expect(popover.getByLabel('Field', { exact: true })).toHaveValue('Пароль');
    await popover.getByRole('button', { name: 'Логин' }).click();
    await expect(popover.locator('.secret-popover-yaml')).toContainText('field: login');
    await popover.getByRole('button', { name: 'Пароль' }).click();
    await expect(popover.locator('.secret-popover-yaml')).toContainText('field: password');
    await expect(popover.locator('.secret-popover-yaml')).toContainText(path);
    await expect(popover.locator('.secret-popover-yaml')).not.toContainText('Jenkins');
    await popover.getByRole('button', { name: 'Test', exact: true }).click();
    await expect(popover.getByRole('status')).toContainText('15 characters');
    await expect(popover.getByRole('group', { name: 'Suggested fields' }).getByRole('button')).toHaveText(['API_KEY', 'Логин', 'Пароль']);
    await shot('link');
    await reviewShot(popover, { path: join(process.env.KURLO_E2E_ARTIFACT_DIR ?? tmpdir(), `dialog-${theme}.png`), animations: 'disabled' });
    await popover.getByRole('button', { name: 'Link', exact: true }).click();
    await expect(page.locator('.environment-editor-card .secret-chip')).toHaveCount(2);
    if (reviewShots) await expect(page.locator('.env-save-indicator')).toHaveCount(0);
    await expect(page.locator('.secret-chip-path')).toHaveText(['Jenkins#Логин', 'Jenkins#Пароль']);
    const saved = await page.evaluate(() => window.__kurloE2E.savedStores.at(-1)?.environments[0]?.values.find(row => row.key === 'jenkinsPassword'));
    expect(saved?.secretRef).toEqual({ provider: 'passwork', path, field: 'password' });
    expect(saved?.value).toBe('');
    expect(JSON.stringify(saved)).not.toContain('Jenkins');
    const handle = page.getByRole('button', { name: 'Resize Value column' });
    const valueWidth = () => page.locator('.env-kv-head .env-column').nth(2).evaluate(node => node.getBoundingClientRect().width);
    const before = await valueWidth();
    await handle.hover();
    await page.mouse.down();
    const box = (await handle.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2 + 88, box.y + box.height / 2, { steps: 6 });
    await page.mouse.up();
    await expect.poll(valueWidth).toBeCloseTo(before + 88, 0);
    await shot('variables');
    await reviewShot(page.locator('.environment-editor-card'), { path: join(process.env.KURLO_E2E_ARTIFACT_DIR ?? tmpdir(), `table-${theme}.png`), animations: 'disabled' });
    await handle.press('Home');
    await expect.poll(valueWidth).toBe(120);
    const labels = page.locator('.secret-chip-path > span:last-child');
    await expect(labels).toHaveText(['#Логин', '#Пароль']);
    await expectNoOverflow(labels);
    await handle.press('Enter');
    await expect.poll(valueWidth).toBeCloseTo(before, 0);
  });
}

test('resizes environment columns together with inherited rows and remembers them across reloads', async ({ page }) => {
  await installKurloBridge(page, '', 'browser/e2e', false, {
    environments: [
      { id: 'base', workspaceId: 'workspace-e2e', name: 'Base', values: [{ id: 1, key: 'host', value: 'localhost', enabled: true }] },
      { id: 'dev', workspaceId: 'workspace-e2e', name: 'Development', parentId: 'base', values: [{ id: 2, key: 'region', value: 'local', enabled: true }] },
    ],
    activeEnvironmentId: 'dev',
  }, { preserveStorage: true });
  const open = async () => {
    await page.getByRole('button', { name: 'Environments', exact: true }).click();
    await page.locator('.environment-item-main').filter({ hasText: 'Development' }).click();
    await expect(page.getByTestId('environment-inherited-row')).toBeVisible();
  };
  await page.goto('/');
  await open();
  const widths = () => page.locator('.env-kv-head .env-column').evaluateAll(nodes => nodes.map(n => Math.round(n.getBoundingClientRect().width)));
  const original = await widths();
  const handles = page.locator('.environment-editor-card .kv-col-resizer');
  await expect(handles).toHaveCount(3);
  for (let index = 0; index < 3; index++) {
    const before = await widths();
    await handles.nth(index).press('ArrowRight');
    await expect.poll(async () => (await widths())[index]).toBe(before[index] + 8);
  }
  const aligned = async () => {
    const templates = await page.locator('.env-kv-head, .env-kv-row, .env-column-resizers').evaluateAll(rows => rows.map(row => getComputedStyle(row).gridTemplateColumns));
    expect(new Set(templates).size).toBe(1);
    const height = await page.locator('.environment-editor-card').evaluate(node => node.clientHeight);
    expect(await handles.evaluateAll(nodes => nodes.map(node => node.clientHeight))).toEqual([height, height, height]);
  };
  await aligned();
  const changed = await widths();
  await page.reload();
  await open();
  await expect.poll(widths).toEqual(changed);
  const reset = page.getByRole('button', { name: 'Reset column widths' });
  await expect(reset).toBeVisible();
  await handles.nth(1).dblclick();
  await expect.poll(widths).toEqual(original);
  await expect(reset).toHaveCount(0);
  await handles.last().press('End');
  await expect.poll(async () => (await widths())[3]).toBe(104);
  await handles.first().press('Home');
  await expect.poll(async () => (await widths())[0]).toBe(104);
  await aligned();
  await page.setViewportSize({ width: 1120, height: 680 });
  const zoomIn = await page.locator('html').getAttribute('data-platform') === 'darwin' ? 'Meta+=' : 'Control+=';
  await page.keyboard.press(zoomIn);
  await page.keyboard.press(zoomIn);
  await expect(page.locator('html')).toHaveCSS('font-size', '20px');
  await aligned();
  await expect(page.getByRole('button', { name: /Override host/ })).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Remove variable' }).first()).toBeInViewport();
  await reset.click();
  await expect(reset).toHaveCount(0);
  await expect(page.locator('.env-save-indicator')).toHaveCount(0);
});

async function openPassworkLink(page: Page, trusted = true) {
  await installKurloBridge(page, '', 'browser/e2e', false, {
    environments: [{ id: 'dev', workspaceId: 'workspace-e2e', name: 'Development', values: [{ id: 1, key: 'secret', value: '', enabled: true }] }],
    activeEnvironmentId: 'dev',
  });
  await installSecretProviderBridge(page, {
    providers: [{
      id: 'passwork', type: 'passwork', name: 'Engineering',
      config: { address: 'https://vault.example.test', auth: { method: 'token-master-key' } },
      trusted, savedCredentials: ['passworkToken', 'passworkRefreshToken', 'passworkMasterKey'], fieldLanguage: 'ru',
      passworkItems: [{ path, name: 'Jenkins for ' + 'Engineering'.repeat(6), detail: 'Teams / Production' }],
    }, { id: 'env', type: 'env', name: 'Local', trusted: true }],
    secrets: { [`passwork:${path}`]: { login: 'example', password: 'pass', 'Пароль': 'custom-value', API_KEY: 'demo' } },
  });
  await openSecretTestWindow(page, 'dark', 125);
  await page.getByRole('button', { name: 'Environments', exact: true }).click();
  await page.locator('.environment-item-main').filter({ hasText: 'Development' }).click();
  await page.getByRole('button', { name: 'Link secret to a secret manager' }).click();
  return page.getByRole('dialog', { name: 'Link secret' });
}

test('Passwork keeps a custom field called Пароль distinct and supports direct ID entry', async ({ page }) => {
  const dialog = await openPassworkLink(page);
  const query = dialog.getByLabel('Item name', { exact: true });
  await query.fill('https://vault.example.test/recent/p/123');
  await expect(dialog.getByRole('button', { name: 'Search', exact: true })).toBeDisabled();
  await query.fill('unknown');
  await query.press('Enter');
  await expect(dialog.getByRole('status')).toContainText('No items found');
  await query.fill('Jenkins');
  await query.press('Enter');
  await expect(dialog.locator('.passwork-match')).toBeVisible();
  await expectNoOverflow(dialog.locator('.secret-popover-body, .secret-browser, .passwork-match'));
  await dialog.locator('.passwork-match').press('Escape');
  await dialog.getByLabel('Item ID', { exact: true }).fill(path);
  const field = dialog.getByLabel('Field', { exact: true });
  await field.fill('Логин');
  const yaml = dialog.locator('.secret-popover-yaml');
  await expect(yaml).toContainText('field: login');
  const check = dialog.getByRole('button', { name: 'Test', exact: true });
  await check.click();
  await expect(dialog.locator('.passwork-selected')).toContainText('Jenkins');
  await expectNoOverflow(dialog.locator('.secret-popover-body, .passwork-selected, .secret-popover-foot'));
  await dialog.getByRole('button', { name: 'Пароль', exact: true }).click();
  await expect(yaml).toContainText('field: password');
  await check.click();
  await expect(dialog.getByRole('status')).toContainText('4 characters');
  await dialog.getByRole('button', { name: 'Пароль (custom)' }).click();
  await expect(yaml).toContainText('field: "Пароль"');
  await check.click();
  await expect(dialog.getByRole('status')).toContainText('12 characters');
  await dialog.getByRole('button', { name: 'Link', exact: true }).click();
  const linked = page.getByRole('button', { name: /Jenkins.*#Пароль \(custom\)/ });
  await expect(linked).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.savedStores.at(-1)?.environments[0]?.values[0].secretRef?.field)).toBe('Пароль');
  await linked.click();
  await expect(yaml).toContainText('field: "Пароль"');
  await dialog.getByRole('button', { name: 'Change', exact: true }).click();
  await expect(query).toBeFocused();
  await expect(dialog.getByRole('button', { name: 'Update' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Enter ID' }).click();
  await expect(dialog.getByLabel('Item ID', { exact: true })).toHaveValue(path);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Secret providers', exact: true }).click();
  await page.locator('.secret-provider-open').filter({ hasText: 'Engineering' }).click();
  await page.getByRole('button', { name: 'Remove refresh token' }).click();
  await expect(page.getByLabel('Refresh token', { exact: true })).toHaveAttribute('placeholder', 'Paste value');
  expect(await page.evaluate(() => window.__kurloSecrets.providers[0].savedCredentials)).toEqual(['passworkToken', 'passworkMasterKey']);
});

test('Passwork ignores a late name search after edits and provider changes', async ({ page }) => {
  const dialog = await openPassworkLink(page);
  await page.evaluate(() => {
    const responses: Array<(value: unknown) => void> = [];
    Object.assign(window.go!.api!.App!, {
      BrowseSecretProvider: () => new Promise(resolve => responses.push(resolve)),
    });
    Object.assign(window, {
      finishPassworkSearch: () => responses.shift()?.({ ok: true, entries: [{ path: 'old', name: 'Stale item' }] }),
    });
  });
  const reply = () => page.evaluate(() => (window as unknown as { finishPassworkSearch: () => void }).finishPassworkSearch());
  const query = dialog.getByLabel('Item name', { exact: true });
  await query.fill('Jenkins');
  await dialog.getByRole('button', { name: 'Search', exact: true }).click();
  await query.fill('Service');
  await reply();
  await expect(dialog.getByText('Stale item')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Search', exact: true }).click();
  await dialog.getByRole('button', { name: /^Secret provider:/ }).click();
  await dialog.getByRole('option', { name: /Local/ }).click();
  await reply();
  await expect(dialog.getByText('Stale item')).toHaveCount(0);
  await expect(dialog.getByLabel('Field', { exact: true })).toHaveValue('');
  await expect(dialog.locator('.secret-popover-yaml')).not.toContainText('password');
});

test('an untrusted Passwork connection allows offline references without searching or testing', async ({ page }) => {
  const dialog = await openPassworkLink(page, false);
  await expect(dialog.getByRole('button', { name: 'Find by name' })).toHaveCount(0);
  await expect(dialog.getByLabel('Item name', { exact: true })).toHaveCount(0);
  await dialog.getByLabel('Item ID', { exact: true }).fill(path);
  await expect(dialog.getByRole('button', { name: 'Test', exact: true })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Link', exact: true }).click();
  await expect(page.locator('.secret-chip-untrusted')).toContainText(path);
  expect(await page.evaluate(() => window.__kurloSecrets.calls.filter(call => call.includes(':passwork')))).toEqual([]);
});

test('Passwork can link search results by ID without reading the item', async ({ page }) => {
  await installKurloBridge(page, '', 'browser/e2e', false, {
    environments: [{ id: 'dev', workspaceId: 'workspace-e2e', name: 'Staging', values: [{ id: 1, key: 'apiToken', value: '', enabled: true }] }],
    activeEnvironmentId: 'dev',
  });
  await installSecretProviderBridge(page, {
    providers: [{
      id: 'passwork', type: 'passwork', name: 'Payments',
      config: { address: 'https://vault.example.test', auth: { method: 'token' } },
      trusted: true, savedCredentials: ['passworkToken'], fieldLanguage: 'en',
      passworkItems: [
        { path: '62f93cd168505072f91f256b', name: 'Orders API', detail: 'Payments / Production' },
        { path, name: 'Orders API', detail: 'Payments / Staging' },
      ],
    }],
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Environments', exact: true }).click();
  await page.locator('.environment-item-main').filter({ hasText: 'Staging' }).click();
  await page.getByRole('button', { name: 'Link apiToken to a secret manager' }).click();
  const dialog = page.getByRole('dialog', { name: 'Link apiToken' });
  await dialog.getByLabel('Item name').fill('Orders');
  await dialog.getByRole('button', { name: 'Search', exact: true }).click();
  const staging = dialog.getByRole('button', { name: /Orders API.*Staging/ });
  await expect(staging).toBeVisible();
  await staging.hover();
  await captureDocsScreenshot(page, 'passwork-item-search', dialog);
  await staging.click();
  await expect(dialog.getByLabel('Field', { exact: true })).toHaveValue('password');
  await dialog.getByRole('button', { name: 'Link', exact: true }).click();
  await expect(page.locator('.secret-chip-path')).toHaveText('Orders API#password');
  const calls = await page.evaluate(() => window.__kurloSecrets.calls);
  expect(calls.filter(call => call.includes(':passwork'))).toEqual(['browse:passwork:Orders']);
  const ref = await page.evaluate(() => window.__kurloE2E.savedStores.at(-1)?.environments[0]?.values[0].secretRef);
  expect(ref).toEqual({ provider: 'passwork', path, field: 'password' });
});

test('Passwork names and field labels remain readable in the editor, inherited rows and the matrix', async ({ page, browserName }) => {
  const values = ['password', 'login'].map((field, index) => ({
    id: index + 1, key: index ? 'serviceLogin' : 'servicePassword', value: '', secret: true, enabled: true,
    secretRef: { provider: 'passwork', path: `item-${index}`, field },
  }));
  await installKurloBridge(page, '', 'browser/e2e', false, {
    environments: [
      { id: 'base', workspaceId: 'workspace-e2e', name: 'Base', values },
      { id: 'dev', workspaceId: 'workspace-e2e', name: 'Development', parentId: 'base', values: [] },
    ],
    activeEnvironmentId: 'base',
  });
  await installSecretProviderBridge(page, { providers: [{
    id: 'passwork', type: 'passwork', name: 'Engineering',
    config: { address: 'https://vault.example.test', auth: { method: 'token' } },
    trusted: true, savedCredentials: ['passworkToken'], fieldLanguage: 'ru',
    itemNames: { 'item-0': 'CI', 'item-1': 'Jenkins' },
  }] });
  await page.goto('/');
  await page.getByRole('button', { name: 'Environments', exact: true }).click();
  await page.getByRole('button', { name: /^Base In use/ }).click();
  const labels = ['CI#Пароль', 'Jenkins#Логин'];
  await expect(page.locator('.secret-chip-path')).toHaveText(labels);
  await expectNoOverflow(page.locator('.secret-chip-provider, .secret-chip-path > span'));
  await reviewShot(page.locator('.environment-editor-card'), { path: join(process.env.KURLO_E2E_ARTIFACT_DIR ?? tmpdir(), `passwork-short-${browserName}.png`), animations: 'disabled' });
  await page.locator('.environment-item-main').filter({ hasText: 'Development' }).click();
  await expect(page.locator('.env-inherited-row .secret-chip-path')).toHaveText(labels);
  await expectNoOverflow(page.locator('.env-inherited-row .secret-chip-path > span'));
  await page.getByRole('radio', { name: 'Matrix' }).click();
  await expect(page.locator('.env-matrix-linked .secret-chip-path')).toHaveText(labels);
  await expect(page.locator('.env-matrix-inherited-value')).toHaveText(labels.map(item => 'passwork · ' + item));
  await reviewShot(page, { path: join(process.env.KURLO_E2E_ARTIFACT_DIR ?? tmpdir(), `passwork-matrix-${browserName}.png`), animations: 'disabled' });
  await page.getByRole('button', { name: /Linked to passwork · CI#Пароль/ }).click();
  await expect(page.locator('.passwork-selected')).toHaveText('CI');
  await expect(page.locator('.secret-popover-yaml')).toContainText('path: item-0');
  expect(await page.evaluate(() => window.__kurloSecrets.calls.filter(call => call.includes(':passwork')))).toEqual([]);
});
