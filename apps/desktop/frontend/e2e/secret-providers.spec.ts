import { chooseRequestType } from './support/actions';
import { reviewShot } from './support/reviewShot';
import { installKurloBridge, type E2EWindow } from './support/bridge';
import { captureDocsScreenshot } from './support/screenshots';
import { expectNoOverflow, expectUnobstructed, installSecretProviderBridge, openSecretTestWindow } from './support/secretProviders';
import { expect, test, type Page } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const shot = (page: Page, name: string) => reviewShot(page, { path: join(process.env.KURLO_E2E_ARTIFACT_DIR ?? tmpdir(), `${name}.png`), animations: 'disabled' });

async function openProdEnvironment(page: Page, values: Array<{ id: number; key: string; value: string; enabled: boolean }> = [{ id: 1, key: 'apiToken', value: '', enabled: true }]) {
  await installKurloBridge(page, '', 'browser/e2e', false, {
    environments: [{ id: 'env-prod', workspaceId: 'workspace-e2e', name: 'Prod', values }],
    activeEnvironmentId: 'env-prod',
  });
  await installSecretProviderBridge(page, { providers: [vaultProvider], secrets: { 'vault-prod:secret/data/exists': { token: 'demo-value' } } });
  await page.goto('/');
  await page.getByRole('button', { name: 'Environments', exact: true }).click();
  await page.locator('.environment-item-main').filter({ hasText: 'Prod' }).click();
}

async function installDeferredSecretCalls(page: Page) {
  await page.evaluate(() => {
    const tests: Array<{ workspaceId: string; ref: { provider: string; path: string; field?: string; version?: string }; resolve: (value: unknown) => void; reject: (error: Error) => void }> = [];
    const reveals: Array<{ workspaceId: string; ref: { provider: string; path: string; field?: string; version?: string }; resolve: (value: unknown) => void; reject: (error: Error) => void }> = [];
    const loads: Array<{ workspaceId: string; source: { provider: string; path: string; version?: string }; resolve: (value: unknown) => void; reject: (error: Error) => void }> = [];
    const app = window.go!.api!.App!;
    Object.assign(app, {
      TestSecretRef: (workspaceId: string, ref: { provider: string; path: string; field?: string; version?: string }) => new Promise((resolve, reject) => tests.push({ workspaceId, ref, resolve, reject })),
      RevealSecretRef: (workspaceId: string, ref: { provider: string; path: string; field?: string; version?: string }) => new Promise((resolve, reject) => reveals.push({ workspaceId, ref, resolve, reject })),
      LoadSecretImportKeys: (workspaceId: string, source: { provider: string; path: string; version?: string }) => new Promise((resolve, reject) => loads.push({ workspaceId, source, resolve, reject })),
    });
    (window as unknown as { __secretAsyncAudit: Record<string, unknown> }).__secretAsyncAudit = {
      tests: () => tests.map(({ workspaceId, ref }) => ({ workspaceId, ref })),
      reveals: () => reveals.map(({ workspaceId, ref }) => ({ workspaceId, ref })),
      loads: () => loads.map(({ workspaceId, source }) => ({ workspaceId, source })),
      resolveTest: (index: number, value: unknown) => tests[index]?.resolve(value),
      rejectTest: (index: number, message: string) => tests[index]?.reject(new Error(message)),
      resolveReveal: (index: number, value: unknown) => reveals[index]?.resolve(value),
      resolveLoad: (index: number, value: unknown) => loads[index]?.resolve(value),
      rejectLoad: (index: number, message: string) => loads[index]?.reject(new Error(message)),
    };
  });
}

async function openSecretProviders(page: Page) {
  await page.getByRole('button', { name: 'Environments', exact: true }).click();
  await page.getByRole('button', { name: 'Secret providers', exact: true }).click();
}

const vaultProvider = { id: 'vault-prod', type: 'vault', name: 'Vault prod', config: { address: 'https://vault.example.com', auth: { method: 'token' } }, trusted: true };

