import { collectionRow } from './support/actions';
import { installKurloBridge } from './support/bridge';
import { DOCS_VIEWPORT } from './support/config';
import { captureDocsScreenshot } from './support/screenshots';
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const shop = { id: 'col-shop', workspaceId: 'workspace-e2e', name: 'Shop API' };
const request = (id: string, name: string, method: string, url: string, folderPath: string[] = []) => ({
  id, collectionId: shop.id, collection: shop.name, folderPath, name, requestType: 'http', method, url, auth: { type: 'none' },
});

test.describe('Documentation screens', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize(DOCS_VIEWPORT);
  });

  test('shows where the time of a request went in the timeline', async ({ page }) => {
    await installKurloBridge(page, '', undefined, undefined, {
      collections: [shop],
      requests: [request('req-order', 'Get order', 'GET', 'https://api.shop.test/v1/orders/1042')],
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Get order' }).first().click();
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('200 OK')).toBeVisible();
    await page.setViewportSize({ width: 1200, height: 1300 });
    await page.getByRole('tab', { name: 'Timeline' }).click();
    const panel = page.locator('#response-panel-timeline');
    await expect(panel.locator('.timeline-events li')).toHaveCount(10);
    await expect(panel).toContainText('TLS 1.3');
    await page.locator('.response-area').evaluate(node => { node.scrollTop = 0; });
    await captureDocsScreenshot(page, 'response-timeline', page.locator('.response-area'));
  });

  test('previews an image from a JSON field', async ({ page }) => {
    const cover = readFileSync(join(import.meta.dirname, '../src/lib/assets/about-night.webp')).toString('base64');
    await installKurloBridge(page, JSON.stringify({ id: 'book_214', title: 'Night in the City', cover, pages: 48 }), undefined, false, {
      collections: [shop],
      requests: [request('req-book', 'Get book', 'GET', 'https://api.shop.test/large-response')],
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Get book' }).first().click();
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    const field = page.locator('.response-body-viewer .response-line').filter({ hasText: '"cover"' }).locator('.js');
    await expect(field).toBeVisible();
    await field.hover({ position: { x: 160, y: 8 } });
    const card = page.getByRole('dialog', { name: 'Decoded value' });
    await expect(card).toContainText('WebP image');
    await expect.poll(() => card.getByRole('img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await captureDocsScreenshot(page, 'response-image-preview');
  });

  test('finds and replaces a host across a collection', async ({ page }) => {
    await installKurloBridge(page, '', undefined, undefined, {
      collections: [shop],
      requests: [
        request('req-list', 'List orders', 'GET', 'https://staging.shop.test/v1/orders', ['Orders']),
        request('req-get', 'Get order', 'GET', 'https://staging.shop.test/v1/orders/:id', ['Orders']),
        request('req-refund', 'Refund order', 'POST', 'https://staging.shop.test/v1/orders/:id/refund', ['Orders']),
      ],
    });
    await page.goto('/');
    await collectionRow(page, 'Shop API').getByLabel('Collection menu').click();
    await page.getByRole('button', { name: 'Find and replace…' }).click();
    const dialog = page.getByRole('dialog', { name: 'Find and replace' });
    await dialog.getByLabel('Find', { exact: true }).fill('staging.shop.test');
    await dialog.getByLabel('Replace', { exact: true }).fill('{{host}}');
    await expect(dialog.getByRole('button', { name: 'Replace in request' })).toHaveCount(3);
    await captureDocsScreenshot(page, 'find-replace');
  });

  test('lists the environments pinned to a collection first in the switcher', async ({ page }) => {
    await installKurloBridge(page, '', undefined, undefined, {
      collections: [{ ...shop, environmentIds: ['env-shop-local', 'env-shop-staging'], defaultEnvironmentId: 'env-shop-local' }],
      requests: [request('req-list', 'List orders', 'GET', '{{baseUrl}}/v1/orders')],
      environments: [
        { id: 'env-shop-local', workspaceId: 'workspace-e2e', name: 'Shop · Local', values: [{ key: 'baseUrl', value: 'http://localhost:8080', enabled: true }] },
        { id: 'env-shop-staging', workspaceId: 'workspace-e2e', name: 'Shop · Staging', values: [{ key: 'baseUrl', value: 'https://staging.shop.test', enabled: true }] },
        { id: 'env-billing-local', workspaceId: 'workspace-e2e', name: 'Billing · Local', values: [] },
        { id: 'env-billing-prod', workspaceId: 'workspace-e2e', name: 'Billing · Production', values: [] },
      ],
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'List orders' }).first().click();
    const trigger = page.locator('.environment-select');
    await expect(trigger).toContainText('Shop · Local');
    await trigger.click();
    const menu = page.locator('.environment-menu');
    await expect(menu).toContainText('Other environments');
    await captureDocsScreenshot(page, 'environment-pinned-switcher');
  });

  test('shows the requests a collection run will send before it starts', async ({ page }) => {
    await installKurloBridge(page, '', undefined, undefined, {
      collections: [shop],
      requests: [
        request('req-login', 'Log in', 'POST', 'https://api.kurlo.test/login', ['Auth']),
        request('req-list', 'List orders', 'GET', 'https://api.kurlo.test/v1/orders', ['Orders']),
        request('req-get', 'Get order', 'GET', 'https://api.kurlo.test/v1/orders/1042', ['Orders']),
        request('req-refund', 'Refund order', 'POST', 'https://api.kurlo.test/v1/orders/1042/refund', ['Orders']),
      ],
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Collection runner', exact: true }).click();
    const runner = page.getByRole('region', { name: 'Collection runner' });
    await expect(runner.getByRole('heading', { level: 1 })).toHaveText('Shop API');
    await expect(runner.getByRole('button', { name: /Run 4 requests/ })).toBeVisible();
    await captureDocsScreenshot(page, 'collection-runner-setup');
  });
});
