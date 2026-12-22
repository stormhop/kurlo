import { expect, test, type Page } from '@playwright/test';
import { installKurloBridge, type E2EWindow } from './support/bridge';
import { chooseRequestSection, collectionRow, folderRow } from './support/actions';
import { reviewShot } from './support/reviewShot';

type TokenCall = { method: string; grant: string; url: string; username: string; clientAuth: string; refreshToken: string };
type TokenWindow = E2EWindow & { tokenCalls: TokenCall[]; releaseToken?: () => void };

async function openShop(page: Page, options: { auth?: Record<string, unknown>; autosave?: boolean } = {}) {
  await installKurloBridge(page, '', 'browser/e2e', false, {
    environments: [{ id: 'dev', workspaceId: 'workspace-e2e', name: 'dev', values: [
      { id: 1, key: 'oauth_url', value: 'https://auth.test/token', enabled: true },
      { id: 2, key: 'admin_username', value: 'alice', enabled: true },
    ] }, { id: 'prod', workspaceId: 'workspace-e2e', name: 'prod', values: [
      { id: 3, key: 'oauth_url', value: 'https://prod.test/token', enabled: true },
      { id: 4, key: 'admin_username', value: 'root', enabled: true },
    ] }],
    activeEnvironmentId: 'dev',
    collections: [{ id: 'shop', workspaceId: 'workspace-e2e', name: 'Shop', folderPaths: [['Admin']], defaults: options.auth ? { auth: options.auth } : {} }],
    requests: [
      { id: 'orders', name: 'Orders', collectionId: 'shop', collection: 'Shop', folderPath: [], requestType: 'http', method: 'GET', url: 'https://api.test/orders', auth: { type: 'inherit' } },
      { id: 'users', name: 'Users', collectionId: 'shop', collection: 'Shop', folderPath: ['Admin'], requestType: 'http', method: 'GET', url: 'https://api.test/users', auth: { type: 'inherit' } },
    ],
    activeId: '', openIds: [],
  });
  await page.addInitScript(autosave => {
    localStorage.setItem('kurlo.autosave.v1', String(autosave));
    const target = window as unknown as TokenWindow;
    target.tokenCalls = [];
    const answer = (method: string) => async (cfg: { oauth2GrantType: string; oauth2TokenURL: string; oauth2Username: string; oauth2ClientAuth: string; oauth2RefreshToken: string }) => {
      target.tokenCalls.push({ method, grant: cfg.oauth2GrantType, url: cfg.oauth2TokenURL, username: cfg.oauth2Username, clientAuth: cfg.oauth2ClientAuth, refreshToken: cfg.oauth2RefreshToken });
      if (method === 'device') {
        window.__kurloE2E.emit('oauth2:device-prompt', { userCode: 'ABCD-1234', verificationUri: 'https://auth.test/device', expiresIn: 600, interval: 5 });
        await new Promise<void>(done => { target.releaseToken = done; });
      }
      return { access_token: cfg.oauth2TokenURL.includes('prod') ? 'prod-token' : `${method}-token`, refresh_token: `${method}-refresh`, expires_in: 3600, token_type: 'Bearer', scope: '', error: '', error_description: '' };
    };
    Object.assign(target.go.api.App, {
      FetchOAuth2Token: answer('fetch'),
      RefreshOAuth2Token: answer('refresh'),
      AuthorizeOAuth2Device: answer('device'),
    });
  }, options.autosave ?? true);
  await page.goto('/');
}

async function openAuth(page: Page, folder = '') {
  const row = folder ? folderRow(page, folder) : collectionRow(page, 'Shop');
  await row.getByLabel(folder ? 'Folder menu' : 'Collection menu').click();
  await row.locator(folder ? '.folder-menu' : '.collection-menu').getByRole('button', { name: 'Settings' }).click();
  await page.locator('.collection-settings-shell').getByRole('tab', { name: /^Auth/ }).click();
}

async function choose(page: Page, label: string, option: string) {
  await page.locator('.collection-settings-shell').locator(`button[aria-label^="${label}:"]`).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

async function sendAndReadToken(page: Page, name: string) {
  await page.locator('.collection-list .collection-request').filter({ hasText: name }).click();
  const before = await page.evaluate(() => window.__kurloE2E.sentRequests.length);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.sentRequests.length)).toBeGreaterThan(before);
  return page.evaluate(() => window.__kurloE2E.sentRequests.at(-1)?.auth);
}