test.describe('secret providers', () => {
  test('shows one Add provider button and no Refresh on an empty page', async ({ page }) => {
    await installKurloBridge(page);
    await installSecretProviderBridge(page);
    await page.goto('/');
    await openSecretProviders(page);
    const main = page.locator('.secret-provider-page, main').filter({ has: page.getByRole('heading', { name: 'Secret providers' }) }).first();
    await expect(page.getByRole('heading', { name: 'No secret providers yet' }).or(page.getByText('No secret providers yet'))).toBeVisible();
    await expect(main.getByRole('button', { name: 'Add provider' })).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Refresh secrets' })).toHaveCount(0);
    await shot(page, 'secret-providers-empty');
  });

  test('fades the provider list where more types are hidden in a short window', async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 600 });
    await installKurloBridge(page);
    await installSecretProviderBridge(page);
    await page.goto('/');
    await openSecretProviders(page);
    await page.getByRole('button', { name: 'Add provider' }).first().click();
    const grid = page.getByRole('dialog', { name: 'Add a secret provider' }).locator('.secret-type-grid');
    await expect(grid).toHaveClass(/more-below/);
    await expect(grid).not.toHaveClass(/more-above/);
    await grid.evaluate(element => { element.scrollTop = element.scrollHeight; });
    await expect(grid).toHaveClass(/more-above/);
    await expect(grid).not.toHaveClass(/more-below/);
  });

  test('validates the new provider form before saving', async ({ page }) => {
    await installKurloBridge(page);
    await installSecretProviderBridge(page, { providers: [vaultProvider] });
    await page.goto('/');
    await openSecretProviders(page);
    await expect(page.getByRole('button', { name: 'Refresh secrets' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add provider' })).toHaveCount(1);
    await page.getByRole('button', { name: 'Add provider' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add a secret provider' });
    await dialog.getByRole('radio', { name: /HashiCorp Vault/ }).click();
    await dialog.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('heading', { name: /New .*Vault/ })).toBeVisible();

    const id = page.locator('#secret-provider-id');
    const address = page.locator('#secret-provider-address');
    await expect(address).not.toHaveAttribute('aria-invalid', 'true');
    await page.locator('.secret-page-head').getByRole('button', { name: 'Save', exact: true }).click();
    await expect(address).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#secret-provider-address-error')).toHaveText('Enter the Vault address.');
    await expect(address).toBeFocused();
    await shot(page, 'secret-provider-form-required');

    await id.fill('vault-prod');
    await expect(page.locator('#secret-provider-id-error')).toHaveText('Another provider already uses this ID.');
    await id.fill('Vault Staging');
    await expect(page.locator('#secret-provider-id-error')).toContainText('lowercase');
    await id.fill('vault-staging');
    await expect(page.locator('#secret-provider-id-error')).toHaveCount(0);

    await address.fill('vault.example.com');
    await expect(page.locator('#secret-provider-address-error')).toHaveText('Start with https:// or http://.');
    await address.fill('https://root:pw@vault.example.com');
    await expect(page.locator('#secret-provider-address-error')).toContainText('Remove the user name and password');
    await address.fill('https://vault-staging.example.com:8200');
    await expect(page.locator('#secret-provider-address-error')).toHaveCount(0);

    await page.getByRole('radio', { name: 'AppRole' }).click();
    await expect(page.locator('#secret-provider-role-error')).toHaveText('Enter the role ID.');
    await page.locator('#secret-provider-role').fill('role 1');
    await expect(page.locator('#secret-provider-role-error')).toHaveText('Remove the spaces.');
    await page.locator('#secret-provider-role').fill('3f1c-role');
    await page.locator('#secret-provider-mount').fill('team a/approle');
    await page.locator('#secret-provider-mount').blur();
    await expect(page.locator('#secret-provider-mount-error')).toContainText('path like approle');
    await page.locator('#secret-provider-mount').fill('team-a/approle');

    const timeout = page.locator('#secret-provider-timeout');
    await timeout.fill('soon');
    await timeout.blur();
    await expect(page.locator('#secret-provider-timeout-error')).toHaveText('Use a duration like 10s or 1m.');
    await timeout.fill('2h');
    await expect(page.locator('#secret-provider-timeout-error')).toHaveText('Use 1s to 10m.');
    await page.locator('#secret-provider-timeout-error').scrollIntoViewIfNeeded();
    await shot(page, 'secret-provider-form-errors');
    await timeout.fill('30s');
    await expect(page.locator('.secret-field-error')).toHaveCount(0);

    await page.locator('.secret-page-head').getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => page.evaluate(() => window.__kurloSecrets.calls.find(call => call.startsWith('save:')))).toBeTruthy();
    const saved = JSON.parse((await page.evaluate(() => window.__kurloSecrets.calls.find(call => call.startsWith('save:'))))!.slice(5));
    expect(saved).toMatchObject({ id: 'vault-staging', type: 'vault', address: 'https://vault-staging.example.com:8200', timeout: '30s', auth: { method: 'approle', roleId: '3f1c-role', mount: 'team-a/approle' } });
    await expect(page.getByRole('heading', { name: /vault-staging/ })).toBeVisible();
  });

  test('checks type specific fields of cloud providers', async ({ page }) => {
    await installKurloBridge(page);
    await installSecretProviderBridge(page);
    await page.goto('/');
    await openSecretProviders(page);
    await page.locator('.secret-empty').getByRole('button', { name: 'Add provider' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add a secret provider' });
    await dialog.getByRole('radio', { name: /Azure Key Vault/ }).click();
    await dialog.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('radio', { name: 'Client secret' }).click();
    await page.locator('.secret-page-head').getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.locator('#secret-provider-address-error')).toHaveText('Enter the vault URL.');
    await expect(page.locator('#secret-provider-tenant-error')).toHaveText('Enter the tenant ID.');
    await expect(page.locator('#secret-provider-client-error')).toHaveText('Enter the application (client) ID.');
    await page.locator('#secret-provider-address').fill('https://team.vault.azure.net');
    await page.locator('#secret-provider-tenant').fill('contoso.onmicrosoft.com');
    await page.locator('#secret-provider-client').fill('my-app');
    await expect(page.locator('#secret-provider-client-error')).toContainText('00000000-0000-0000-0000-000000000000');
    await page.locator('#secret-provider-client').fill('0b8e2f7a-0c5d-4b8e-9a3f-1f2e3d4c5b6a');
    await expect(page.locator('.secret-field-error')).toHaveCount(0);
    await page.locator('.secret-page-head').getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => page.evaluate(() => window.__kurloSecrets.providers.map(provider => provider.id))).toEqual(['azure']);

    await page.getByRole('button', { name: 'Add secret provider' }).click();
    await dialog.getByRole('radio', { name: /AWS Secrets Manager/ }).click();
    await dialog.getByRole('button', { name: 'Continue' }).click();
    await page.locator('#secret-provider-region').fill('Frankfurt');
    await page.locator('#secret-provider-region').blur();
    await expect(page.locator('#secret-provider-region-error')).toHaveText('Use an AWS region like eu-central-1.');
    await page.locator('#secret-provider-region').fill('eu-central-1');
    await page.locator('#secret-provider-endpoint').fill('localhost:4566');
    await page.locator('#secret-provider-endpoint').blur();
    await expect(page.locator('#secret-provider-endpoint-error')).toHaveText('Start with https:// or http://.');
    await page.locator('#secret-provider-endpoint').fill('http://localhost:4566');
    await expect(page.locator('.secret-field-error')).toHaveCount(0);
  });

  test('refuses malformed credentials and saves a valid one', async ({ page }) => {
    await installKurloBridge(page);
    await installSecretProviderBridge(page, { providers: [vaultProvider] });
    await page.goto('/');
    await openSecretProviders(page);
    await page.locator('.secret-provider-open').filter({ hasText: 'Vault prod' }).click();
    const token = page.locator('#secret-credential-token');
    const row = page.locator('.settings-row').filter({ has: token });
    await token.fill('hvs abc');
    await expect(page.locator('#secret-credential-token-error')).toHaveText('Remove the spaces and line breaks.');
    await expect(row.getByRole('button', { name: 'Save' })).toBeDisabled();
    await token.fill('hvs.CAESIJ');
    await expect(page.locator('#secret-credential-token-error')).toHaveCount(0);
    await row.getByRole('button', { name: 'Save' }).click();
    await expect.poll(() => page.evaluate(() => window.__kurloSecrets.calls)).toContain('credential:vault-prod:token:10');
    await expect(row).toContainText('Saved on this device, encrypted.');
  });

  test('tests the connection, revokes and restores trust, and deletes a provider', async ({ page }) => {
    await installKurloBridge(page);
    await installSecretProviderBridge(page, { providers: [vaultProvider, { id: 'git-vault', type: 'vault', name: 'From Git', config: { address: 'https://vault.other.example.com', auth: { method: 'token' } } }] });
    await page.goto('/');
    await openSecretProviders(page);
    const gitRow = page.locator('.secret-provider-row').filter({ hasText: 'From Git' });
    await gitRow.getByRole('button', { name: 'Review' }).click();
    const trust = page.getByRole('dialog', { name: /Trust .From Git. on this device/ });
    await expect(trust).toContainText('vault.other.example.com');
    await trust.getByRole('button', { name: 'Trust on this device' }).click();
    await expect.poll(() => page.evaluate(() => window.__kurloSecrets.calls)).toContain('trust:git-vault');
    await expect(gitRow.getByRole('button', { name: 'Review' })).toHaveCount(0);

    await page.locator('.secret-provider-open').filter({ hasText: 'Vault prod' }).click();
    await page.getByRole('button', { name: 'Test connection' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Connected.' })).toContainText('payments-read');
    await page.getByRole('button', { name: 'Revoke trust' }).click();
    await expect(page.getByRole('button', { name: 'Review and trust' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Test connection' })).toBeDisabled();

    await expect(page.getByText('Delete provider', { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'More provider actions' }).click();
    await page.getByRole('menuitem', { name: 'Delete provider' }).click();
    const confirm = page.getByRole('dialog', { name: /Delete .Vault prod./ });
    await expect(confirm).toContainText('forgets its credentials on this device');
    await shot(page, 'secret-provider-delete-confirm');
    await confirm.getByRole('button', { name: 'Delete provider' }).click();
    await expect.poll(() => page.evaluate(() => window.__kurloSecrets.providers.map(provider => provider.id))).toEqual(['git-vault']);
    const toast = page.getByRole('status').filter({ hasText: 'Provider deleted' });
    await expect(toast).toBeVisible();
    const box = await toast.boundingBox();
    const viewport = page.viewportSize()!;
    expect(box!.y + box!.height).toBeGreaterThan(viewport.height - 80);
    await page.getByRole('button', { name: 'Clear cache' }).click();
    await expect(page.getByText('Secret cache cleared · 3 values')).toBeVisible();
  });

  test('connects a KeePassXC provider with the Connect button', async ({ page }) => {
    await installKurloBridge(page);
    await installSecretProviderBridge(page, { secrets: { 'keepassxc:https://api.example.com': { password: 's3cret', username: 'ci-bot' } } });
    await page.goto('/');
    await openSecretProviders(page);
    await page.getByRole('button', { name: 'Add provider' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Add a secret provider' });
    await dialog.getByRole('radio', { name: /KeePassXC/ }).click();
    await dialog.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('heading', { name: /New .*KeePassXC/ })).toBeVisible();
    await expect(page.locator('#secret-provider-address')).toHaveCount(0);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Not connected.')).toBeVisible();

    const connect = page.getByRole('button', { name: 'Connect to KeePassXC' });
    await expect(page.getByText('Open KeePassXC, unlock the database and turn on Browser Integration.', { exact: false })).toBeVisible();
    await connect.click();
    await expect(page.getByRole('button', { name: 'Connect again' })).toBeVisible();
    await expect(page.getByText('Connected to KeePassXC 2.7.10 as kurlo laptop')).toBeVisible();
    expect(await page.evaluate(() => window.__kurloSecrets.calls)).toEqual(expect.arrayContaining(['connect:keepassxc', 'test:keepassxc']));
    await shot(page, 'secret-providers-keepassxc');
  });

  test('groups a long list of linked variables by environment', async ({ page }) => {
    const linked = (count: number, prefix: string) => Array.from({ length: count }, (_, index) => ({ id: index + 1, key: `${prefix}Secret${index + 1}`, value: '', enabled: true, secret: true, secretRef: { provider: 'vault-prod', path: `secret/data/${prefix}/${index + 1}`, field: 'value' } }));
    await installKurloBridge(page, '', 'browser/e2e', undefined, {
      environments: [
        { id: 'env-dev', workspaceId: 'workspace-e2e', name: 'Dev', values: linked(3, 'dev') },
        { id: 'env-prod', workspaceId: 'workspace-e2e', name: 'Prod', values: linked(25, 'prod') },
      ],
    });
    await installSecretProviderBridge(page, { providers: [{ ...vaultProvider, savedCredentials: ['token'] }] });
    await page.goto('/');
    await openSecretProviders(page);
    await page.getByRole('button', { name: /Vault prod/ }).first().click();
    await expect(page.getByRole('heading', { name: 'Used by 28 variables in 2 environments' })).toBeVisible();
    await expect(page.getByText('Saved credentials')).toBeVisible();
    await expect(page.locator('.settings-row-desc').filter({ hasText: /^Token$/ })).toBeVisible();
    const rows = page.locator('.secret-usage-row');
    await expect(rows).toHaveCount(0);
    const groups = page.locator('.secret-usage-group');
    const prod = groups.filter({ hasText: 'Prod' });
    await expect(prod).toHaveAttribute('aria-expanded', 'false');
    await prod.click();
    await expect(prod).toHaveAttribute('aria-expanded', 'true');
    await expect(rows).toHaveCount(20);
    await page.getByRole('heading', { name: 'Used by 28 variables in 2 environments' }).evaluate(element => element.scrollIntoView({ block: 'start' }));
    await shot(page, 'secret-providers-usage-groups');
    await page.getByRole('button', { name: 'Show all 25' }).click();
    await expect(rows).toHaveCount(25);
    await expect(groups.filter({ hasText: 'Dev' })).toContainText('3 variables');
    await groups.filter({ hasText: 'Dev' }).click();
    await expect(rows).toHaveCount(28);
    await prod.click();
    await expect(rows).toHaveCount(3);
  });

  test('links an environment variable to a secret through Browse', async ({ page }) => {
    await installKurloBridge(page, '', 'browser/e2e', false, {
      environments: [{ id: 'env-prod', workspaceId: 'workspace-e2e', name: 'Prod', values: [{ id: 1, key: 'apiToken', value: '', enabled: true }] }],
      activeEnvironmentId: 'env-prod',
    });
    await installSecretProviderBridge(page, {
      providers: [vaultProvider],
      secrets: { 'vault-prod:secret/data/payments/api': { token: 's3cr3t-token', user: 'svc' }, 'vault-prod:secret/data/billing': { key: 'x' } },
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Environments', exact: true }).click();
    await page.locator('.environment-item-main').filter({ hasText: 'Prod' }).click();
    await page.getByRole('button', { name: 'Link apiToken to a secret manager' }).click();
    const popover = page.getByRole('dialog', { name: 'Link apiToken' });
    await popover.getByRole('button', { name: 'Browse the secrets of this provider' }).click();
    const browser = popover.getByRole('group', { name: 'Browse secrets' });
    for (const name of ['secret/', 'data/', 'payments/', 'api']) await browser.getByRole('button', { name, exact: true }).click();
    await expect(popover.locator('#secret-link-path')).toHaveValue('secret/data/payments/api');
    await popover.getByRole('textbox', { name: 'Field' }).fill('token');
    await popover.getByRole('button', { name: 'Test' }).click();
    await expect(popover).toContainText('12 characters');
    await shot(page, 'secret-link-popover');
    await popover.getByRole('button', { name: 'Link' }).click();
    await expect.poll(() => page.evaluate(() => {
      const store = window.__kurloE2E.store as { environments: Array<{ id: string; values: Array<{ key: string; secretRef?: unknown }> }> };
      return store.environments.find(environment => environment.id === 'env-prod')!.values.find(row => row.key === 'apiToken')?.secretRef;
    })).toEqual({ provider: 'vault-prod', path: 'secret/data/payments/api', field: 'token' });
  });

  test('imports every key of a secret into an environment', async ({ page }) => {
    await installKurloBridge(page, '', 'browser/e2e', false, {
      environments: [{ id: 'env-prod', workspaceId: 'workspace-e2e', name: 'Prod', values: [{ id: 1, key: 'baseUrl', value: 'https://api.example.com', enabled: true }] }],
      activeEnvironmentId: 'env-prod',
    });
    await installSecretProviderBridge(page, { providers: [vaultProvider], secrets: { 'vault-prod:secret/data/db': { username: 'app', password: 'pw' } } });
    await page.goto('/');
    await page.getByRole('button', { name: 'Environments', exact: true }).click();
    await page.locator('.environment-item-main').filter({ hasText: 'Prod' }).click();
    await page.getByRole('region', { name: 'Imported from secret managers' }).getByRole('button', { name: 'Add source' }).click();
    const popover = page.getByRole('dialog', { name: 'Import from a secret' });
    await popover.getByRole('textbox').first().fill('secret/data/db');
    await popover.getByRole('button', { name: 'Load keys' }).click();
    await expect(popover).toContainText('username');
    await expect(popover).toContainText('password');
    await popover.getByRole('button', { name: 'Import' }).click();
    await expect.poll(() => page.evaluate(() => {
      const store = window.__kurloE2E.store as { environments: Array<{ id: string; secretSources?: unknown[] }> };
      return store.environments.find(environment => environment.id === 'env-prod')!.secretSources;
    })).toEqual([expect.objectContaining({ provider: 'vault-prod', path: 'secret/data/db' })]);
    await expect(page.getByRole('region', { name: 'Imported from secret managers' })).toContainText('secret/data/db');
  });

  test('binds overlapping secret checks to the latest reference and retries failures', async ({ page }) => {
    await openProdEnvironment(page);
    await installDeferredSecretCalls(page);
    await page.getByRole('button', { name: 'Link apiToken to a secret manager' }).click();
    const popover = page.getByRole('dialog', { name: 'Link apiToken' });
    const path = popover.locator('#secret-link-path');
    const testButton = popover.getByRole('button', { name: 'Test', exact: true });
    await path.fill('secret/data/first');
    await testButton.click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __secretAsyncAudit: { tests: () => unknown[] } }).__secretAsyncAudit.tests().length)).toBe(1);
    await path.fill('secret/data/second');
    await popover.getByRole('button', { name: 'Test', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __secretAsyncAudit: { tests: () => unknown[] } }).__secretAsyncAudit.tests().length)).toBe(2);
    await path.fill('secret/data/first');
    await popover.getByRole('button', { name: 'Test', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __secretAsyncAudit: { tests: () => unknown[] } }).__secretAsyncAudit.tests().length)).toBe(3);
    await page.evaluate(() => (window as unknown as { __secretAsyncAudit: { resolveTest: (index: number, value: unknown) => void } }).__secretAsyncAudit.resolveTest(2, { ok: true, length: 5, fields: ['token'], durationMs: 1 }));
    await expect(popover).toContainText('5 characters');
    await page.evaluate(() => (window as unknown as { __secretAsyncAudit: { resolveTest: (index: number, value: unknown) => void } }).__secretAsyncAudit.resolveTest(1, { ok: true, length: 99, fields: ['wrong'], durationMs: 1 }));
    await page.evaluate(() => (window as unknown as { __secretAsyncAudit: { rejectTest: (index: number, message: string) => void } }).__secretAsyncAudit.rejectTest(0, 'obsolete failure'));
    await expect(popover).toContainText('5 characters');
    await expect(popover).not.toContainText('99 characters');
    await expect(popover).not.toContainText('obsolete failure');
    await shot(page, 'secret-link-race-retest');

    await path.fill('secret/data/retry');
    await popover.getByRole('button', { name: 'Test', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __secretAsyncAudit: { tests: () => unknown[] } }).__secretAsyncAudit.tests().length)).toBe(4);
    await page.evaluate(() => (window as unknown as { __secretAsyncAudit: { rejectTest: (index: number, message: string) => void } }).__secretAsyncAudit.rejectTest(3, 'temporary provider failure'));
    await expect(popover).toContainText('temporary provider failure');
    await expect(popover.getByRole('button', { name: 'Test', exact: true })).toBeEnabled();
    await popover.getByRole('button', { name: 'Test', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __secretAsyncAudit: { tests: () => unknown[] } }).__secretAsyncAudit.tests().length)).toBe(5);
    await page.evaluate(() => (window as unknown as { __secretAsyncAudit: { resolveTest: (index: number, value: unknown) => void } }).__secretAsyncAudit.resolveTest(4, { ok: true, length: 9, fields: ['token'], durationMs: 1 }));
    await expect(popover).toContainText('9 characters');

    await popover.getByRole('button', { name: 'Reveal', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __secretAsyncAudit: { reveals: () => unknown[] } }).__secretAsyncAudit.reveals().length)).toBe(1);
    await popover.getByRole('button', { name: 'Test', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __secretAsyncAudit: { tests: () => unknown[] } }).__secretAsyncAudit.tests().length)).toBe(6);
    await popover.getByRole('button', { name: 'Close', exact: true }).click();
    await page.evaluate(() => (window as unknown as { __secretAsyncAudit: { resolveReveal: (index: number, value: unknown) => void } }).__secretAsyncAudit.resolveReveal(0, { value: 'stale revealed secret' }));
    await page.evaluate(() => (window as unknown as { __secretAsyncAudit: { resolveTest: (index: number, value: unknown) => void } }).__secretAsyncAudit.resolveTest(5, { ok: true, length: 77, fields: ['stale'], durationMs: 1 }));
    await page.getByRole('button', { name: 'Link apiToken to a secret manager' }).click();
    const reopened = page.getByRole('dialog', { name: 'Link apiToken' });
    await expect(reopened).not.toContainText('Fetched just now');
    await expect(reopened).not.toContainText('stale revealed secret');
    await reopened.locator('#secret-link-path').fill('secret/data/retry');
    await expect(reopened.getByRole('button', { name: 'Test', exact: true })).toBeEnabled();
  });

  test('binds overlapping imported-key loads to the latest source and retries failures', async ({ page }) => {
    await openProdEnvironment(page, [{ id: 1, key: 'baseUrl', value: 'https://api.example.com', enabled: true }]);
    await installDeferredSecretCalls(page);
    await page.getByRole('region', { name: 'Imported from secret managers' }).getByRole('button', { name: 'Add source' }).click();
    const popover = page.getByRole('dialog', { name: 'Import from a secret' });
    const path = popover.locator('#secret-source-path');
    await path.fill('secret/data/first');
    await popover.getByRole('button', { name: 'Load keys', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __secretAsyncAudit: { loads: () => unknown[] } }).__secretAsyncAudit.loads().length)).toBe(1);
    await path.fill('secret/data/second');
    await popover.getByRole('button', { name: 'Load keys', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __secretAsyncAudit: { loads: () => unknown[] } }).__secretAsyncAudit.loads().length)).toBe(2);
    await path.fill('secret/data/first');
    await popover.getByRole('button', { name: 'Load keys', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __secretAsyncAudit: { loads: () => unknown[] } }).__secretAsyncAudit.loads().length)).toBe(3);
    await page.evaluate(() => (window as unknown as { __secretAsyncAudit: { resolveLoad: (index: number, value: unknown) => void } }).__secretAsyncAudit.resolveLoad(2, { ok: true, keys: ['latest_key'], loadedAt: 3, durationMs: 1 }));
    await expect(popover).toContainText('latest_key');
    await page.evaluate(() => (window as unknown as { __secretAsyncAudit: { resolveLoad: (index: number, value: unknown) => void } }).__secretAsyncAudit.resolveLoad(1, { ok: true, keys: ['stale_key'], loadedAt: 2, durationMs: 1 }));
    await page.evaluate(() => (window as unknown as { __secretAsyncAudit: { rejectLoad: (index: number, message: string) => void } }).__secretAsyncAudit.rejectLoad(0, 'obsolete source failure'));
    await expect(popover).toContainText('latest_key');
    await expect(popover).not.toContainText('stale_key');
    await expect(popover).not.toContainText('obsolete source failure');
    await expect(popover.getByRole('button', { name: 'Import', exact: true })).toBeEnabled();
    await shot(page, 'secret-source-race-retest');

    await path.fill('secret/data/retry');
    await popover.getByRole('button', { name: 'Load keys', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __secretAsyncAudit: { loads: () => unknown[] } }).__secretAsyncAudit.loads().length)).toBe(4);
    await page.evaluate(() => (window as unknown as { __secretAsyncAudit: { rejectLoad: (index: number, message: string) => void } }).__secretAsyncAudit.rejectLoad(3, 'temporary provider failure'));
    await expect(popover).toContainText('temporary provider failure');
    await expect(popover.getByRole('button', { name: 'Load keys', exact: true })).toBeEnabled();
    await popover.getByRole('button', { name: 'Load keys', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __secretAsyncAudit: { loads: () => unknown[] } }).__secretAsyncAudit.loads().length)).toBe(5);
    await page.evaluate(() => (window as unknown as { __secretAsyncAudit: { resolveLoad: (index: number, value: unknown) => void } }).__secretAsyncAudit.resolveLoad(4, { ok: true, keys: ['retry_key'], loadedAt: 4, durationMs: 1 }));
    await expect(popover).toContainText('retry_key');

    await path.fill('secret/data/closed');
    await popover.getByRole('button', { name: 'Load keys', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __secretAsyncAudit: { loads: () => unknown[] } }).__secretAsyncAudit.loads().length)).toBe(6);
    await popover.getByRole('button', { name: 'Close', exact: true }).click();
    await page.evaluate(() => (window as unknown as { __secretAsyncAudit: { resolveLoad: (index: number, value: unknown) => void } }).__secretAsyncAudit.resolveLoad(5, { ok: true, keys: ['stale_after_close'], loadedAt: 5, durationMs: 1 }));
    await page.getByRole('region', { name: 'Imported from secret managers' }).getByRole('button', { name: 'Add source' }).click();
    const reopened = page.getByRole('dialog', { name: 'Import from a secret' });
    await expect(reopened).not.toContainText('stale_after_close');
    await reopened.locator('#secret-source-path').fill('secret/data/retry');
    await expect(reopened.getByRole('button', { name: 'Load keys', exact: true })).toBeEnabled();
  });

  test('does not carry a pending secret test across workspace switches or back', async ({ page }) => {
    await installKurloBridge(page, '', 'browser/e2e', false, {
      workspaces: [
        { id: 'workspace-e2e', name: 'E2E Workspace', filesystemName: 'E2E-Workspace' },
        { id: 'workspace-other', name: 'Other Workspace', filesystemName: 'Other-Workspace' },
      ],
      environments: [
        { id: 'env-prod', workspaceId: 'workspace-e2e', name: 'Prod', values: [{ id: 1, key: 'apiToken', value: '', enabled: true }] },
        { id: 'env-other', workspaceId: 'workspace-other', name: 'Other', values: [{ id: 2, key: 'apiToken', value: '', enabled: true }] },
      ],
      activeWorkspaceId: 'workspace-e2e',
      activeEnvironmentId: 'env-prod',
    });
    await installSecretProviderBridge(page, { providers: [vaultProvider] });
    await page.goto('/');
    await installDeferredSecretCalls(page);

    async function openLink(environment: string) {
      await page.getByRole('button', { name: 'Environments', exact: true }).click();
      await page.locator('.environment-item-main').filter({ hasText: environment }).click();
      await page.getByRole('button', { name: 'Link apiToken to a secret manager' }).click();
      return page.getByRole('dialog', { name: 'Link apiToken' });
    }

    const first = await openLink('Prod');
    await first.locator('#secret-link-path').fill('secret/data/first');
    await first.getByRole('button', { name: 'Test', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __secretAsyncAudit: { tests: () => Array<{ workspaceId: string }> } }).__secretAsyncAudit.tests().length)).toBe(1);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Workspace switcher' }).click();
    await page.locator('.workspace-menu-select').filter({ hasText: 'Other Workspace' }).click();

    const second = await openLink('Other');
    await second.locator('#secret-link-path').fill('secret/data/second');
    await second.getByRole('button', { name: 'Test', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __secretAsyncAudit: { tests: () => Array<{ workspaceId: string }> } }).__secretAsyncAudit.tests().length)).toBe(2);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Workspace switcher' }).click();
    await page.locator('.workspace-menu-select').filter({ hasText: 'E2E Workspace' }).click();

    const third = await openLink('Prod');
    await third.locator('#secret-link-path').fill('secret/data/first');
    await third.getByRole('button', { name: 'Test', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __secretAsyncAudit: { tests: () => Array<{ workspaceId: string }> } }).__secretAsyncAudit.tests().length)).toBe(3);
    const workspaces = await page.evaluate(() => (window as unknown as { __secretAsyncAudit: { tests: () => Array<{ workspaceId: string }> } }).__secretAsyncAudit.tests().map(call => call.workspaceId));
    expect(workspaces).toEqual(['workspace-e2e', 'workspace-other', 'workspace-e2e']);
    await page.evaluate(() => (window as unknown as { __secretAsyncAudit: { resolveTest: (index: number, value: unknown) => void } }).__secretAsyncAudit.resolveTest(0, { ok: true, length: 99, fields: ['old workspace'], durationMs: 1 }));
    await page.evaluate(() => (window as unknown as { __secretAsyncAudit: { resolveTest: (index: number, value: unknown) => void } }).__secretAsyncAudit.resolveTest(1, { ok: true, length: 88, fields: ['other workspace'], durationMs: 1 }));
    await expect(third).not.toContainText('Fetched just now');
    await page.evaluate(() => (window as unknown as { __secretAsyncAudit: { resolveTest: (index: number, value: unknown) => void } }).__secretAsyncAudit.resolveTest(2, { ok: true, length: 5, fields: ['current workspace'], durationMs: 1 }));
    await expect(third).toContainText('5 characters');
    await expect(third).not.toContainText('99 characters');
    await expect(third).not.toContainText('88 characters');
    await shot(page, 'secret-link-workspace-switch-retest');
  });

  test('exports saved credentials as a .env file for CI', async ({ page }) => {
    await installKurloBridge(page);
    await installSecretProviderBridge(page, { providers: [{ ...vaultProvider, savedCredentials: ['token'] }] });
    await page.goto('/');
    await openSecretProviders(page);
    await page.locator('.secret-provider-open').filter({ hasText: 'Vault prod' }).click();
    await page.getByRole('button', { name: 'More provider actions' }).click();
    await page.getByRole('menuitem', { name: 'Export for CI…' }).click();
    const dialog = page.getByRole('dialog', { name: 'Export credentials for CI' });
    await expect(dialog.getByLabel('Variables in the file')).toContainText('VAULT_TOKEN');
    await expect(dialog.getByLabel('Variables in the file')).toContainText('saved on this device');
    await expect(dialog).toContainText('plain text');
    await shot(page, 'secret-provider-export-ci');
    await dialog.getByRole('button', { name: 'Save .env file' }).click();
    await expect.poll(() => page.evaluate(() => window.__kurloSecrets.calls)).toContain('exportEnv:vault-prod');
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('status').filter({ hasText: 'Saved /Users/e2e/vault-prod.ci.env' })).toBeVisible();
  });

  test('saves Vault LDAP, an AWS role with MFA and a custom cache time', async ({ page }) => {
    await installKurloBridge(page);
    await installSecretProviderBridge(page, { providers: [vaultProvider] });
    await page.goto('/');
    await openSecretProviders(page);
    await page.locator('.secret-provider-open').filter({ hasText: 'Vault prod' }).click();
    await page.getByRole('radio', { name: 'LDAP' }).click();
    await page.locator('#secret-provider-username').fill('ada lovelace');
    await page.locator('#secret-provider-username').blur();
    await expect(page.locator('#secret-provider-username-error')).toHaveText('Remove the spaces.');
    await page.locator('#secret-provider-username').fill('');
    await page.getByRole('radio', { name: 'Custom' }).click();
    await expect(page.locator('#secret-provider-cache-ttl')).toHaveValue('30m');
    await page.locator('#secret-provider-cache-ttl').fill('48h');
    await page.locator('#secret-provider-cache-ttl').blur();
    await expect(page.locator('#secret-provider-cache-ttl-error')).toHaveText('Use up to 24h, or Session.');
    await page.locator('#secret-provider-cache-ttl').fill('2h');
    await page.locator('.secret-page-head').getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => page.evaluate(() => window.__kurloSecrets.calls.filter(call => call.startsWith('save:')).length)).toBe(1);
    const vault = JSON.parse((await page.evaluate(() => window.__kurloSecrets.calls.find(call => call.startsWith('save:'))))!.slice(5));
    expect(vault).toMatchObject({ cacheTtl: '2h', auth: { method: 'ldap' } });
    expect(vault.auth.username).toBeUndefined();
    await expect(page.locator('#secret-credential-username')).toBeVisible();
    await expect(page.locator('#secret-credential-password')).toBeVisible();
    await page.locator('#secret-credential-password').fill('pass word');
    await expect(page.locator('#secret-credential-password-error')).toHaveCount(0);

    await page.getByRole('button', { name: 'Add secret provider' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add a secret provider' });
    await dialog.getByRole('radio', { name: /AWS Secrets Manager/ }).click();
    await dialog.getByRole('button', { name: 'Continue' }).click();
    await page.locator('#secret-provider-region').fill('eu-central-1');
    await expect(page.locator('#secret-provider-external-id')).toHaveCount(0);
    await page.locator('#secret-provider-role-arn').fill('payments-read');
    await page.locator('#secret-provider-role-arn').blur();
    await expect(page.locator('#secret-provider-role-arn-error')).toContainText('role ARN like');
    await page.locator('#secret-provider-role-arn').fill('arn:aws:iam::123456789012:role/payments-read');
    await page.locator('#secret-provider-external-id').fill('kurlo-ext');
    await page.locator('#secret-provider-mfa-serial').fill('arn:aws:iam::123456789012:mfa/ada');
    await page.locator('.secret-page-head').getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => page.evaluate(() => window.__kurloSecrets.calls.filter(call => call.startsWith('save:')).length)).toBe(2);
    const aws = JSON.parse((await page.evaluate(() => window.__kurloSecrets.calls.filter(call => call.startsWith('save:'))[1]))!.slice(5));
    expect(aws).toMatchObject({ roleArn: 'arn:aws:iam::123456789012:role/payments-read', externalId: 'kurlo-ext', mfaSerial: 'arn:aws:iam::123456789012:mfa/ada' });
    const mfa = page.locator('#secret-credential-mfaCode');
    await mfa.fill('12345');
    await expect(page.locator('#secret-credential-mfaCode-error')).toHaveText('Enter the 6 digits from your MFA device.');
    await mfa.fill('123456');
    await page.locator('.settings-row').filter({ has: mfa }).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'MFA code sent' })).toBeVisible();
    await shot(page, 'secret-provider-aws-role');
  });

  test('fills a link from a pasted provider reference', async ({ page }) => {
    await installKurloBridge(page, '', 'browser/e2e', false, {
      environments: [{ id: 'env-prod', workspaceId: 'workspace-e2e', name: 'Prod', values: [{ id: 1, key: 'dbPassword', value: '', enabled: true }] }],
      activeEnvironmentId: 'env-prod',
    });
    await installSecretProviderBridge(page, {
      providers: [vaultProvider, { id: 'aws-us', type: 'aws-secrets-manager', name: 'AWS US', config: { region: 'us-east-1' }, trusted: true }, { id: 'aws-eu', type: 'aws-secrets-manager', name: 'AWS EU', config: { region: 'eu-central-1' }, trusted: true }],
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Environments', exact: true }).click();
    await page.locator('.environment-item-main').filter({ hasText: 'Prod' }).click();
    await page.getByRole('button', { name: 'Link dbPassword to a secret manager' }).click();
    const popover = page.getByRole('dialog', { name: 'Link dbPassword' });
    const path = popover.locator('#secret-link-path');
    const paste = async (text: string) => {
      await path.fill('');
      await path.focus();
      await path.evaluate((input, value) => {
        const data = new DataTransfer();
        data.setData('text/plain', value);
        input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
      }, text);
    };
    await paste('arn:aws:secretsmanager:eu-central-1:123456789012:secret:prod/db-AbCdEf#password');
    await expect(path).toHaveValue('arn:aws:secretsmanager:eu-central-1:123456789012:secret:prod/db-AbCdEf');
    await expect(popover.getByRole('button', { name: /Secret provider: AWS EU/ })).toBeVisible();
    await expect(popover.getByRole('textbox', { name: 'Field' })).toHaveValue('password');
    await expect(popover.getByRole('status')).toHaveText('AWS Secrets Manager ARN · aws-eu');
    await shot(page, 'secret-link-pasted-arn');
    await paste('https://other-vault.example.com/v1/secret/data/app');
    await expect(popover.getByRole('status')).toContainText('Add a HashiCorp Vault provider for other-vault.example.com');
    await paste('https://vault.example.com/v1/secret/data/db#password');
    await expect(path).toHaveValue('secret/data/db');
    await expect(popover.getByRole('button', { name: /Secret provider: Vault prod/ })).toBeVisible();
  });

  test('suggests and sends {{vault:name}} like Postman Vault', async ({ page }) => {
    await installKurloBridge(page, '', 'browser/e2e', false, {
      environments: [{ id: 'env-prod', workspaceId: 'workspace-e2e', name: 'Prod', values: [
        { id: 1, key: 'baseUrl', value: 'https://api.kurlo.test', enabled: true },
        { id: 2, key: 'apiToken', value: '', enabled: true, secret: true, secretRef: { provider: 'vault-prod', path: 'secret/data/app', field: 'token' } },
        { id: 3, key: 'tenant', value: 'acme', enabled: true, secret: true },
      ] }],
      activeEnvironmentId: 'env-prod',
    });
    await installSecretProviderBridge(page, { providers: [vaultProvider] });
    await page.goto('/');
    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'HTTP Request');
    const url = page.getByLabel('Request URL');
    await url.click();
    await url.pressSequentially('{{baseUrl}}/t/{{va');
    const menu = page.getByRole('listbox', { name: 'Environment variables' });
    await expect(menu.getByRole('option').first()).toContainText('vault:');
    await expect(menu.getByRole('option').first()).toContainText('2 secret variables');
    await menu.getByRole('option').first().click();
    await expect(url).toHaveValue('{{baseUrl}}/t/{{vault:');
    await expect(menu.getByRole('option')).toHaveCount(2);
    await expect(menu.getByRole('option').first()).toContainText('apiToken');
    await expect(menu.getByRole('option').first()).toContainText('vault-prod');
    await shot(page, 'vault-template-suggestions');
    await menu.getByRole('option', { name: /tenant/ }).click();
    await expect(url).toHaveValue('{{baseUrl}}/t/{{vault:tenant}}');
    await expect(page.locator('.url-bar .var-token-err, .request-url .var-token-err')).toHaveCount(0);
    await url.fill('{{baseUrl}}/t/{{vault:tenant}}?token={{vault:apiToken}}');
    await page.keyboard.press('Escape');
    await url.press('Enter');
    await expect.poll(() => page.evaluate(() => {
      const sent = window.__kurloE2E.sentRequests.at(-1) as { url: string; params: Array<{ key: string }> } | undefined;
      if (!sent) return null;
      const target = new URL(sent.url);
      return { endpoint: target.origin + target.pathname, tokens: target.searchParams.getAll('token'), extra: sent.params.filter(row => row.key === 'token').length };
    })).toEqual({
      endpoint: 'https://api.kurlo.test/t/acme',
      tokens: [expect.stringMatching(/^\{\{kurloRef:[A-Za-z0-9_-]+\}\}$/)],
      extra: 0,
    });

    await url.fill('{{vault:nothing}}');
    await expect(page.locator('.var-token-err').filter({ hasText: '{{vault:nothing}}' })).toHaveCount(1);
  });

  test('shows linked variables, the link popover and the provider list for the docs', async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 780 });
    const ref = (provider: string, path: string, field?: string) => ({ provider, path, ...(field ? { field } : {}) });
    await installKurloBridge(page, '', 'browser/e2e', undefined, {
      environments: [{
        id: 'env-prod',
        workspaceId: 'workspace-e2e',
        name: 'Prod',
        values: [
          { id: 1, key: 'baseUrl', value: 'https://api.shop.example.com', enabled: true },
          { id: 2, key: 'dbPassword', value: '', enabled: true, secret: true, secretRef: ref('vault-prod', 'secret/data/orders', 'password') },
          { id: 3, key: 'stripeKey', value: '', enabled: true, secret: true, secretRef: ref('1password', 'op://Shop/Stripe', 'credential') },
          { id: 4, key: 'awsWebhookSecret', value: '', enabled: true, secret: true, secretRef: ref('aws-prod', 'prod/webhooks', 'signing') },
          { id: 5, key: 'mapsApiKey', value: '', enabled: true, secret: true, secretRef: ref('gcp', 'projects/shop/secrets/maps-key') },
          { id: 6, key: 'apiToken', value: '', enabled: true },
        ],
        secretSources: [{ provider: 'vault-prod', path: 'secret/data/payments', prefix: 'pay_' }],
      }],
      activeEnvironmentId: 'env-prod',
    });
    await installSecretProviderBridge(page, {
      providers: [
        { id: 'vault-prod', type: 'vault', name: 'Vault prod', config: { address: 'https://vault.shop.example.com', auth: { method: 'approle', roleId: 'orders-api' } }, trusted: true, savedCredentials: ['secretId'] },
        { id: '1password', type: '1password', name: '1Password', config: {}, trusted: true },
        { id: 'aws-prod', type: 'aws-secrets-manager', name: 'AWS prod', config: { region: 'eu-central-1', profile: 'prod' }, trusted: true },
        { id: 'gcp', type: 'gcp-secret-manager', name: 'Google Cloud', config: { project: 'shop' }, trusted: false },
      ],
      secrets: {
        'vault-prod:secret/data/orders': { password: 'orders-db-pass', user: 'orders' },
        'vault-prod:secret/data/payments': { merchantId: 'm-1', webhookKey: 'k' },
        'vault-prod:secret/data/payments/api': { token: 's3cr3t-token-1', user: 'svc' },
        'vault-prod:secret/data/billing': { key: 'x' },
      },
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Environments', exact: true }).click();
    await page.locator('.environment-item-main').filter({ hasText: 'Prod' }).click();
    const imported = page.getByRole('region', { name: 'Imported from secret managers' });
    await imported.getByRole('button', { name: 'Load keys' }).click();
    await expect(imported).toContainText('pay_merchantId');
    await captureDocsScreenshot(page, 'secret-managers-environment');

    await page.getByRole('button', { name: 'Link apiToken to a secret manager' }).click();
    const popover = page.getByRole('dialog', { name: 'Link apiToken' });
    await popover.getByRole('button', { name: 'Browse the secrets of this provider' }).click();
    const browser = popover.getByRole('group', { name: 'Browse secrets' });
    for (const name of ['secret/', 'data/', 'payments/']) await browser.getByRole('button', { name, exact: true }).click();
    await browser.getByRole('button', { name: 'api', exact: true }).click();
    await popover.getByRole('textbox', { name: 'Field' }).fill('token');
    await popover.getByRole('button', { name: 'Test' }).click();
    await expect(popover).toContainText('14 characters');
    await captureDocsScreenshot(page, 'secret-managers-link', popover);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Secret providers', exact: true }).click();
    await expect(page.locator('.secret-provider-row').filter({ hasText: 'Google Cloud' })).toBeVisible();
    await captureDocsScreenshot(page, 'secret-managers-providers');
  });
});

