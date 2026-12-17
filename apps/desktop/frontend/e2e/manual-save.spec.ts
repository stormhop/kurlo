import { expect, test } from '@playwright/test';
import { installKurloBridge } from './support/bridge';
import { collectionRow } from './support/actions';

test('keeps untouched requests clean after renaming their collection in manual-save mode', async ({ page }) => {
  await installKurloBridge(page, '', 'browser/e2e', false, {
    collections: [{ id: 'rename-collection', workspaceId: 'workspace-e2e', name: 'Before' }],
    requests: [{
      id: 'rename-request', name: 'Saved request', collectionId: 'rename-collection', collection: 'Before',
      requestType: 'http', method: 'GET', url: 'https://example.test/untouched',
    }],
    activeId: '', openIds: [],
  });
  await page.addInitScript(() => localStorage.setItem('kurlo.autosave.v1', 'false'));
  await page.goto('/');
  await collectionRow(page, 'Before').getByLabel('Collection menu').click();
  await collectionRow(page, 'Before').locator('.collection-menu').getByRole('button', { name: 'Settings' }).click();
  const head = page.locator('.collection-workspace-head');
  await head.getByRole('button', { name: 'Rename collection Before' }).click();
  await head.getByLabel('Collection name').fill('After');
  await head.getByLabel('Collection name').press('Enter');
  await expect(head.getByRole('heading', { level: 1 })).toHaveText('After');
  await page.locator('.collection-list .collection-request').filter({ hasText: 'Saved request' }).click();
  await expect(page.getByLabel('Request URL')).toHaveValue('https://example.test/untouched');
  const tab = page.locator('.saved-request-tab.active');
  await expect(tab).not.toHaveClass(/\bunsaved\b/);
  await tab.hover();
  await tab.getByLabel('Close tab').click();
  await expect(page.locator('.saved-request-tab .tab-title').filter({ hasText: 'Saved request' })).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.locator('.collection-list .collection-request').filter({ hasText: 'Saved request' }).click();
  await page.getByLabel('Request URL').fill('https://example.test/edited');
  await expect(tab).toHaveClass(/\bunsaved\b/);
  await tab.hover();
  await tab.getByLabel('Close tab').click();
  await expect(page.getByRole('dialog')).toContainText('Save changes to');
});

for (const [source, bodyContent] of [
  ['imported from Postman', JSON.stringify({ query: 'query Q($id: ID!) { country(code: $id) { name } }', variables: '{\n  "id": "DE"\n}' }, null, 2)],
  ['saved by an agent', JSON.stringify({ query: 'query Q($u: String!) { link(url: $u) }', variables: { u: 'https://x.test/?a=1&b=2' } }, null, 2).replace(/&/g, '\\u0026')],
  ['stored as compact JSON', JSON.stringify({ query: 'query { continents { code } }', variables: {} })],
] as const) {
  test(`keeps an untouched GraphQL request ${source} clean in manual-save mode`, async ({ page }) => {
    await installKurloBridge(page, '', 'browser/e2e', false, {
      collections: [{ id: 'gql-collection', workspaceId: 'workspace-e2e', name: 'GraphQL' }],
      requests: [
        { id: 'gql', name: 'Countries', collectionId: 'gql-collection', collection: 'GraphQL', folderPath: [], requestType: 'graphql', method: 'POST', url: 'https://example.test/graphql', auth: { type: 'none' }, bodyType: 'graphql', rawBodyType: 'json', bodyContent },
        { id: 'other', name: 'Other', collectionId: 'gql-collection', collection: 'GraphQL', folderPath: [], requestType: 'http', method: 'GET', url: 'https://example.test/other', auth: { type: 'none' } },
      ],
      activeId: 'gql', openIds: ['gql', 'other'],
    });
    await page.addInitScript(() => localStorage.setItem('kurlo.autosave.v1', 'false'));
    await page.goto('/');
    const tab = page.locator('.saved-request-tab', { hasText: 'Countries' });
    await expect(tab).toBeVisible();
    await page.locator('.saved-request-tab', { hasText: 'Other' }).getByRole('tab').click();
    await expect(page.getByLabel('Request URL')).toHaveValue('https://example.test/other');
    await tab.getByRole('tab').click();
    await expect(page.getByLabel('Request URL')).toHaveValue('https://example.test/graphql');
    await expect(tab).not.toHaveClass(/\bunsaved\b/);
    await page.locator('.request-editor-tabs-shell').getByRole('tab', { name: 'File' }).click();
    await expect(page.getByText('Request file', { exact: true })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(tab).not.toHaveClass(/\bunsaved\b/);
    await tab.hover();
    await tab.getByLabel('Close tab').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('.saved-request-tab .tab-title').filter({ hasText: 'Countries' })).toHaveCount(0);
  });
}

test('marks a GraphQL request changed when its query is edited in manual-save mode', async ({ page }) => {
  await installKurloBridge(page, '', 'browser/e2e', false, {
    collections: [{ id: 'gql-collection', workspaceId: 'workspace-e2e', name: 'GraphQL' }],
    requests: [{ id: 'gql', name: 'Countries', collectionId: 'gql-collection', collection: 'GraphQL', folderPath: [], requestType: 'graphql', method: 'POST', url: 'https://example.test/graphql', auth: { type: 'none' }, bodyType: 'graphql', rawBodyType: 'json', requestTab: 'query', bodyContent: JSON.stringify({ query: 'query { continents { code } }', variables: {} }) }],
    activeId: 'gql', openIds: ['gql'],
  });
  await page.addInitScript(() => localStorage.setItem('kurlo.autosave.v1', 'false'));
  await page.goto('/');
  const tab = page.locator('.saved-request-tab', { hasText: 'Countries' });
  await expect(tab).not.toHaveClass(/\bunsaved\b/);
  const query = page.getByTestId('graphql-query-editor').locator('.cm-content');
  await query.click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(' ');
  await page.keyboard.type('# edited');
  await expect(tab).toHaveClass(/\bunsaved\b/);
});