const tokenCalls = (page: Page) => page.evaluate(() => (window as unknown as TokenWindow).tokenCalls);

test('gets a password-grant token on a collection and sends it with inherited requests', async ({ page }, testInfo) => {
  await openShop(page);
  await openAuth(page);
  const shell = page.locator('.collection-settings-shell');
  await choose(page, 'Auth type', 'OAuth 2.0');
  await choose(page, 'Grant type', 'Password');
  await page.locator('#collection-oauth2-url').fill('{{oauth_url}}');
  await page.locator('#collection-oauth2-username').fill('{{admin_username}}');
  await page.locator('#collection-oauth2-password').fill('pw');
  await page.locator('#collection-oauth2-id').fill('shop-client');
  await choose(page, 'Client authentication method', 'Send client credentials in body');
  await shell.getByRole('button', { name: 'Get access token' }).click();
  await expect(shell.getByText('Token acquired')).toBeVisible();
  await expect(shell.getByRole('button', { name: 'Refresh token' })).toBeVisible();
  await reviewShot(page, { path: testInfo.outputPath('collection-oauth.png') });
  expect(await tokenCalls(page)).toEqual([{ method: 'fetch', grant: 'password', url: 'https://auth.test/token', username: 'alice', clientAuth: 'body', refreshToken: '' }]);
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.store.collections[0].defaults.auth?.oauth2Token)).toBe('fetch-token');
  expect(await sendAndReadToken(page, 'Orders')).toMatchObject({ type: 'oauth2', token: 'fetch-token' });
});

test('finishes a folder device sign-in after leaving its settings', async ({ page }, testInfo) => {
  await openShop(page);
  await openAuth(page, 'Admin');
  const shell = page.locator('.collection-settings-shell');
  await choose(page, 'Auth type', 'OAuth 2.0');
  await choose(page, 'Grant type', 'Device code');
  await page.locator('#collection-oauth2-device-url').fill('https://auth.test/device/code');
  await page.locator('#collection-oauth2-url').fill('{{oauth_url}}');
  await page.locator('#collection-oauth2-id').fill('shop-client');
  await shell.getByRole('button', { name: 'Start device sign-in' }).click();
  await expect(shell.getByText('ABCD-1234')).toBeVisible();
  await reviewShot(page, { path: testInfo.outputPath('folder-oauth-device.png') });

  await openAuth(page);
  await expect(page.getByText('ABCD-1234')).toHaveCount(0);
  await page.evaluate(() => (window as unknown as TokenWindow).releaseToken?.());
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.store.collections[0].folderDefaults?.[0]?.auth.oauth2Token)).toBe('device-token');
  expect(await sendAndReadToken(page, 'Users')).toMatchObject({ type: 'oauth2', token: 'device-token' });
});

test('keeps unsaved collection edits when a send refreshes the inherited token', async ({ page }) => {
  await openShop(page, { autosave: false, auth: {
    type: 'oauth2', oauth2GrantType: 'password', oauth2TokenURL: 'https://auth.test/token', oauth2ClientID: 'shop-client',
    oauth2Token: 'stale', bearerToken: 'stale', oauth2RefreshToken: 'saved-refresh', oauth2TokenExpiry: 1,
  } });
  await openAuth(page);
  await page.locator('#collection-oauth2-scope').fill('orders:read');
  expect(await sendAndReadToken(page, 'Orders')).toMatchObject({ token: 'refresh-token' });
  expect((await tokenCalls(page)).map(call => [call.method, call.refreshToken])).toEqual([['refresh', 'saved-refresh']]);

  await openAuth(page);
  await expect(page.locator('#collection-oauth2-scope')).toHaveValue('orders:read');
  await page.locator('.collection-workspace-head').getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.store.collections[0].defaults.auth))
    .toMatchObject({ oauth2Scope: 'orders:read', oauth2Token: 'refresh-token', oauth2RefreshToken: 'refresh-refresh' });
});