const passworkProvider = {
  id: 'passwork', type: 'passwork', name: 'Payments',
  config: { address: 'https://vault.example.test', auth: { method: 'token-master-key' } },
  trusted: true, savedCredentials: ['passworkToken', 'passworkMasterKey'],
};
const passworkFields = { password: 'sample-password', login: 'demo', API_KEY: 'test-key' };
const passworkChecks = (page: Page) => page.evaluate(() => window.__kurloSecrets.calls.filter(call => call === 'test:passwork').length);
const passworkForm = (page: Page) => page.locator('.secret-provider-form');
const formStatus = (page: Page) => passworkForm(page).locator('.secret-status');
const saveConfig = (page: Page) => passworkForm(page).locator('.secret-page-head').getByRole('button', { name: 'Save', exact: true });
const checkFormWidth = (page: Page) => expectNoOverflow(page.locator('.secret-workspace, .secret-provider-form, .secret-provider-form :is(.settings-row, .settings-row-control, .segmented, .secret-banner)'));

async function savePassworkCredential(page: Page, label: 'Access token' | 'Master key') {
  const input = page.getByLabel(label, { exact: true });
  const row = passworkForm(page).locator('.settings-row').filter({ has: input });
  const save = row.getByRole('button', { name: 'Save' });
  await row.scrollIntoViewIfNeeded();
  await input.fill(label === 'Access token' ? 'sample-token' : 'sample-master-key');
  await expectUnobstructed(input);
  await expectUnobstructed(save);
  await save.click();
  await expect(input).toHaveValue('');
  await expect(row).toContainText('Saved on this device, encrypted.');
  await expect(formStatus(page)).toHaveText('Not checked');
}