test('shares a profile between a collection and a request with a token for each environment', async ({ page }, testInfo) => {
  await openShop(page);
  await openAuth(page);
  const shell = page.locator('.collection-settings-shell');
  await choose(page, 'Auth type', 'OAuth 2.0');
  await choose(page, 'Grant type', 'Password');
  await page.locator('#collection-oauth2-url').fill('{{oauth_url}}');
  await page.locator('#collection-oauth2-username').fill('{{admin_username}}');
  await page.locator('#collection-oauth2-password').fill('pw');
  await page.locator('#collection-oauth2-id').fill('shop-client');
  await shell.getByRole('button', { name: 'Get access token' }).click();
  await expect(shell.getByText('Token acquired')).toBeVisible();
  await shell.getByRole('button', { name: 'Save as profile…' }).click();
  await page.getByRole('dialog').getByRole('textbox').fill('Admin');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(shell.locator('button[aria-label="OAuth 2.0 profile: Admin"]')).toBeVisible();
  await expect(shell.getByText('Token for dev', { exact: true })).toBeVisible();
  await expect(shell.getByText('Token acquired')).toBeVisible();
  await reviewShot(page, { path: testInfo.outputPath('oauth-profile.png') });

  expect(await sendAndReadToken(page, 'Orders')).toMatchObject({ type: 'oauth2', token: 'fetch-token' });
  const stored = await page.evaluate(() => {
    const store = window.__kurloE2E.store;
    return { profile: store.workspaces?.[0].oauth2Profiles?.[0], auth: store.collections[0].defaults.auth, tokens: store.oauth2Tokens };
  });
  expect(stored.profile).toMatchObject({ name: 'Admin', auth: { oauth2Username: '{{admin_username}}', oauth2Token: '' } });
  expect(stored.auth).toMatchObject({ type: 'oauth2', oauth2ProfileId: stored.profile!.id, oauth2TokenURL: '', oauth2Password: '', oauth2Token: '' });
  expect(stored.tokens?.[stored.profile!.id]).toMatchObject({ dev: { accessToken: 'fetch-token' } });

  await page.locator('.environment-select').click();
  await page.locator('.environment-menu-list').getByRole('button', { name: 'prod' }).click();
  expect(await sendAndReadToken(page, 'Orders')).toMatchObject({ token: 'prod-token' });
  expect((await tokenCalls(page)).map(call => [call.url, call.username])).toEqual([['https://auth.test/token', 'alice'], ['https://prod.test/token', 'root']]);

  await chooseRequestSection(page, 'Authorization');
  await page.getByLabel('Auth Type').click();
  await page.getByRole('option', { name: 'OAuth 2.0', exact: true }).click();
  await page.locator('button[aria-label^="OAuth 2.0 profile:"]').click();
  await page.getByRole('option', { name: 'Admin', exact: true }).click();
  await expect(page.getByText('Token for prod', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Profile actions' }).click();
  await reviewShot(page, { path: testInfo.outputPath('oauth-profile-menu.png') });
  await page.getByRole('menuitem', { name: 'Edit settings' }).click();
  await page.locator('#oauth2-profile-scope').fill('orders:read');
  await reviewShot(page, { path: testInfo.outputPath('oauth-profile-edit.png') });
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Token for prod: Kurlo gets it on the next send.')).toBeVisible();

  await page.getByRole('button', { name: 'Profile actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(page.getByRole('dialog')).toContainText('selected in 2 places');
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'This profile was deleted' })).toBeVisible();
  await reviewShot(page, { path: testInfo.outputPath('oauth-profile-deleted.png') });
  const sent = await page.evaluate(() => window.__kurloE2E.sentRequests.length);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText('The OAuth 2.0 profile of this request was deleted.').first()).toBeVisible();
  expect(await page.evaluate(() => window.__kurloE2E.sentRequests.length)).toBe(sent);
});

test('picks auth options with the keyboard after opening the list with the mouse', async ({ page }) => {
  await openShop(page);
  await page.locator('.collection-list .collection-request').filter({ hasText: 'Orders' }).click();
  await chooseRequestSection(page, 'Authorization');
  const authType = page.locator('button[aria-label^="Auth type:"]');
  await authType.click();
  await expect(authType).toBeFocused();
  await page.getByRole('option', { name: 'OAuth 2.0', exact: true }).click();
  const grant = page.locator('button[aria-label^="Grant type:"]');
  await grant.click();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(grant).toHaveText('Authorization code');
  await expect(page.locator('#oauth2-auth-url')).toBeVisible();
});