async function openPassworkCI(page: Page) {
  await page.getByRole('button', { name: 'More provider actions' }).click();
  const setup = page.getByRole('menuitem', { name: 'Set up CI…' });
  await expectUnobstructed(setup);
  await setup.click();
  const dialog = page.getByRole('dialog', { name: 'Set up Passwork for CI' });
  await expect(dialog).toBeInViewport({ ratio: 1 });
  await expect(dialog).toContainText('PASSWORK_HOST');
  await expect(dialog).toContainText('PASSWORK_TOKEN');
  await expect(dialog).toContainText('Use a separate access token for CI');
  await expect(dialog.getByRole('button', { name: 'Save .env file' })).toHaveCount(0);
  await expectNoOverflow(dialog.locator('.secret-trust-body, .secret-trust-config-row'));
  expect(await page.evaluate(() => window.__kurloSecrets.calls.filter(call => /^(previewEnv|exportEnv):passwork$/.test(call)))).toEqual([]);
  return dialog;
}

const savedVariable = (page: Page) => page.evaluate(() => {
  const row = window.__kurloE2E.savedStores.at(-1)?.environments.find(item => item.id === 'env-prod')?.values.find(item => item.key === 'apiToken');
  return row && { value: row.value, ref: row.secretRef ?? null };
});

test.describe('Passwork', () => {
  test('recovers from a TLS error and an expired access token through explicit checks', async ({ page, browserName }) => {
    await installKurloBridge(page);
    await installSecretProviderBridge(page, { providers: [{ ...passworkProvider, passworkFailures: ['tls'] }] });
    await openSecretTestWindow(page, 'light', 125);
    await openSecretProviders(page);
    await page.locator('.secret-provider-open').filter({ hasText: 'Payments' }).click();
    const form = passworkForm(page);
    const check = form.getByRole('button', { name: 'Test connection' });
    expect(await passworkChecks(page)).toBe(0);
    await check.click();
    await expect(form.getByRole('status')).toContainText('TLS certificate verification failed');
    await form.getByRole('button', { name: 'How to fix' }).click();
    const help = page.getByRole('dialog', { name: 'Check the server certificate' });
    await expect(help).toContainText(passworkProvider.config.address);
    await expect(help).toContainText('TLS verification stays enabled');
    await shot(page, `passwork-${browserName}-certificate`);
    await help.getByRole('button', { name: 'Test again' }).click();
    await expect(formStatus(page)).toHaveText('Connected');
    expect(await passworkChecks(page)).toBe(2);
    await page.evaluate(() => { window.__kurloSecrets.providers[0].passworkFailures = ['auth']; });
    await check.click();
    await expect(form.getByRole('status')).toContainText('Sign in required. The Passwork access token has expired');
    await expect(formStatus(page)).toHaveText('Sign in required');
    await savePassworkCredential(page, 'Access token');
    expect(await passworkChecks(page)).toBe(3);
    await check.click();
    await expect(formStatus(page)).toHaveText('Connected');
    expect(await passworkChecks(page)).toBe(4);
  });

  test('recovers a blocked request through Sign in, Edit link and Retry without account checks', async ({ page, browserName }) => {
    const ref = { provider: 'passwork', path: '00123', field: 'api_key' };
    await installKurloBridge(page, '', 'browser/e2e', false, {
      collections: [{ id: 'shop', workspaceId: 'workspace-e2e', name: 'Shop' }],
      requests: [{ id: 'order', name: 'Get order', collectionId: 'shop', collection: 'Shop', requestType: 'http', method: 'GET', url: 'https://api.example.test/orders?token={{apiToken}}' }],
      activeId: 'order', openIds: ['order'],
      environments: [{ id: 'env-prod', workspaceId: 'workspace-e2e', name: 'Prod', values: [
        { id: 1, key: 'apiToken', value: '', enabled: true, secret: true, secretRef: ref },
      ] }],
      activeEnvironmentId: 'env-prod',
    });
    await installSecretProviderBridge(page, { providers: [passworkProvider], secrets: { 'passwork:00123': passworkFields } });
    await openSecretTestWindow(page, 'light', 100);
    await page.evaluate(ref => {
      const app = (window as unknown as E2EWindow).go.api.App;
      const send = app.SendRequest;
      app.SendRequest = async request => {
        const calls = window.__kurloSecrets.calls;
        calls.push('send');
        const signedIn = calls.some(call => call.startsWith('credential:passwork:passworkToken:'));
        const field = window.__kurloE2E.store.environments[0].values[0].secretRef?.field;
        if (signedIn && field === 'API_KEY') return send(request);
        const failure = signedIn ? { kind: 'not_found', message: 'No field api_key' } : { kind: 'not_authenticated', message: 'The Passwork access token has expired' };
        return { statusCode: 0, linkedSecretFailures: [{ ...ref, ...failure }] };
      };
    }, ref);
    await page.getByLabel('Request URL').press('Enter');
    const panel = page.locator('.secret-failure-panel');
    const request = page.locator('.saved-request-tab', { hasText: 'Get order' }).getByRole('tab');
    await expect(panel).toContainText('apiToken');
    await expect(panel).toContainText('access token has expired');
    await shot(page, `passwork-${browserName}-blocked`);
    await panel.getByRole('button', { name: 'Sign in' }).click();
    await expect(passworkForm(page).getByRole('heading', { name: /Payments/ })).toBeVisible();
    await savePassworkCredential(page, 'Access token');
    await request.click();
    await panel.getByRole('button', { name: 'Retry' }).click();
    await expect(panel).toContainText('No field api_key');
    await panel.getByRole('button', { name: 'Edit link' }).click();
    await page.getByRole('button', { name: /Linked to passwork .*Edit link/ }).click();
    const popover = page.getByRole('dialog', { name: 'Link apiToken' });
    await popover.getByLabel('Field', { exact: true }).fill('API_KEY');
    await popover.getByRole('button', { name: 'Update' }).click();
    await expect.poll(() => savedVariable(page)).toEqual({ value: '', ref: { ...ref, field: 'API_KEY' } });
    expect(await page.evaluate(() => window.__kurloE2E.sentRequests)).toHaveLength(0);
    await request.click();
    await panel.getByRole('button', { name: 'Retry' }).click();
    await expect(panel).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.__kurloE2E.sentRequests.map(request => request.url))).toEqual([expect.stringContaining('{{kurloRef:')]);
    expect(await page.evaluate(() => window.__kurloSecrets.calls.filter(call => call === 'send' || call === 'clearCache'))).toEqual(['send', 'clearCache', 'send', 'clearCache', 'send']);
    expect(await passworkChecks(page)).toBe(0);
  });

  test('excludes Passwork from Add source and disables loading an existing source', async ({ page, browserName }) => {
    await installKurloBridge(page, '', 'browser/e2e', false, {
      environments: [{ id: 'env-prod', workspaceId: 'workspace-e2e', name: 'Prod', values: [],
        secretSources: [{ provider: 'passwork', path: '00123', keys: ['API_KEY'] }] }],
      activeEnvironmentId: 'env-prod',
    });
    await installSecretProviderBridge(page, { providers: [passworkProvider, vaultProvider] });
    await openSecretTestWindow(page, 'dark', 125);
    await page.getByRole('button', { name: 'Environments', exact: true }).click();
    await page.locator('.environment-item-main').filter({ hasText: 'Prod' }).click();
    const source = page.getByTestId('secret-source');
    await expect(source).toContainText('Passwork does not support secretSources');
    await expect(source.getByRole('button', { name: 'Load keys' })).toBeDisabled();
    await expectNoOverflow(source);
    await shot(page, `passwork-${browserName}-unsupported-source`);
    await page.getByRole('button', { name: 'Add source' }).click();
    const popover = page.getByRole('dialog', { name: 'Import from a secret' });
    await popover.getByRole('button', { name: /^Secret provider:/ }).click();
    await expect(popover.getByRole('option')).toHaveText(['Vault prod · Vault']);
    await expectUnobstructed(popover.getByRole('option'));
    await popover.getByRole('option').click();
    expect(await page.evaluate(() => window.__kurloSecrets.calls.filter(call => call.includes(':passwork')))).toEqual([]);
  });

  for (const theme of ['light', 'dark'] as const) {
    test(`reviews the full destination, changes method, revokes trust and forgets credentials in ${theme} mode`, async ({ page, browserName }) => {
      const address = 'https://passwork.finance.staging.internal.example.test:8443';
      await installKurloBridge(page);
      await installSecretProviderBridge(page, { providers: [{
        ...passworkProvider, config: { ...passworkProvider.config, address }, trusted: false, trustChanged: true, savedCredentials: [],
      }] });
      await openSecretTestWindow(page, theme, 125);
      await openSecretProviders(page);
      const row = page.locator('.secret-provider-row').filter({ hasText: 'Payments' });
      await row.getByRole('button', { name: 'Review' }).click();
      const trust = page.getByRole('dialog', { name: /Trust .Payments. on this device/ });
      await expect(trust).toBeInViewport({ ratio: 1 });
      await expect(trust.getByText(address, { exact: true })).toHaveCount(2);
      await expect(trust.getByRole('alert')).toContainText('Previously saved credentials will not be used');
      await expect(trust).toContainText('token-master-key');
      await expectNoOverflow(trust.locator('.secret-trust-body, .secret-trust-config-row, .secret-banner'));
      const confirm = trust.getByRole('button', { name: 'Trust on this device' });
      await expectUnobstructed(confirm);
      await shot(page, `passwork-${browserName}-trust-${theme}-125`);
      await confirm.click();
      await expect(row.locator('.secret-status')).toHaveText('Not checked');
      await row.locator('.secret-provider-open').click();
      const form = passworkForm(page);
      await savePassworkCredential(page, 'Access token');
      await savePassworkCredential(page, 'Master key');
      const host = form.locator('#secret-provider-address');
      await host.fill(passworkProvider.config.address);
      const warning = form.getByRole('alert').filter({ hasText: 'will clear the credentials' });
      await expect(warning).toBeVisible();
      await expect(form.getByLabel('Access token', { exact: true })).toBeDisabled();
      await host.fill(address);
      await expect(warning).toHaveCount(0);
      await form.getByRole('radio', { name: 'Token', exact: true }).click();
      await expect(warning).toBeVisible();
      await saveConfig(page).click();
      await expect(form.getByLabel('Master key', { exact: true })).toHaveCount(0);
      await expect(form.getByRole('button', { name: 'Forget credentials' })).toHaveCount(0);
      await expect(form.getByLabel('Access token', { exact: true })).toHaveAttribute('placeholder', 'Paste value');
      await savePassworkCredential(page, 'Access token');
      const ci = await openPassworkCI(page);
      await expect(ci).not.toContainText('PASSWORK_MASTER_KEY');
      await ci.getByRole('button', { name: 'Done' }).click();
      await form.getByRole('button', { name: 'Revoke trust' }).click();
      await expect(form.getByRole('button', { name: 'Test connection' })).toBeDisabled();
      await form.getByRole('button', { name: 'Review and trust' }).click();
      await expect(trust).toContainText(address);
      await confirm.click();
      await form.getByRole('button', { name: 'Forget credentials' }).click();
      await expect(formStatus(page)).toHaveText('Not checked');
      await expect(form.getByText('Saved credentials')).toHaveCount(0);
      expect(await page.evaluate(() => window.__kurloSecrets.providers[0])).toMatchObject({
        trusted: true, savedCredentials: [], config: { address, auth: { method: 'token' } },
      });
      expect(await passworkChecks(page)).toBe(0);
    });

    for (const scale of [100, 125] as const) {
      test(`keeps long usage groups and their last row reachable at ${scale}% in ${theme} mode`, async ({ page, browserName }) => {
        const linked = (count: number) => Array.from({ length: count }, (_, index) => ({
          id: index + 1, key: `paymentsServiceAccessToken${index + 1}`, value: '', enabled: true, secret: true,
          secretRef: { provider: 'passwork', path: index === 23 ? '6941ab2ec4a8f52b8d210a73' : `0012${index + 1}`, field: 'API_KEY' },
        }));
        await installKurloBridge(page, '', 'browser/e2e', false, {
          environments: [
            { id: 'env-prod', workspaceId: 'workspace-e2e', name: 'Prod', values: linked(25) },
            { id: 'env-dev', workspaceId: 'workspace-e2e', name: 'Dev', values: linked(2) },
          ],
        });
        await installSecretProviderBridge(page, { providers: [passworkProvider] });
        await openSecretTestWindow(page, theme, scale);
        await openSecretProviders(page);
        await page.locator('.secret-provider-open').filter({ hasText: 'Payments' }).click();
        const form = passworkForm(page);
        const workspace = page.locator('.secret-workspace');
        const scrollToEnd = async () => {
          await workspace.hover();
          await expect.poll(async () => {
            await page.mouse.wheel(0, 620);
            return workspace.evaluate(element => element.scrollHeight - element.scrollTop - element.clientHeight);
          }).toBeLessThanOrEqual(1);
        };
        const prod = form.locator('.secret-usage-group').filter({ hasText: 'Prod' });
        const rows = form.locator('.secret-usage-row');
        await expect(prod).toHaveAttribute('aria-expanded', 'false');
        await scrollToEnd();
        await expectUnobstructed(prod);
        await prod.click();
        await expect(prod).toHaveAttribute('aria-expanded', 'true');
        await expect(rows).toHaveCount(20);
        await scrollToEnd();
        const more = form.getByRole('button', { name: 'Show all 25' });
        await expectUnobstructed(more);
        await more.click();
        await expect(rows).toHaveCount(25);
        await scrollToEnd();
        const last = rows.filter({ hasText: 'paymentsServiceAccessToken25' });
        await expectUnobstructed(last);
        await shot(page, `passwork-${browserName}-usage-${theme}-${scale}`);
        await checkFormWidth(page);
        await expectNoOverflow(rows.locator('.secret-usage-key, .secret-usage-path'));
        await last.click();
        await expect(page.getByRole('button', { name: /Linked to passwork .*001225#API_KEY/ })).toHaveCount(1);
        expect(await passworkChecks(page)).toBe(0);
      });

      test(`selects a provider, tests fields and persists link edits at ${scale}% in ${theme} mode`, async ({ page, browserName }) => {
        await installKurloBridge(page, '', 'browser/e2e', false, {
          environments: [{ id: 'env-prod', workspaceId: 'workspace-e2e', name: 'Prod', values: [{ id: 1, key: 'apiToken', value: 'local', enabled: true }] }],
          activeEnvironmentId: 'env-prod',
        });
        const providers = Array.from({ length: 14 }, (_, index) => ({ ...vaultProvider, id: `vault-${index}`, name: `Team ${index + 1}` }));
        await installSecretProviderBridge(page, {
          providers: [...providers, passworkProvider], secrets: { 'passwork:00123': passworkFields, 'passwork:@id:01': passworkFields },
        });
        await openSecretTestWindow(page, theme, scale);
        await page.getByRole('button', { name: 'Environments', exact: true }).click();
        await page.locator('.environment-item-main').filter({ hasText: 'Prod' }).click();
        const addLink = page.getByRole('button', { name: 'Link apiToken to a secret manager' });
        await addLink.click();
        const popover = page.getByRole('dialog', { name: 'Link apiToken' });
        const provider = popover.getByRole('button', { name: /^Secret provider:/ });
        await provider.click();
        const list = popover.getByRole('listbox', { name: 'Secret provider' });
        await expect(list.getByRole('option')).toHaveCount(15);
        await expectUnobstructed(list);
        await expectUnobstructed(list.getByRole('option').first());
        await list.hover();
        await page.mouse.wheel(0, 1200);
        await expect.poll(() => list.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
        const option = list.getByRole('option', { name: 'Payments · Passwork' });
        await expectUnobstructed(option);
        await expectNoOverflow(list);
        await shot(page, `passwork-${browserName}-select-${theme}-${scale}`);
        await option.click();
        await expect(list).toHaveCount(0);
        await expect(provider).toContainText('Payments · Passwork');
        await popover.getByRole('button', { name: 'Enter ID' }).click();
        const item = popover.getByLabel('Item ID', { exact: true });
        const field = popover.getByLabel('Field', { exact: true });
        const run = popover.getByRole('button', { name: 'Test', exact: true });
        const link = popover.getByRole('button', { name: 'Link', exact: true });
        const yaml = popover.getByLabel('Saved in the environment file');
        const fields = popover.getByRole('group', { name: 'Suggested fields' });
        const result = popover.getByRole('status');
        await expect(field).toHaveValue('password');
        await expect(popover.getByRole('button', { name: /Browse/ })).toHaveCount(0);
        await expect(popover.getByLabel('Version')).toHaveCount(0);
        await item.fill('https://vault.example.test/items/123');
        await expect(popover.getByRole('alert')).toContainText('without a URL');
        await expect(yaml).not.toContainText('https://');
        await expect(run).toBeDisabled();
        await expect(link).toBeDisabled();
        await item.fill('00123');
        await expect(yaml).toContainText('path: "00123"');
        await field.fill('');
        await expect(popover.locator('#secret-link-field-error')).toHaveText('Choose a Passwork field.');
        await expect(run).toBeDisabled();
        await expect(link).toBeDisabled();
        await field.fill('api_key');
        await run.click();
        await expect(result).toContainText('no field api_key');
        await expect(link).toBeDisabled();
        await fields.getByRole('button', { name: 'password' }).click();
        await run.click();
        await expect(result).toContainText('15 characters');
        await expect(fields.getByRole('button')).toHaveText(['API_KEY', 'login', 'password']);
        await expectUnobstructed(fields);
        await expectUnobstructed(run);
        await expectUnobstructed(link);
        await expectNoOverflow(popover.locator('.secret-popover-body, .secret-popover-foot, .secret-field-choices, .secret-provider-select'));
        await shot(page, `passwork-${browserName}-fields-${theme}-${scale}`);
        await provider.click();
        await expectUnobstructed(list);
        await provider.press('End');
        await expect(option).toBeFocused();
        await expectUnobstructed(option);
        await shot(page, `passwork-${browserName}-selected-${theme}-${scale}`);
        await page.keyboard.press('Enter');
        await expect(list).toHaveCount(0);
        await expect(result).toContainText('15 characters');
        await fields.getByRole('button', { name: 'API_KEY' }).click();
        await expect(field).toHaveValue('API_KEY');
        await expect(fields.getByRole('button')).toHaveText(['API_KEY', 'login', 'password']);
        await expect(result).toHaveCount(0);
        await run.click();
        await expect(result).toContainText('8 characters');
        const reveal = popover.getByRole('button', { name: 'Reveal' });
        for (const action of ['Hide', 'blur']) {
          await reveal.click();
          await expect(popover.locator('.secret-popover-reveal')).toHaveText(passworkFields.API_KEY);
          if (action === 'Hide') await popover.getByRole('button', { name: 'Hide' }).click();
          else await page.evaluate(() => window.dispatchEvent(new Event('blur')));
          await expect(popover).not.toContainText(passworkFields.API_KEY);
          await expect(reveal).toBeVisible();
        }
        await link.click();
        const edit = page.getByRole('button', { name: /Linked to passwork .*Edit link/ });
        await expect.poll(() => savedVariable(page)).toEqual({ value: '', ref: { provider: 'passwork', path: '00123', field: 'API_KEY' } });
        await edit.hover();
        await expectUnobstructed(page.getByRole('button', { name: 'Remove variable' }).first());
        await shot(page, `passwork-${browserName}-linked-${theme}-${scale}`);
        await expectNoOverflow(page.locator('.environment-workspace, .environment-editor-card, .env-kv-row, .secret-link-cell'));
        await expectUnobstructed(edit);
        await edit.click();
        await expect(item).toHaveValue('00123');
        await expect(field).toHaveValue('API_KEY');
        const update = popover.getByRole('button', { name: 'Update' });
        await item.fill('@id:01');
        await expect(yaml).toContainText('path: "@id:01"');
        await field.fill('');
        await expect(update).toBeDisabled();
        await field.fill('missing');
        await run.click();
        await expect(result).toContainText('no field missing');
        await expect(update).toBeDisabled();
        await fields.getByRole('button', { name: 'login' }).click();
        await expect(field).toHaveValue('login');
        await expect(result).toHaveCount(0);
        await update.click();
        await expect.poll(() => savedVariable(page)).toEqual({ value: '', ref: { provider: 'passwork', path: '@id:01', field: 'login' } });
        await edit.click();
        await expect(item).toHaveValue('@id:01');
        await expect(field).toHaveValue('login');
        await popover.getByRole('button', { name: 'Unlink' }).click();
        await expect(addLink).toHaveCount(1);
        await expect.poll(() => savedVariable(page)).toEqual({ value: '', ref: null });
        expect(await passworkChecks(page)).toBe(0);
      });

      test(`saves the connection and checks it only on demand at ${scale}% in ${theme} mode`, async ({ page, browserName }) => {
        await installKurloBridge(page);
        await installSecretProviderBridge(page);
        await openSecretTestWindow(page, theme, scale);
        await openSecretProviders(page);
        await page.getByRole('button', { name: 'Add provider' }).click();
        const dialog = page.getByRole('dialog', { name: 'Add a secret provider' });
        await expect(dialog.getByRole('radio')).toHaveCount(13);
        await dialog.getByRole('radio', { name: /Passwork/ }).click();
        await dialog.getByRole('button', { name: 'Continue' }).click();
        const form = passworkForm(page);
        await expect(form.getByRole('heading', { name: 'New Passwork' })).toBeVisible();
        const token = form.getByRole('radio', { name: 'Token', exact: true });
        const master = form.getByRole('radio', { name: 'Token + master key' });
        await expect(master).toBeChecked();
        await token.click();
        await expect(token).toBeChecked();
        await expect(form).toContainText('without client-side encryption');
        await master.click();
        await expect(master).toBeChecked();
        await form.locator('#secret-provider-name').fill('Payments');
        await expect(form.locator('#secret-provider-id')).toHaveValue('passwork');
        const address = form.locator('#secret-provider-address');
        await address.fill(`https://vault.example.test/api/${'a'.repeat(90)}`);
        await saveConfig(page).click();
        const error = form.locator('#secret-provider-address-error');
        await expect(error).toContainText('without /api or an item path');
        await expect(address).toHaveAttribute('aria-invalid', 'true');
        await expectUnobstructed(error);
        await checkFormWidth(page);
        expect(await page.evaluate(() => window.__kurloSecrets.providers)).toEqual([]);
        await shot(page, `passwork-${browserName}-invalid-${theme}-${scale}`);
        await address.fill('https://VAULT.example.test:443/');
        await saveConfig(page).click();
        await expect(formStatus(page)).toHaveText('Not checked');
        await expect(address).toHaveValue(passworkProvider.config.address);
        await expect(form.locator('#secret-provider-id')).toHaveAttribute('readonly', '');
        expect(await passworkChecks(page)).toBe(0);
        await savePassworkCredential(page, 'Access token');
        expect(await passworkChecks(page)).toBe(0);
        await savePassworkCredential(page, 'Master key');
        await checkFormWidth(page);
        expect(await passworkChecks(page)).toBe(0);
        expect(await page.evaluate(() => window.__kurloSecrets.providers)).toMatchObject([passworkProvider]);
        await shot(page, `passwork-${browserName}-credentials-${theme}-${scale}`);
        await form.getByRole('button', { name: 'Test connection' }).click();
        await expect(formStatus(page)).toHaveText('Connected');
        await expect(form.getByRole('status')).toContainText('Test a link to check access to an item');
        expect(await passworkChecks(page)).toBe(1);
        await checkFormWidth(page);
        await shot(page, `passwork-${browserName}-form-${theme}-${scale}`);
        const ci = await openPassworkCI(page);
        await expect(ci).toContainText('PASSWORK_MASTER_KEY');
        await expect(ci).toContainText(passworkProvider.config.address);
        await shot(page, `passwork-${browserName}-ci-${theme}-${scale}`);
        await ci.getByRole('button', { name: 'Done' }).click();
        await expect(ci).toHaveCount(0);
      });
    }
  }
});

test.describe('secret provider UI stability', () => {
  test('retesting a connection keeps the status banner in place without shifting the form', async ({ page }) => {
    await installKurloBridge(page);
    await installSecretProviderBridge(page, { providers: [vaultProvider] });
    await page.goto('/');
    await openSecretProviders(page);
    await page.locator('.secret-provider-open').filter({ hasText: 'Vault prod' }).click();

    const form = page.locator('.secret-provider-form');
    const banner = form.locator('.secret-banner');
    const block = form.locator('.settings-block').first();
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('Connected.');

    const beforeTop = (await block.boundingBox())!.y;

    await page.evaluate(() => {
      const pending: Array<(value: unknown) => void> = [];
      const app = window.go!.api!.App!;
      Object.assign(app, {
        TestSecretProvider: () => new Promise(resolve => pending.push(resolve)),
      });
      (window as unknown as { __resolveProviderCheck: (value: unknown) => void }).__resolveProviderCheck = value => pending.shift()?.(value);
    });

    await form.getByRole('button', { name: 'Test connection' }).click();
    await expect(form.getByRole('button', { name: 'Test connection' })).toBeDisabled();
    await expect(banner).toBeVisible();
    await expect(banner).toHaveAttribute('aria-busy', 'true');
    const duringTop = (await block.boundingBox())!.y;
    expect(Math.abs(duringTop - beforeTop)).toBeLessThanOrEqual(1);

    await page.evaluate(() => {
      (window as unknown as { __resolveProviderCheck: (value: unknown) => void }).__resolveProviderCheck({
        providerId: 'vault-prod',
        ok: true,
        detail: 'token valid',
        durationMs: 4,
      });
    });

    await expect(banner).toHaveAttribute('aria-busy', 'false');
    await expect(banner).toContainText('4 ms');
    const afterTop = (await block.boundingBox())!.y;
    expect(Math.abs(afterTop - beforeTop)).toBeLessThanOrEqual(1);
  });

  test('link popover omits native datalist and keeps the result banner while retesting', async ({ page }) => {
    await openProdEnvironment(page);
    await page.getByRole('button', { name: 'Link apiToken to a secret manager' }).click();

    const popover = page.getByRole('dialog', { name: 'Link apiToken' });
    await expect(popover).toBeVisible();
    await expect(popover.locator('datalist')).toHaveCount(0);
    await expect(popover.locator('#secret-link-field')).not.toHaveAttribute('list', /.*/);

    await popover.locator('#secret-link-path').fill('secret/data/exists');
    await popover.locator('#secret-link-field').fill('token');
    await popover.getByRole('button', { name: 'Test', exact: true }).click();

    const result = popover.locator('.secret-popover-result').first();
    await expect(result).toBeVisible();
    await expect(result).toContainText('10 characters');
    const beforeHeight = (await popover.boundingBox())!.height;

    await installDeferredSecretCalls(page);
    await popover.getByRole('button', { name: 'Test', exact: true }).click();
    await expect(popover.getByRole('button', { name: 'Testing…' })).toBeDisabled();
    await expect(result).toBeVisible();
    await expect(result).toHaveAttribute('aria-busy', 'true');
    const duringHeight = (await popover.boundingBox())!.height;
    expect(Math.abs(duringHeight - beforeHeight)).toBeLessThanOrEqual(1);

    await page.evaluate(() => {
      const audit = (window as unknown as { __secretAsyncAudit: { resolveTest: (index: number, value: unknown) => void } }).__secretAsyncAudit;
      audit.resolveTest(0, { ok: true, length: 12, fields: ['token'], durationMs: 5 });
    });

    await expect(result).toHaveAttribute('aria-busy', 'false');
    await expect(result).toContainText('12 characters');
  });

  test('handles 500 environment variables and 500 secret fields without overflowing the popover', async ({ page }) => {
    const manyVars = Array.from({ length: 500 }, (_, index) => ({
      id: index + 1,
      key: `var_${String(index + 1).padStart(3, '0')}`,
      value: '',
      enabled: true,
    }));
    const manyFields = Object.fromEntries(Array.from({ length: 500 }, (_, index) => [
      `field_${String(index + 1).padStart(3, '0')}`,
      `secret-value-${index + 1}`,
    ]));
    await installKurloBridge(page, '', 'browser/e2e', false, {
      environments: [{ id: 'env-prod', workspaceId: 'workspace-e2e', name: 'Prod', values: manyVars }],
      activeEnvironmentId: 'env-prod',
    });
    await installSecretProviderBridge(page, {
      providers: [vaultProvider],
      secrets: { 'vault-prod:secret/data/huge': manyFields },
    });
    await page.setViewportSize({ width: 1120, height: 680 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Environments', exact: true }).click();
    await page.locator('.environment-item-main').filter({ hasText: 'Prod' }).click();

    await page.getByRole('button', { name: /Show all/i }).click();
    const lastLink = page.getByRole('button', { name: 'Link var_500 to a secret manager' });
    await lastLink.scrollIntoViewIfNeeded();
    await lastLink.click();

    const popover = page.getByRole('dialog', { name: 'Link var_500' });
    await expect(popover).toBeVisible();
    await popover.locator('#secret-link-path').fill('secret/data/huge');
    await popover.getByRole('textbox', { name: 'Field' }).fill('field_001');
    await popover.getByRole('button', { name: 'Test', exact: true }).click();

    const choices = popover.locator('.secret-field-choices');
    const result = popover.locator('.secret-popover-result').first();
    await expect(result).toBeVisible();
    await expect(choices.locator('button')).toHaveCount(500);

    const choicesBox = await choices.evaluate(el => ({ scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }));
    expect(choicesBox.scrollHeight).toBeGreaterThan(choicesBox.clientHeight);
    await expectUnobstructed(result);
    await expectUnobstructed(popover.getByRole('button', { name: 'Reveal' }));
    await expectUnobstructed(popover.getByRole('button', { name: 'Link', exact: true }));

    await popover.getByRole('textbox', { name: 'Field' }).fill('field_499');
    await expect(choices.locator('button')).toHaveCount(500);
    await popover.getByRole('textbox', { name: 'Field' }).fill('499');
    await expect(choices.locator('button')).toHaveCount(1);
    await expect(choices.locator('button').first()).toHaveText('field_499');
    await choices.locator('button').first().click();
    await expect(popover.getByRole('textbox', { name: 'Field' })).toHaveValue('field_499');
  });

  test('bounds 500 imported secret keys in both the import popover and source card', async ({ page }) => {
    const manyFields = Object.fromEntries(Array.from({ length: 500 }, (_, index) => [
      `key_${String(index + 1).padStart(3, '0')}`,
      `val-${index + 1}`,
    ]));
    await installKurloBridge(page, '', 'browser/e2e', false, {
      environments: [{ id: 'env-prod', workspaceId: 'workspace-e2e', name: 'Prod', values: [] }],
      activeEnvironmentId: 'env-prod',
    });
    await installSecretProviderBridge(page, {
      providers: [vaultProvider],
      secrets: { 'vault-prod:secret/data/huge': manyFields },
    });
    await page.setViewportSize({ width: 1120, height: 680 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Environments', exact: true }).click();
    await page.locator('.environment-item-main').filter({ hasText: 'Prod' }).click();

    await page.getByRole('button', { name: 'Add source' }).click();
    const popover = page.getByRole('dialog', { name: 'Import from a secret' });
    await popover.locator('#secret-source-path').fill('secret/data/huge');
    await popover.getByRole('button', { name: 'Load keys' }).click();

    const result = popover.locator('.secret-popover-result').first();
    await expect(result).toContainText('500 keys:');
    await expect(result).toContainText('+488 more');
    await expectUnobstructed(popover.getByRole('button', { name: 'Import', exact: true }));

    await popover.getByRole('button', { name: 'Import', exact: true }).click();
    const keysList = page.locator('.secret-source-keys').first();
    await expect(keysList).toBeVisible();
    const listBox = await keysList.evaluate(el => ({ scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }));
    expect(listBox.scrollHeight).toBeGreaterThan(listBox.clientHeight);
  });

  test('shows linked secret chips in environment matrix view and allows editing them', async ({ page }) => {
    await installKurloBridge(page, '', 'browser/e2e', false, {
      environments: [
        {
          id: 'env-base',
          workspaceId: 'workspace-e2e',
          name: 'Local',
          values: [
            { id: 1, key: 'db_pass', value: '', secret: true, enabled: true, secretRef: { provider: 'vault-prod', path: 'secret/data/exists', field: 'token' } },
          ],
        },
        {
          id: 'env-child',
          workspaceId: 'workspace-e2e',
          name: 'Staging',
          parentId: 'env-base',
          values: [],
        },
      ],
      activeEnvironmentId: 'env-base',
    });
    await installSecretProviderBridge(page, {
      providers: [vaultProvider],
      secrets: { 'vault-prod:secret/data/exists': { token: 'demo-value', login: 'svc_user' } },
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Environments', exact: true }).click();
    await page.locator('.environment-item-main').filter({ hasText: 'Local' }).first().click();
    await page.getByRole('radio', { name: 'Matrix' }).click();

    const localCell = page.locator('.env-matrix-cell[data-environment-id="env-base"]').first();
    await expect(localCell.locator('input')).toHaveCount(0);
    const chip = localCell.getByRole('button', { name: /Linked to vault-prod · secret\/data\/exists#token/ });
    await expect(chip).toBeVisible();

    const stagingCell = page.locator('.env-matrix-cell[data-environment-id="env-child"]').first();
    await expect(stagingCell).toContainText('vault-prod · secret/data/exists#token');
    await expect(stagingCell).not.toContainText('empty');

    await chip.click();
    const popover = page.getByRole('dialog', { name: 'Link db_pass' });
    await expect(popover).toBeVisible();
    await popover.getByRole('textbox', { name: 'Field' }).fill('login');
    await popover.getByRole('button', { name: 'Update' }).click();
    await expect(localCell.getByRole('button', { name: /Linked to vault-prod · secret\/data\/exists#login/ })).toBeVisible();
  });
});
