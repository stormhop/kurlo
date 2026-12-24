import { expectResizeHandle, zoomToMaximum } from './support/layout';
import { installKurloBridge } from './support/bridge';
import { reviewShot } from './support/reviewShot';
import { captureDocsScreenshot } from './support/screenshots';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const repo = 'ssh://git@bitbucket.kurlo.test/arch/contracts.git';

function billing(version: string, extra: Record<string, unknown> = {}) {
  return {
    openapi: '3.1.0',
    info: { title: 'Billing API', version },
    servers: [{ url: 'https://billing.kurlo.test/v1' }],
    tags: [{ name: 'Invoices' }],
    paths: {
      '/invoices': {
        get: { tags: ['Invoices'], summary: 'List invoices', parameters: [{ name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 } }], responses: { 200: { description: 'Invoices', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Invoice' } } } } } } },
        post: { tags: ['Invoices'], summary: 'Create invoice', operationId: 'createInvoice', requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/NewInvoice' }, example: { orderId: 'o-1', amount: 1200 } } } }, responses: { 201: { description: 'Created', content: { 'application/json': { schema: { $ref: '#/components/schemas/Invoice' } } } }, 409: { description: 'Duplicate' } } },
      },
      ...extra,
    },
    components: {
      schemas: {
        NewInvoice: { type: 'object', required: ['orderId', 'amount'], properties: { orderId: { type: 'string', format: 'uuid', description: 'Order to bill' }, amount: { $ref: '#/components/schemas/Money' }, currency: { type: 'string', enum: ['EUR', 'USD'] } } },
        Invoice: { allOf: [{ $ref: '#/components/schemas/NewInvoice' }, { type: 'object', required: ['id'], properties: { id: { type: 'string', readOnly: true } } }] },
        Money: { type: 'integer', minimum: 0, description: 'Amount in cents' },
      },
    },
  };
}

function bigSpec() {
  const schemas: Record<string, unknown> = {};
  for (let i = 0; i < 800; i++) schemas[`Model${i}`] = { type: 'object', properties: { id: { type: 'string' }, next: { $ref: `#/components/schemas/Model${(i + 1) % 800}` } } };
  const paths: Record<string, unknown> = {};
  for (let i = 0; i < 1500; i++) {
    paths[`/resource${i}/{id}`] = {
      get: { tags: [`Area ${i % 30}`], summary: `Get resource ${i}`, responses: { 200: { description: 'ok', content: { 'application/json': { schema: { $ref: `#/components/schemas/Model${i % 800}` } } } } } },
      post: { tags: [`Area ${i % 30}`], summary: `Create resource ${i}`, responses: { 201: { description: 'ok' } } },
    };
  }
  return { openapi: '3.0.3', info: { title: 'Big API', version: '9.0.0' }, servers: [{ url: 'https://big.kurlo.test' }], paths, components: { schemas } };
}

const orders = {
  openapi: '3.0.3',
  info: { title: 'Orders API', version: '2.4.0' },
  servers: [{ url: 'https://orders.kurlo.test' }],
  paths: { '/orders': { get: { summary: 'List orders', responses: { 200: { description: 'ok' } } } } },
};

async function installApiSpecBridge(page: Page) {
  await installKurloBridge(page);
  await page.addInitScript(({ repo, specs }) => {
    type Call = (...args: unknown[]) => Promise<unknown>;
    const win = window as unknown as { go: { api: { App: Record<string, Call> } }; __apiSpecs: { head: string; silent: number; fetches: number; reads: Array<Record<string, string>>; inspected: string[]; big: unknown } };
    win.__apiSpecs = { head: '1.4.0', silent: 0, fetches: 0, reads: [], inspected: [], big: specs.big };
    const app = win.go.api.App;
    const versions = () => (win.__apiSpecs.head === '1.5.0' ? ['1.5.0', '1.4.0', '1.3.0'] : ['1.4.0', '1.3.0']);
    app.InspectAPISpecRepo = async (address, branch) => {
      win.__apiSpecs.inspected.push(address as string);
      if (address !== repo) return { repo: address, defaultBranch: '', branch: '', commit: '', branches: [], tags: [], candidates: [], fetchedAt: 0, error: 'The repository was not found, or your account cannot read it.' };
      return {
        repo, defaultBranch: 'main', branch: (branch as string) || 'main', commit: 'a1b2c3d4e5f6', branches: ['main', 'release/2.x'], tags: [], fetchedAt: Date.now(),
        candidates: [
          ...(branch === 'release/2.x' ? [{ path: 'big/openapi.yaml', kind: 'openapi', title: 'Big API', version: '9.0.0', formatVersion: '3.0.3', operations: 3000, refFiles: 0, referencedBy: 0 }] : []),
          { path: 'billing/openapi.yaml', kind: 'openapi', title: 'Billing API', version: '1.4.0', formatVersion: '3.1.0', operations: 2, refFiles: 1, referencedBy: 0 },
          { path: 'orders/openapi.yaml', kind: 'openapi', title: 'Orders API', version: '2.4.0', formatVersion: '3.0.3', operations: 1, refFiles: 0, referencedBy: 0 },
          { path: 'events/asyncapi.yaml', kind: 'asyncapi', title: 'Events', version: '1.0.0', formatVersion: '3.0.0', operations: 0, refFiles: 0, referencedBy: 0 },
          { path: 'shared/components.yaml', kind: 'shared', operations: 0, refFiles: 0, referencedBy: 1 },
        ],
      };
    };
    const base: Record<string, string> = {};
    app.ReadOpenAPIBaseSpec = async (id) => ({ content: base[id as string] ?? '', exists: (id as string) in base, path: 'openapi/spec.json' });
    app.WriteOpenAPIBaseSpec = async (id, content) => { base[id as string] = content as string; return ''; };
    app.DeleteOpenAPIBaseSpec = async (id) => { delete base[id as string]; return ''; };
    app.FetchAPISpecRepo = async () => { win.__apiSpecs.fetches++; return { follow: '', versions: [], head: '', fetchedAt: Date.now() }; };
    app.ListAPISpecVersions = async (location) => {
      const loc = location as { path: string; follow: string };
      if (loc.follow === 'branch') return { follow: 'branch', versions: [{ version: 'main', commit: 'c1', date: '2026-12-14T09:00:00Z', latest: true }, { version: 'release/2.x', commit: 'c2', date: '2026-12-01T09:00:00Z' }], head: 'main', fetchedAt: 1 };
      if (loc.path.startsWith('orders')) return { follow: 'version', versions: [{ version: '2.4.0', commit: 'o1', date: '2026-12-10T09:00:00Z', latest: true }], head: '2.4.0', fetchedAt: 1 };
      return { follow: 'version', versions: versions().map((version, index) => ({ version, commit: `b${index}`, date: '2026-12-1' + index + 'T09:00:00Z', latest: index === 0 })), head: win.__apiSpecs.head, fetchedAt: 1 };
    };
    app.ReadAPISpec = async (location) => {
      const loc = location as Record<string, string>;
      win.__apiSpecs.reads.push(loc);
      const isOrders = loc.path.startsWith('orders');
      const version = isOrders ? '2.4.0' : loc.version || win.__apiSpecs.head;
      if (loc.path.startsWith('big')) return { content: JSON.stringify(specs.big), title: 'Big API', version: '9.0.0', ref: 'main', commit: 'big', date: '2026-12-14T09:00:00Z', files: [loc.path], fetchedAt: Date.now() };
      const base = isOrders ? specs.orders : version === '1.5.0' ? specs.next : specs.current;
      const isHead = !isOrders && version === win.__apiSpecs.head;
      const doc = isHead && win.__apiSpecs.silent ? { ...base, info: { ...base.info, description: `silent ${win.__apiSpecs.silent}` } } : base;
      return { content: JSON.stringify(doc), title: doc.info.title, version, ref: 'main', commit: `commit-${version}-${isHead ? win.__apiSpecs.silent : 0}`, date: '2026-12-14T09:00:00Z', files: [loc.path], fetchedAt: Date.now() };
    };
  }, { repo, specs: { big: bigSpec(), current: billing('1.4.0'), next: billing('1.5.0', { '/refunds': { post: { tags: ['Invoices'], summary: 'Refund invoice', responses: { 201: { description: 'ok' } } } } }), orders } });
}

async function openSpecs(page: Page) {
  await page.getByRole('button', { name: 'Collections', exact: true }).click();
}

async function addContracts(page: Page) {
  await page.goto('/');
  await openSpecs(page);
  await page.getByRole('button', { name: 'Add specs', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add specs' });
  await dialog.getByPlaceholder('ssh://git@bitbucket.example.com/team/contracts.git').fill(repo);
  await dialog.getByRole('button', { name: 'Find specs' }).click();
  await expect(dialog.getByText('Connected with your git access.')).toBeVisible();
  return dialog;
}

test('adds specs from a Git repository, links collections and reads the reference', async ({ page }) => {
  await installApiSpecBridge(page);
  const dialog = await addContracts(page);
  await expect(dialog.getByRole('radio', { name: 'Version' })).toHaveAttribute('aria-checked', 'true');
  await expect(dialog.getByRole('checkbox', { name: /billing\/openapi\.yaml/ })).toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: /events\/asyncapi\.yaml/ })).not.toBeChecked();
  await expect(dialog.getByText('Shared file, fetched with the spec that references it')).toBeVisible();
  await reviewShot(dialog, { path: test.info().outputPath('api-specs-add.png') });
  await captureDocsScreenshot(page, 'api-specs-add');
  await dialog.getByRole('button', { name: 'Add 2 specs' }).click();
  await expect(dialog).toBeHidden();

  const store = () => page.evaluate(() => window.__kurloE2E.store);
  await expect.poll(async () => (await store()).workspaces?.[0]?.apiSpecs?.specs?.map(spec => [spec.id, spec.path, spec.version])).toEqual([
    ['billing', 'billing/openapi.yaml', '1.4.0'],
    ['orders', 'orders/openapi.yaml', '2.4.0'],
  ]);
  const saved = await store();
  expect(saved.workspaces?.[0]?.apiSpecs?.sources).toEqual([{ id: 'contracts', name: 'contracts', git: repo, follow: 'version' }]);
  expect(saved.collections.map(collection => [collection.name, collection.openapi?.spec])).toEqual(expect.arrayContaining([['Billing API', 'billing'], ['Orders API', 'orders']]));

  const sidebar = page.locator('.apispec-sidebar');
  await expect(sidebar.getByRole('button', { name: /^contracts/ })).toBeVisible();
  await sidebar.getByRole('button', { name: /billing\/openapi\.yaml/ }).click();
  const reference = page.getByLabel('API reference');
  await expect(reference.getByRole('heading', { name: 'Billing API' })).toBeVisible();
  await expect(reference.getByText('2 of 2 operations have a request')).toBeVisible();
  await reference.getByRole('navigation', { name: 'Operations' }).getByRole('button', { name: /Create invoice/ }).click();
  const body = reference.getByRole('table', { name: 'Body fields' });
  await expect(body.getByText('orderId')).toBeVisible();
  await expect(body.getByText('string · uuid')).toBeVisible();
  await expect(body.getByText('One of')).toBeVisible();
  await reviewShot(page, { path: test.info().outputPath('api-specs-reference.png') });
  await captureDocsScreenshot(page, 'api-specs-reference');

  await body.getByRole('button', { name: 'Money' }).click();
  await expect(reference.getByRole('heading', { name: 'Money' })).toBeVisible();
  await expect(reference.getByRole('complementary', { name: 'Where it is used' }).getByRole('button', { name: /POST \/invoices/ })).toBeVisible();

  await reference.getByRole('tab', { name: 'Operations' }).click();
  await reference.getByRole('navigation', { name: 'Operations' }).getByRole('button', { name: /Create invoice/ }).click();
  await reference.getByRole('button', { name: 'Try it' }).click();
  await expect(page.getByRole('tab', { name: /Create invoice/ })).toBeVisible();
});

test('pins a newer info.version and warns about a silent contract change', async ({ page }) => {
  await installApiSpecBridge(page);
  const dialog = await addContracts(page);
  await dialog.getByRole('checkbox', { name: /orders\/openapi\.yaml/ }).uncheck();
  await dialog.getByRole('checkbox', { name: 'Create a collection for each spec' }).uncheck();
  await dialog.getByRole('button', { name: 'Add 1 spec' }).click();
  await expect(dialog).toBeHidden();
  const reference = page.getByLabel('API reference');
  await expect(reference.getByRole('heading', { name: 'Billing API' })).toBeVisible();
  await expect(reference.getByText('No collection uses this spec yet.')).toBeVisible();

  await page.evaluate(() => { (window as unknown as { __apiSpecs: { head: string } }).__apiSpecs.head = '1.5.0'; });
  await page.locator('.apispec-sidebar').getByRole('button', { name: /^contracts/ }).click();
  const source = page.locator('.apispec-source');
  await source.getByRole('button', { name: 'Fetch now' }).click();
  await expect(source.getByText('1.5.0 available')).toBeVisible();
  await reviewShot(page, { path: test.info().outputPath('api-specs-source.png') });
  await captureDocsScreenshot(page, 'api-specs-source');

  await source.getByRole('button', { name: 'Review 1.5.0' }).click();
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.store.workspaces?.[0]?.apiSpecs?.specs?.[0]?.version)).toBe('1.5.0');
  await expect(source.getByText('1.5.0 available')).toBeHidden();

  await page.locator('.apispec-sidebar').getByRole('button', { name: /billing\/openapi\.yaml/ }).click();
  await expect(reference.getByRole('button', { name: /Refund invoice/ })).toBeVisible();
  await reference.getByRole('button', { name: 'Version' }).click();
  await page.getByRole('option', { name: /1\.3\.0/ }).click();
  await expect(reference.getByText('You are reading 1.3.0. The workspace is pinned to 1.5.0.')).toBeVisible();
  await expect(reference.getByRole('button', { name: /Refund invoice/ })).toBeHidden();
  await reference.getByRole('button', { name: 'Back to 1.5.0' }).click();
  await expect(reference.getByRole('button', { name: /Refund invoice/ })).toBeVisible();
});

test('keeps status codes and field types whole in the smallest window at the largest zoom', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 680 });
  await installApiSpecBridge(page);
  const dialog = await addContracts(page);
  await dialog.getByRole('checkbox', { name: /orders\/openapi\.yaml/ }).uncheck();
  await dialog.getByRole('button', { name: 'Add 1 spec' }).click();
  await expect(dialog).toBeHidden();
  await page.locator('.apispec-sidebar').getByRole('button', { name: /^Billing API/ }).click();
  await zoomToMaximum(page);
  const reference = page.getByLabel('API reference');
  await reference.locator('.apiref-op').filter({ hasText: 'List invoices' }).click();
  const status = reference.locator('.apiref-status').first();
  await expect(status).toHaveText('200');
  expect(await status.evaluate(node => node.getClientRects().length === 1 && node.clientHeight < 2 * parseFloat(getComputedStyle(node).fontSize))).toBe(true);
  await reviewShot(page, { path: join(process.env.KURLO_E2E_ARTIFACT_DIR ?? tmpdir(), 'kurlo-overflow-api.png') });
  const main = await reference.locator('.apiref-main').boundingBox();
  for (const type of await reference.locator('.apiref-main .apiref-type').all()) {
    const box = await type.evaluate(node => { const range = document.createRange(); range.selectNodeContents(node); return range.getBoundingClientRect().right; });
    expect(box).toBeLessThanOrEqual(main!.x + main!.width);
  }
});

test('reports a repository that cannot be read', async ({ page }) => {
  await installApiSpecBridge(page);
  await page.goto('/');
  await openSpecs(page);
  await page.getByRole('button', { name: 'Add specs', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add specs' });
  await dialog.getByPlaceholder('ssh://git@bitbucket.example.com/team/contracts.git').fill('ssh://git@bitbucket.kurlo.test/arch/missing.git');
  await dialog.getByRole('button', { name: 'Find specs' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('The repository was not found, or your account cannot read it.');
  await expect(dialog.getByRole('button', { name: /Add .*spec/ })).toBeDisabled();
});

test('warns about a silent change on the branch head while an older version is pinned', async ({ page }) => {
  await installApiSpecBridge(page);
  const dialog = await addContracts(page);
  await dialog.getByRole('checkbox', { name: /orders\/openapi\.yaml/ }).uncheck();
  await dialog.getByRole('checkbox', { name: 'Create a collection for each spec' }).uncheck();
  await dialog.getByRole('button', { name: 'Add 1 spec' }).click();
  await expect(dialog).toBeHidden();
  const sidebar = page.locator('.apispec-sidebar');
  await sidebar.getByRole('button', { name: /^contracts/ }).click();
  const source = page.locator('.apispec-source');
  await page.evaluate(() => { (window as unknown as { __apiSpecs: { head: string } }).__apiSpecs.head = '1.5.0'; });
  await source.getByRole('button', { name: 'Fetch now' }).click();
  await expect(source.getByText('1.5.0 available')).toBeVisible();
  await page.evaluate(() => { (window as unknown as { __apiSpecs: { silent: number } }).__apiSpecs.silent = 1; });
  await source.getByRole('button', { name: 'Fetch now' }).click();
  await expect(source.getByText('1.5.0 available · 1.5.0 changed without a new version')).toBeVisible();
  await expect(source.getByText('Billing API changed, version did not.')).toBeVisible();
  await expect(sidebar.locator('.apispec-sidebar-dot[data-kind="warning"]')).toHaveCount(1);
  await reviewShot(page, { path: test.info().outputPath('api-specs-silent.png') });
  await expect(page.locator('.notice[data-kind="danger"]')).toHaveCount(0);
  await source.getByRole('button', { name: 'Mark as seen' }).click();
  await expect(source.getByText('Billing API changed, version did not.')).toBeHidden();
  await expect(source.getByText('1.5.0 available', { exact: true })).toBeVisible();

  await sidebar.getByRole('button', { name: 'Hide specs of contracts' }).click();
  await expect(sidebar.getByRole('button', { name: /billing\/openapi\.yaml/ })).toBeHidden();
  await expect(sidebar.getByRole('button', { name: /^contracts.*1 spec/ })).toBeVisible();
  await reviewShot(sidebar, { path: test.info().outputPath('api-specs-sidebar-collapsed.png') });
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('kurlo.apiSpecs.sidebar.v1') ?? '{}'))).toEqual({ sources: ['contracts'] });
  const specList = page.getByRole('button', { name: 'Spec list' });
  await expect(specList.getByRole('img', { name: 'Some specs need attention' })).toHaveCount(0);
  await specList.click();
  await expect(specList).toHaveAttribute('aria-expanded', 'false');
  await expect(sidebar).toHaveCount(0);
  await expect(specList.getByRole('img', { name: 'Some specs need attention' })).toBeVisible();
});

test('keeps the error of a broken spec still while it is read again and recovers with Try again', async ({ page }) => {
  await installApiSpecBridge(page);
  await page.addInitScript(() => {
    const win = window as unknown as { go: { api: { App: Record<string, (...args: unknown[]) => Promise<unknown>> } }; __specBroken: boolean; __specReads: number };
    win.__specBroken = true;
    win.__specReads = 0;
    const read = win.go.api.App.ReadAPISpec;
    win.go.api.App.ReadAPISpec = async (...args) => {
      win.__specReads++;
      await new Promise(resolve => setTimeout(resolve, 60));
      return win.__specBroken ? { content: '', title: '', version: '', ref: '', commit: '', date: '', files: [], fetchedAt: 0, error: 'yaml: line 8: mapping values are not allowed in this context' } : read(...args);
    };
  });
  const dialog = await addContracts(page);
  await dialog.getByRole('checkbox', { name: /orders\/openapi\.yaml/ }).uncheck();
  await dialog.getByRole('checkbox', { name: 'Create a collection for each spec' }).uncheck();
  await dialog.getByRole('button', { name: 'Add 1 spec' }).click();
  await page.getByRole('dialog', { name: 'Some specs could not be read' }).getByRole('button', { name: 'OK' }).click();
  await expect(dialog).toBeHidden();
  await page.locator('.apispec-sidebar').getByRole('button', { name: /^Billing API/ }).click();
  const reference = page.getByLabel('API reference');
  const alert = reference.getByRole('alert');
  await expect(alert).toContainText('Could not read the spec');
  await expect(alert).toContainText('yaml: line 8');
  await expect(reference.getByRole('tablist', { name: 'Reference view' })).toHaveCount(0);
  await reviewShot(page, { path: join(process.env.KURLO_E2E_ARTIFACT_DIR ?? tmpdir(), 'kurlo-spec-error.png') });

  const reads = await page.evaluate(() => {
    const win = window as unknown as { __specReads: number; __specFlashes: number };
    win.__specFlashes = 0;
    new MutationObserver(records => { win.__specFlashes += records.filter(record => record.removedNodes.length || record.addedNodes.length).length; }).observe(document.querySelector('.apiref')!, { childList: true, subtree: true });
    return win.__specReads;
  });
  await alert.getByRole('button', { name: 'Try again' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __specReads: number }).__specReads)).toBeGreaterThan(reads);
  await expect(alert.getByRole('button', { name: 'Try again' })).toBeEnabled();
  expect(await page.evaluate(() => (window as unknown as { __specFlashes: number }).__specFlashes)).toBe(0);

  await page.evaluate(() => { (window as unknown as { __specBroken: boolean }).__specBroken = false; });
  await alert.getByRole('button', { name: 'Try again' }).click();
  await expect(reference.getByRole('button', { name: /Create invoice/ }).first()).toBeVisible();
  await expect(alert).toHaveCount(0);
});

test('keeps the dialog in place while another branch loads, and stays smooth on a large spec', async ({ page }) => {
  await installApiSpecBridge(page);
  await page.addInitScript(() => {
    const app = (window as unknown as { go: { api: { App: Record<string, (...args: unknown[]) => Promise<unknown>> } } }).go.api.App;
    const inspect = app.InspectAPISpecRepo;
    app.InspectAPISpecRepo = async (...args) => {
      if (args[1]) await new Promise(resolve => setTimeout(resolve, 400));
      return inspect(...args);
    };
  });
  const dialog = await addContracts(page);
  await dialog.getByRole('button', { name: 'Branch' }).click();
  await page.getByRole('option', { name: 'release/2.x' }).click();
  await expect(dialog.getByRole('group', { name: 'Specs found' })).toHaveAttribute('aria-busy', 'true');
  await expect(dialog.getByRole('checkbox', { name: /billing\/openapi\.yaml/ })).toBeVisible();
  await expect(dialog.getByText('Connected with your git access.')).toBeVisible();
  await expect(dialog.getByRole('checkbox', { name: /big\/openapi\.yaml/ })).toBeVisible();
  await dialog.getByRole('checkbox', { name: /billing\/openapi\.yaml/ }).uncheck();
  await dialog.getByRole('checkbox', { name: /orders\/openapi\.yaml/ }).uncheck();
  await dialog.getByRole('checkbox', { name: 'Create a collection for each spec' }).uncheck();
  await dialog.getByRole('button', { name: 'Add 1 spec' }).click();
  await expect(dialog).toBeHidden();

  const reference = page.getByLabel('API reference');
  await expect(reference.getByRole('heading', { name: 'Big API' })).toBeVisible();
  const rendered = await reference.locator('.apiref-op').count();
  expect(rendered).toBeLessThan(150);
  const nav = reference.getByRole('list', { name: 'Operations list' });
  const frame = await nav.evaluate(async element => {
    const started = performance.now();
    for (let step = 0; step < 20; step++) {
      element.scrollTop += 800;
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
    return (performance.now() - started) / 20;
  });
  expect(frame).toBeLessThan(80);
  await nav.evaluate(element => { element.scrollTop = element.scrollHeight; });
  await expect(reference.getByRole('button', { name: /Create resource 1499/ })).toBeInViewport();
  expect(await nav.evaluate(element => element.scrollHeight - element.scrollTop - element.clientHeight)).toBeLessThan(2);
  await reference.getByPlaceholder('Filter operations').fill('resource 1499');
  await reference.getByRole('button', { name: /Get resource 1499/ }).click();
  await expect(reference.getByRole('heading', { name: 'Get resource 1499' })).toBeVisible();
  await reference.getByRole('tab', { name: 'Schemas' }).click();
  await expect(reference.getByRole('heading', { name: 'Model0' })).toBeVisible();
  await expect(reference.getByRole('complementary', { name: 'Where it is used' }).getByRole('button').first()).toBeVisible();

  await page.setViewportSize({ width: 900, height: 700 });
  await reference.getByRole('tab', { name: 'Operations' }).click();
  await expect(reference.getByRole('tab', { name: 'Operations' })).toHaveAttribute('aria-selected', 'true');
  await expect(reference.getByRole('tab', { name: 'Schemas' })).toHaveAttribute('aria-selected', 'false');
  const aside = reference.getByRole('complementary', { name: 'Use this operation' });
  const main = reference.locator('.apiref-main');
  const asideBox = await aside.boundingBox();
  const mainBox = await main.boundingBox();
  expect(asideBox && mainBox && asideBox.y >= mainBox.y + mainBox.height - 1).toBe(true);
  await reviewShot(page, { path: test.info().outputPath('api-specs-narrow.png') });
});

test('resizes the operations list and keeps coverage dots off the names', async ({ page }) => {
  await installApiSpecBridge(page);
  const dialog = await addContracts(page);
  await dialog.getByRole('button', { name: 'Add 2 specs' }).click();
  await expect(dialog).toBeHidden();
  const sidebar = page.locator('.apispec-sidebar');
  await sidebar.getByRole('button', { name: /billing\/openapi\.yaml/ }).click();
  const reference = page.getByLabel('API reference');
  await expect(reference.getByText('2 of 2 operations have a request')).toBeVisible();

  const expand = sidebar.getByRole('button', { name: 'Hide specs of contracts' });
  await page.mouse.move(0, 0);
  await expect(expand).toHaveAttribute('aria-expanded', 'true');
  expect(await expand.evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgba(0, 0, 0, 0)');

  const nav = reference.getByRole('navigation', { name: 'Operations' });
  const op = nav.getByRole('button', { name: /List invoices/ });
  const gap = await op.evaluate(element => {
    const name = element.querySelector('.apiref-op-name')!.getBoundingClientRect();
    const dot = element.querySelector('.apiref-cover')!.getBoundingClientRect();
    return { dotGap: dot.left - name.right, rightEdge: element.getBoundingClientRect().right - dot.right };
  });
  expect(gap.dotGap).toBeGreaterThanOrEqual(4);
  expect(gap.rightEdge).toBeLessThan(16);

  const before = (await nav.boundingBox())!.width;
  const handle = reference.getByRole('separator', { name: 'Resize operations list' });
  await expectResizeHandle(handle, 'vertical');
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await nav.boundingBox())!.width).toBeGreaterThan(before + 100);
  const stored = Number(await page.evaluate(() => localStorage.getItem('kurlo.apiReference.navWidth.v1')));
  expect(stored).toBeGreaterThan(18);

  await handle.focus();
  await page.keyboard.press('Home');
  await expect(handle).toHaveAttribute('aria-valuenow', '13');

  const tryIt = reference.getByRole('button', { name: 'Try it' });
  const tryBox = (await tryIt.boundingBox())!;
  const endpointBox = (await reference.locator('.apiref-endpoint').boundingBox())!;
  expect(tryBox.width).toBeLessThan(120);
  expect(Math.abs(tryBox.y + tryBox.height / 2 - (endpointBox.y + endpointBox.height / 2))).toBeLessThan(2);

  const aside = reference.getByRole('complementary', { name: 'Use this operation' });
  const asideBefore = (await aside.boundingBox())!.width;
  const asideHandle = reference.getByRole('separator', { name: 'Resize operation details' });
  await expectResizeHandle(asideHandle, 'vertical');
  const asideHandleBox = (await asideHandle.boundingBox())!;
  await page.mouse.move(asideHandleBox.x + asideHandleBox.width / 2, asideHandleBox.y + 40);
  await page.mouse.down();
  await page.mouse.move(asideHandleBox.x + asideHandleBox.width / 2 - 80, asideHandleBox.y + 40, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await aside.boundingBox())!.width).toBeGreaterThan(asideBefore + 60);
  expect(Number(await page.evaluate(() => localStorage.getItem('kurlo.apiReference.asideWidth.v1')))).toBeGreaterThan(19);
  await reviewShot(page, { path: test.info().outputPath('api-specs-nav-resize.png') });

  await reference.getByRole('tab', { name: 'Schemas' }).click();
  const schema = reference.getByRole('navigation', { name: 'Schemas' }).getByRole('button', { name: 'NewInvoice' });
  await expect(schema).toBeVisible();
  expect(await schema.locator('.apiref-op-name').evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  await expect(reference.getByRole('separator', { name: 'Resize schemas list' })).toHaveAttribute('aria-valuenow', '13');
});

test('lists 150 specs under the collections in one scroll and keeps their header in reach', async ({ page }) => {
  const sources = ['contracts', 'payments-specs', 'platform-api'].map((name, i) => ({ id: `src${i}`, name, git: `ssh://git@bitbucket.kurlo.test/arch/repo${i}.git`, follow: 'version' }));
  const specs = Array.from({ length: 150 }, (_, i) => ({ id: `spec${i}`, name: `Service ${i}`, source: `src${i % 3}`, path: `services/service-${i}/openapi.yaml`, version: `1.${i}.0` }));
  const collections = Array.from({ length: 60 }, (_, i) => ({ id: `col${i}`, workspaceId: 'workspace-e2e', name: `Collection ${i}`, filesystemName: `Collection-${i}`, description: '', collapsed: i !== 0, defaults: {}, ...(i === 50 ? { openapi: { source: '', spec: 'spec140' } } : {}) }));
  const requests = Array.from({ length: 12 }, (_, i) => ({ id: `req${i}`, collectionId: 'col0', name: `Request ${i}`, method: 'GET', url: `https://api.kurlo.test/r${i}` }));
  await installKurloBridge(page, '', 'browser/e2e', false, { workspaces: [{ id: 'workspace-e2e', name: 'E2E Workspace', filesystemName: 'E2E-Workspace', description: '', apiSpecs: { sources, specs } }], collections, requests });
  await page.goto('/');
  const tree = page.locator('.collection-list');
  const section = page.locator('.apispec-sidebar');
  const collectionList = page.getByRole('button', { name: 'Collection list' });
  const specList = page.getByRole('button', { name: 'Spec list' });
  const specsHead = page.locator('.sidebar-specs-head');
  const bottomOf = async (locator: Locator) => { const box = (await locator.boundingBox())!; return box.y + box.height; };
  const treeBottom = await bottomOf(tree);
  const treeTop = (await tree.boundingBox())!.y;

  await expect(collectionList).toHaveAttribute('aria-expanded', 'true');
  await expect(specList).toContainText('150');
  expect(Math.abs(await bottomOf(specsHead) - treeBottom)).toBeLessThan(3);
  await reviewShot(page, { path: test.info().outputPath('sidebar-specs-pinned.png') });
  await tree.evaluate(element => { element.scrollTop = 300; });
  await expect.poll(async () => Math.abs((await collectionList.boundingBox())!.y - treeTop)).toBeLessThan(2);
  await reviewShot(page, { path: test.info().outputPath('sidebar-collections-sticky.png') });

  await specList.click();
  await expect(specList).toHaveAttribute('aria-expanded', 'true');
  await expect(section.getByRole('button', { name: /^Service 0 services\/service-0\/openapi\.yaml/ })).toBeInViewport();
  await expect.poll(async () => Math.abs((await specsHead.boundingBox())!.y - treeTop)).toBeLessThan(2);
  await expect(specList).not.toContainText('150');
  await expect(section.locator('.apispec-sidebar-hint')).toHaveCount(0);
  await tree.evaluate(element => { element.scrollTop = element.scrollHeight; });
  await expect(section.getByRole('button', { name: /^Service 149 / })).toBeInViewport();
  await expect.poll(async () => Math.abs((await specsHead.boundingBox())!.y - treeTop)).toBeLessThan(2);
  expect(await section.locator('[data-spec-id]').count()).toBeLessThan(150);
  await reviewShot(page, { path: test.info().outputPath('sidebar-specs-end.png') });

  const place = await tree.evaluate(element => element.scrollTop);
  await page.getByRole('button', { name: 'Environments', exact: true }).click();
  await expect(tree).toHaveCount(0);
  await page.getByRole('button', { name: 'Collections', exact: true }).click();
  await expect.poll(() => tree.evaluate(element => element.scrollTop)).toBe(place);

  await specList.click();
  await expect(specList).toHaveAttribute('aria-expanded', 'false');
  await expect(section).toHaveCount(0);
  await expect(specList).toContainText('150');
  await collectionList.click();
  await expect(collectionList).toHaveAttribute('aria-expanded', 'false');
  await expect(collectionList).toContainText('60');
  await expect(tree.locator('.collection-folder')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('kurlo.sidebar.collapsedSections.v1') ?? '[]'))).toEqual(['specs', 'collections']);
  await specList.click();
  await expect(section.locator('[data-spec-id="spec0"]')).toBeInViewport();
  await collectionList.click();
  await expect(tree.locator('.collection-folder').first()).toBeVisible();

  const filter = page.getByRole('textbox', { name: 'Filter requests and specs' });
  await filter.fill('service-14');
  await expect(section.locator('[data-spec-id]')).toHaveCount(11);
  await expect(section.locator('.apispec-sidebar-source')).toHaveCount(0);
  await expect(collectionList).toHaveCount(0);
  await filter.fill('Request 1');
  await expect(tree.locator('.collection-title').filter({ hasText: 'Request 11' })).toBeVisible();
  await expect(tree.locator('.collection-title').filter({ hasText: 'Request 2' })).toHaveCount(0);
  await expect(tree.locator('.collection-title .match-text').first()).toHaveText('Request 1');
  await expect(specsHead).toHaveCount(0);
  await filter.fill('ice 1');
  await expect(section.locator('.match-text').first()).toHaveText('ice 1');
  await filter.fill('nothing like this');
  await expect(page.getByText('Nothing matches this filter')).toBeVisible();
  await filter.fill('');

  const linked = page.locator('.collection-folder').filter({ hasText: 'Collection 50' });
  await tree.evaluate(element => { element.scrollTop = 1500; });
  await linked.hover();
  await linked.getByRole('button', { name: 'Show the spec of Collection 50' }).click();
  const spec = section.locator('[data-spec-id="spec140"]');
  await expect(spec).toBeInViewport();
  await expect(spec).toHaveClass(/active/);
  await spec.hover();
  await reviewShot(page, { path: test.info().outputPath('api-specs-many.png') });
  await spec.getByRole('button', { name: 'Show the collection of Service 140' }).click();
  await expect(linked).toBeInViewport();
});

test('keeps the menus of both section headers above the rows and selects requests under the sticky header', async ({ page }) => {
  const requests = Array.from({ length: 60 }, (_, i) => ({ id: `req${i}`, collectionId: 'col0', name: `Request ${i}`, method: 'GET', url: `https://api.kurlo.test/r${i}`, ...(i < 2 ? { pinned: true } : {}) }));
  const apiSpecs = { sources: [{ id: 'contracts', name: 'contracts', git: repo, follow: 'version' }], specs: [{ id: 'billing', name: 'Billing API', source: 'contracts', path: 'billing/openapi.yaml', version: '1.4.0' }] };
  await installKurloBridge(page, '', 'browser/e2e', false, { workspaces: [{ id: 'workspace-e2e', name: 'E2E Workspace', filesystemName: 'E2E-Workspace', description: '', apiSpecs }], collections: [{ id: 'col0', workspaceId: 'workspace-e2e', name: 'Orders', filesystemName: 'Orders', description: '', collapsed: false, defaults: {} }], requests });
  await page.goto('/');
  const tree = page.locator('.collection-list');
  await tree.evaluate(element => { element.scrollTop = 500; });
  for (const name of ['Collection tree menu', 'Specs tree menu']) {
    await page.getByRole('button', { name }).click();
    const menu = page.getByRole('menu', { name });
    expect(await menu.evaluate(node => node.parentElement === document.body)).toBe(true);
    for (const item of await menu.locator('button').all()) {
      expect(await item.evaluate(node => { const box = node.getBoundingClientRect(); return node.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)); })).toBe(true);
    }
    await reviewShot(page, { path: test.info().outputPath(`${name.replaceAll(' ', '-')}.png`) });
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
  }
  const row = (name: string) => tree.locator('.collection-request').filter({ hasText: name });
  await row('Request 20').click();
  await row('Request 22').click({ modifiers: ['Shift'] });
  await expect(page.getByRole('status', { name: 'Request selection' })).toBeInViewport();
  await expect(page.getByRole('status', { name: 'Request selection' })).toContainText('3 selected');
});

test('holds the Specs header still to the end of the list and opens the group in view', async ({ page }) => {
  const collections = Array.from({ length: 40 }, (_, i) => ({ id: `col${i}`, workspaceId: 'workspace-e2e', name: `Collection ${i}`, filesystemName: `Collection-${i}`, description: '', collapsed: true, defaults: {} }));
  const apiSpecs = { sources: [{ id: 'contracts', name: 'contracts', git: repo, follow: 'version' }], specs: [{ id: 'billing', name: 'Billing API', source: 'contracts', path: 'billing/openapi.yaml', version: '1.4.0' }] };
  await installKurloBridge(page, '', 'browser/e2e', false, { workspaces: [{ id: 'workspace-e2e', name: 'E2E Workspace', filesystemName: 'E2E-Workspace', description: '', apiSpecs }], collections, requests: [] });
  await page.addInitScript(() => {
    localStorage.setItem('kurlo.sidebar.collapsedSections.v1', '["specs"]');
    const scale = new URLSearchParams(location.search).get('scale');
    if (scale) localStorage.setItem('kurlo.uiScale.v1', scale);
  });
  const specList = page.getByRole('button', { name: 'Spec list' });
  const tree = page.locator('.collection-list');
  for (const scale of ['1', '1.1', '1.25', '0.9']) {
    await page.goto(`/?scale=${scale}`);
    await expect(specList).toBeVisible();
    for (const height of [701, 702, 703, 717]) {
      await page.setViewportSize({ width: 1280, height });
      const tops = await tree.evaluate(async list => {
        const head = document.querySelector('.sidebar-specs-head')!;
        const seen: number[] = [];
        for (const back of [200, 40, 9, 3, 2, 1, 0]) {
          list.scrollTop = list.scrollHeight - list.clientHeight - back;
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          seen.push(head.getBoundingClientRect().top - list.getBoundingClientRect().bottom);
        }
        return seen;
      });
      expect(Math.max(...tops) - Math.min(...tops), `${scale} at ${height}: ${tops.join(' ')}`).toBeLessThan(0.1);
    }
  }
  await expect(specList.locator('.chevron')).toHaveCSS('transform', /matrix\(0, -1, 1, 0/);
  await specList.click();
  await expect(specList.locator('.chevron')).toHaveCSS('transform', 'none');
  await expect(page.locator('[data-spec-id="billing"]')).toBeInViewport({ ratio: 0.9 });
});

test('offers source and spec actions from the row menus and the tree menu', async ({ page }) => {
  await installApiSpecBridge(page);
  const dialog = await addContracts(page);
  await dialog.getByRole('checkbox', { name: 'Create a collection for each spec' }).uncheck();
  await dialog.getByRole('button', { name: 'Add 2 specs' }).click();
  await expect(dialog).toBeHidden();
  const section = page.locator('.apispec-sidebar');
  const billingRow = section.locator('[data-spec-id="billing"]');

  await page.evaluate(() => { (window as unknown as { __apiSpecs: { head: string } }).__apiSpecs.head = '1.5.0'; });
  const treeMenu = page.getByRole('button', { name: 'Specs tree menu' });
  await treeMenu.click();
  await page.getByRole('menuitem', { name: 'Fetch all sources' }).click();
  await expect(billingRow.locator('.apispec-sidebar-dot[data-kind="warning"]')).toBeVisible();

  await billingRow.getByRole('button', { name: /billing\/openapi\.yaml/ }).click({ button: 'right' });
  const menu = billingRow.locator('.request-menu');
  await expect(menu.getByRole('button')).toHaveText(['Open reference', 'Review 1.5.0', 'Create collection', 'Copy path', 'Remove spec']);
  await reviewShot(page, { path: test.info().outputPath('specs-row-menu.png') });
  await menu.getByRole('button', { name: 'Create collection' }).click();
  await expect(menu).toHaveCount(0);
  const store = () => page.evaluate(() => window.__kurloE2E.store);
  await expect.poll(async () => (await store()).collections.filter(collection => collection.openapi?.spec === 'billing').length).toBe(1);

  await billingRow.hover();
  await billingRow.getByRole('button', { name: 'Spec menu' }).click();
  await expect(menu.getByRole('button', { name: 'Show collection' })).toBeVisible();
  await menu.getByRole('button', { name: 'Review 1.5.0' }).click();
  await expect.poll(async () => (await store()).workspaces?.[0]?.apiSpecs?.specs?.find(spec => spec.id === 'billing')?.version).toBe('1.5.0');
  await page.getByRole('dialog').getByRole('button', { name: /^(Cancel|Close)/ }).first().click();

  await treeMenu.click();
  await page.getByRole('menuitem', { name: 'Collapse all' }).click();
  await expect(billingRow).toHaveCount(0);
  await treeMenu.click();
  await page.getByRole('menuitem', { name: 'Expand all' }).click();
  await expect(billingRow).toBeVisible();

  await section.locator('[data-spec-id="orders"]').getByRole('button', { name: /orders\/openapi\.yaml/ }).click({ button: 'right' });
  await section.getByRole('button', { name: 'Remove spec' }).click();
  await page.getByRole('dialog', { name: 'Remove spec' }).getByRole('button', { name: 'Remove' }).click();
  await expect(section.locator('[data-spec-id="orders"]')).toHaveCount(0);

  await section.getByRole('button', { name: /^contracts/ }).click({ button: 'right' });
  await expect(section.locator('.request-menu').getByRole('button')).toHaveText(['Open source', 'Add spec…', 'Fetch now', 'Remove source']);
  await section.getByRole('button', { name: 'Remove source' }).click();
  await page.getByRole('dialog', { name: 'Remove spec source' }).getByRole('button', { name: 'Remove' }).click();
  await expect(section).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Spec list' })).toHaveCount(0);
  await expect(treeMenu).toHaveCount(0);
  await expect(page.locator('.sidebar-specs-head').getByRole('button', { name: 'Add specs' })).toBeVisible();
  await reviewShot(page, { path: test.info().outputPath('specs-empty.png') });
});

test('lists API specs on the workspace overview and scrolls long lists inside their own area', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const sources = [
    { id: 'contracts', name: 'contracts', git: 'ssh://git@bitbucket.kurlo.test/arch/contracts.git', follow: 'version' },
    { id: 'petstore', name: 'petstore', url: 'https://petstore.kurlo.test/v3/openapi.json' },
  ];
  const specs = [
    { id: 'pets', name: 'Swagger Petstore', source: 'petstore', version: '1.0.27' },
    ...Array.from({ length: 40 }, (_, i) => ({ id: `s${i}`, name: `Service ${i} API`, source: 'contracts', path: `services/service-${i}/openapi.yaml`, version: `1.${i}.0` })),
  ];
  const collections = Array.from({ length: 30 }, (_, i) => ({ id: `col${i}`, workspaceId: 'workspace-e2e', name: `Collection ${i}`, filesystemName: `Collection-${i}`, description: '', collapsed: true, defaults: {} }));
  const requests = [{ id: 'req0', collectionId: 'col0', name: 'Request 0', method: 'GET', url: 'https://api.kurlo.test/r0' }];
  await installKurloBridge(page, '', 'browser/e2e', false, { workspaces: [{ id: 'workspace-e2e', name: 'E2E Workspace', filesystemName: 'E2E-Workspace', description: '', apiSpecs: { sources, specs } }], collections, requests });
  await page.goto('/');
  await page.getByRole('tab', { name: 'Overview' }).click();
  const overview = page.locator('.workspace-overview');
  await expect(overview.getByText('30 collections · 1 request · 0 environments · 41 specs.', { exact: false })).toBeVisible();

  const specsSection = overview.getByRole('region', { name: /^Specs/ });
  const collectionsSection = overview.getByRole('region', { name: /^Collections/ });
  await expect(specsSection.getByRole('heading', { name: 'Specs 41' })).toBeVisible();
  await expect(collectionsSection.getByRole('heading', { name: 'Collections 30' })).toBeVisible();

  for (const section of [collectionsSection, specsSection]) {
    const list = section.locator('.overview-list-scroll');
    const box = (await list.boundingBox())!;
    expect(box.height).toBeLessThanOrEqual(23 * 16 + 1);
    expect(await list.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true);
    await list.evaluate(element => { element.scrollTop = element.scrollHeight; });
  }
  await expect(collectionsSection.getByRole('button', { name: /Collection 29/ })).toBeInViewport();
  await expect(specsSection.getByRole('button', { name: /Service 39 API/ })).toBeVisible();
  await reviewShot(page, { path: test.info().outputPath('api-specs-overview.png') });

  await specsSection.getByRole('button', { name: /Swagger Petstore/ }).scrollIntoViewIfNeeded();
  await specsSection.getByRole('button', { name: /Service 3 API/ }).first().click();
  await expect(page.getByRole('tab', { name: /Service 3 API · Reference/ })).toBeVisible();

  await page.getByRole('tab', { name: 'Overview' }).click();
  await overview.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Add specs' })).toBeVisible();
});

test('offers to add API specs on an overview that has none', async ({ page }) => {
  await installKurloBridge(page, '', 'browser/e2e', false, { collections: [{ id: 'col0', workspaceId: 'workspace-e2e', name: 'Billing', filesystemName: 'Billing', description: '', collapsed: true, defaults: {} }], requests: [{ id: 'req0', collectionId: 'col0', name: 'List', method: 'GET', url: 'https://api.kurlo.test' }] });
  await page.goto('/');
  await page.getByRole('tab', { name: 'Overview' }).click();
  const overview = page.locator('.workspace-overview');
  await overview.getByRole('button', { name: /^Add the OpenAPI, .proto and AsyncAPI specs this workspace depends on/ }).click();
  await expect(page.getByRole('dialog', { name: 'Add specs' })).toBeVisible();
});

test('saves a spec file inside the repository as a relative path and shows where it reads from', async ({ page }) => {
  await installApiSpecBridge(page);
  await page.addInitScript(({ orders }) => {
    type Call = (...args: unknown[]) => Promise<unknown>;
    const app = (window as unknown as { go: { api: { App: Record<string, Call> } } }).go.api.App;
    const root = '/Users/dev/services/tools/kurlo';
    const spec = '/Users/dev/services/profile/api/profile-specification.yaml';
    app.ResolveAPISpecFilePath = async (source) => {
      const value = source as string;
      if (value === spec) return { path: spec, relative: '../../profile/api/profile-specification.yaml', exists: true };
      if (value.startsWith('/')) return { path: value, relative: '', exists: false };
      return { path: `${root}/${value}`, relative: '', exists: false };
    };
    app.ReadAPISpecFile = async () => ({ content: JSON.stringify(orders), title: 'Orders API', version: '2.4.0', ref: '', commit: '', date: '', files: ['profile-specification.yaml'], fetchedAt: 1 });
  }, { orders });
  await page.goto('/');
  await openSpecs(page);
  await page.getByRole('button', { name: 'Add specs', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add specs' });
  await dialog.getByRole('radio', { name: 'File system' }).click();
  const field = dialog.getByPlaceholder('contracts/payments.yaml');
  await field.fill('/Users/dev/partner/openapi.yaml');
  await expect(dialog.locator('.apispec-add-path')).toHaveText('No file at /Users/dev/partner/openapi.yaml');
  await field.fill('{{specsDir}}/profile.yaml');
  await expect(dialog.locator('.apispec-add-path')).toHaveText('A variable in this path is not set in the active environment.');
  await field.fill('/Users/dev/services/profile/api/profile-specification.yaml');
  await expect(dialog.locator('.apispec-add-path')).toHaveText('Reads /Users/dev/services/profile/api/profile-specification.yaml · saved as ../../profile/api/profile-specification.yaml');
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Profile API');
  await reviewShot(dialog, { path: test.info().outputPath('api-specs-add-file.png') });
  await dialog.getByRole('button', { name: /^Add/ }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await page.evaluate(() => window.__kurloE2E.store)).workspaces?.[0]?.apiSpecs?.sources).toEqual([
    { id: 'profile-api', name: 'Profile API', file: '../../profile/api/profile-specification.yaml' },
  ]);
});

test('names specs by info.title, groups files without operations and ignores templates for the team', async ({ page }) => {
  await installApiSpecBridge(page);
  await page.addInitScript(({ repo }) => {
    type Call = (...args: unknown[]) => Promise<unknown>;
    const app = (window as unknown as { go: { api: { App: Record<string, Call> } } }).go.api.App;
    const spec = (title: string) => ({ openapi: '3.0.3', info: { title, version: '1.0.0' }, paths: { '/me': { get: { summary: 'Me', responses: { 200: { description: 'ok' } } } } } });
    app.InspectAPISpecRepo = async () => ({
      repo, defaultBranch: 'main', branch: 'main', commit: 'a1b2c3d4e5f6', branches: ['main'], tags: [], fetchedAt: Date.now(),
      candidates: [
        { path: 'user-profile/public/api/api.yaml', kind: 'openapi', title: 'Profile API', version: '1.0.0', formatVersion: '3.0.3', operations: 1, webhooks: 0, refFiles: 0, referencedBy: 0 },
        { path: 'orders/public/api/api.yaml', kind: 'openapi', title: 'Profile API', version: '1.0.0', formatVersion: '3.0.3', operations: 1, webhooks: 0, refFiles: 0, referencedBy: 0 },
        { path: 'templates/api/api.yaml', kind: 'openapi', title: 'Service template', version: '0.0.0', formatVersion: '3.0.3', operations: 2, webhooks: 0, refFiles: 0, referencedBy: 0 },
        { path: 'events/api/api.yaml', kind: 'openapi', title: 'Events', version: '1.0.0', formatVersion: '3.1.0', operations: 0, webhooks: 2, refFiles: 0, referencedBy: 0 },
        { path: 'poc/api/api.yaml', kind: 'openapi', title: 'Proof of concept', version: '0.1.0', formatVersion: '3.0.3', operations: 0, webhooks: 0, refFiles: 0, referencedBy: 0 },
        { path: 'common/api/api.yaml', kind: 'shared', title: 'Common', version: '1.0.0', formatVersion: '3.0.3', operations: 0, webhooks: 0, refFiles: 0, referencedBy: 2 },
      ],
    });
    app.ListAPISpecVersions = async () => ({ follow: 'version', versions: [{ version: '1.0.0', commit: 'c1', date: '2026-12-14T09:00:00Z', latest: true }], head: '1.0.0', fetchedAt: 1 });
    app.ReadAPISpec = async (location) => {
      const path = (location as { path: string }).path;
      const doc = path.startsWith('events') ? { openapi: '3.1.0', info: { title: 'Events', version: '1.0.0' }, paths: {}, webhooks: { created: { post: { responses: { 200: { description: 'ok' } } } } } } : spec('Profile API');
      return { content: JSON.stringify(doc), title: doc.info.title, version: '1.0.0', ref: 'main', commit: 'c1', date: '2026-12-14T09:00:00Z', files: [path], fetchedAt: Date.now() };
    };
  }, { repo });
  const dialog = await addContracts(page);
  const list = dialog.getByRole('group', { name: 'Specs found' });
  await expect(list.locator('.apispec-add-candidate-title')).toHaveText(['Profile API', 'Profile API', 'Service template', 'Events', 'Common', 'Proof of concept']);
  await expect(dialog.getByRole('checkbox', { name: /Events/ })).toBeChecked();
  await expect(list.locator('.apispec-add-candidate').filter({ hasText: 'Events' })).toContainText('1.0.0 · OpenAPI 3.1.0 · 2 webhooks');
  await expect(list.locator('.apispec-add-candidate').filter({ hasText: 'Proof of concept' })).toContainText('No operations: the reference only, no collection');
  await expect(dialog.getByRole('checkbox', { name: /Common/ })).toBeDisabled();
  await expect(list.locator('.apispec-add-group')).toHaveText(['No operations']);
  await expect(dialog.getByRole('checkbox', { name: /Proof of concept/ })).not.toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: /Proof of concept/ })).toBeEnabled();
  await dialog.getByRole('button', { name: 'Ignore templates/api/api.yaml' }).click();
  await expect(list.locator('.apispec-add-group')).toHaveText(['No operations', 'Ignored · saved in the workspace for the whole team']);
  await expect(dialog.getByRole('checkbox', { name: /Service template/ })).toBeDisabled();
  await reviewShot(dialog, { path: test.info().outputPath('api-specs-add-groups.png') });
  await dialog.getByRole('button', { name: 'Add 3 specs' }).click();
  await expect(dialog).toBeHidden();

  const store = () => page.evaluate(() => window.__kurloE2E.store);
  await expect.poll(async () => (await store()).workspaces?.[0]?.apiSpecs?.specs?.map(spec => [spec.name, spec.path])).toEqual([
    ['Profile API', 'user-profile/public/api/api.yaml'],
    ['Profile API', 'orders/public/api/api.yaml'],
    ['Events', 'events/api/api.yaml'],
  ]);
  expect((await store()).workspaces?.[0]?.apiSpecs?.sources?.[0]?.ignore).toEqual(['templates/api/api.yaml']);
  await expect.poll(async () => (await store()).collections.map(collection => collection.name).filter(name => name !== 'Requests').sort()).toEqual(['Profile API', 'Profile API']);

  const sidebar = page.locator('.apispec-sidebar');
  await expect(sidebar.locator('.apispec-sidebar-spec .apispec-sidebar-titled')).toHaveText(['Profile APIuser-profile', 'Profile APIorders', 'Events']);
  const ordersSpec = sidebar.getByRole('button', { name: /^Profile API orders\/public\/api\/api\.yaml/ });
  const path = ordersSpec.locator('[role="tooltip"]');
  await ordersSpec.hover();
  await expect(path).toBeInViewport({ ratio: 0.9 });
  await expect(path.locator('.apispec-tip-name')).toHaveText('Profile API');
  await expect(path.locator('.apispec-tip-path')).toHaveText('orders/public/api/api.yaml');
  await reviewShot(page, { path: test.info().outputPath('api-specs-path-tip.png') });
  await page.mouse.move(0, 0);
  await expect(path).toBeHidden();
  await reviewShot(sidebar, { path: test.info().outputPath('api-specs-sidebar-titles.png') });

  await page.getByRole('button', { name: 'Add spec', exact: true }).click();
  const again = page.getByRole('dialog', { name: /^Add specs from/ });
  await again.getByRole('button', { name: 'Find specs' }).click();
  await expect(again.getByRole('checkbox', { name: /Service template/ })).toBeDisabled();
  await again.getByRole('button', { name: 'Stop ignoring templates/api/api.yaml' }).click();
  await again.getByRole('checkbox', { name: /Service template/ }).uncheck();
  await again.getByRole('button', { name: 'Save' }).click();
  await expect(again).toBeHidden();
  await expect.poll(async () => (await store()).workspaces?.[0]?.apiSpecs?.sources?.[0]).not.toHaveProperty('ignore');
});

test('filters a long list of specs, warns about the file limit, rescans a tag and waits for a changed repository', async ({ page }) => {
  await installApiSpecBridge(page);
  await page.addInitScript(() => {
    type Call = (...args: unknown[]) => Promise<unknown>;
    const win = window as unknown as { go: { api: { App: Record<string, Call> } }; __inspectCalls: string[][] };
    win.__inspectCalls = [];
    const candidate = (path: string, title: string) => ({ path, kind: 'openapi', title, version: '1.0.0', formatVersion: '3.0.3', operations: 1, webhooks: 0, refFiles: 0, referencedBy: 0 });
    win.go.api.App.InspectAPISpecRepo = async (address, branch, tag) => {
      win.__inspectCalls.push([address as string, branch as string, tag as string]);
      const base = { repo: address, defaultBranch: 'main', branch: (branch as string) || 'main', commit: 'a1b2c3d4e5f6', branches: ['main'], tags: ['v2.0.0', 'v1.0.0'], fetchedAt: Date.now() };
      if (tag) return { ...base, tag, candidates: [candidate('legacy/openapi.yaml', `Legacy API ${tag}`)] };
      return {
        ...base, truncated: true,
        candidates: ['billing', 'orders', 'users', 'payments', 'refunds', 'billing-admin', 'search'].map(name => candidate(`${name}/openapi.yaml`, `${name[0].toUpperCase()}${name.slice(1)} API`)),
      };
    };
  });
  const dialog = await addContracts(page);
  const list = dialog.getByRole('group', { name: 'Specs found' });
  await expect(list.getByRole('status')).toHaveText('Kurlo looked at the first 400 YAML and JSON files and 5,000 .proto files only. Specs in the other files are not listed.');
  await expect(list).toContainText('7 of 7 selected');
  await dialog.getByRole('textbox', { name: 'Filter specs' }).fill('BILLING');
  await expect(list.locator('.apispec-add-candidate-path')).toHaveText(['billing/openapi.yaml', 'billing-admin/openapi.yaml']);
  await list.getByRole('button', { name: 'Clear all' }).click();
  await expect(list).toContainText('5 of 7 selected');
  await expect(dialog.getByRole('button', { name: 'Add 5 specs' })).toBeEnabled();
  await dialog.getByRole('textbox', { name: 'Filter specs' }).fill('nothing');
  await expect(list).toContainText('No specs match “nothing”.');
  await dialog.getByRole('textbox', { name: 'Filter specs' }).fill('');
  await list.getByRole('button', { name: 'Clear all' }).click();
  await expect(list).toContainText('0 of 7 selected');
  await expect(dialog.getByRole('button', { name: /^Add/ })).toBeDisabled();
  await list.getByRole('button', { name: 'Select all' }).click();
  await expect(list).toContainText('7 of 7 selected');
  await reviewShot(dialog, { path: test.info().outputPath('api-specs-add-filter.png') });

  const address = dialog.getByPlaceholder('ssh://git@bitbucket.example.com/team/contracts.git');
  await address.fill(`${repo}x`);
  await expect(dialog.getByRole('status').filter({ hasText: 'The repository address changed.' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /^Add/ })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Find specs' })).toBeEnabled();
  await address.fill(repo);
  await expect(dialog.getByRole('button', { name: 'Add 7 specs' })).toBeEnabled();

  await dialog.getByRole('radio', { name: 'Tag' }).click();
  await expect(list).toContainText('Specs found on tag v2.0.0');
  await expect(list.locator('.apispec-add-candidate-title')).toHaveText(['Legacy API v2.0.0']);
  await dialog.getByRole('button', { name: 'Tag' }).click();
  await page.getByRole('option', { name: 'v1.0.0' }).click();
  await expect(list.locator('.apispec-add-candidate-title')).toHaveText(['Legacy API v1.0.0']);
  await expect(dialog.getByRole('button', { name: 'Add 1 spec' })).toBeEnabled();
  await dialog.getByRole('radio', { name: 'Branch' }).click();
  await expect(list).toContainText('Specs found on main');
  expect(await page.evaluate(() => (window as unknown as { __inspectCalls: string[][] }).__inspectCalls.map(call => call[2] ?? ''))).toEqual(['', 'v2.0.0', 'v1.0.0', '']);
});

test('opens the webhooks or schemas of a spec without operations and offers no collection for it', async ({ page }) => {
  await installApiSpecBridge(page);
  await page.addInitScript(({ repo }) => {
    type Call = (...args: unknown[]) => Promise<unknown>;
    const app = (window as unknown as { go: { api: { App: Record<string, Call> } } }).go.api.App;
    app.InspectAPISpecRepo = async () => ({
      repo, defaultBranch: 'main', branch: 'main', commit: 'a1b2c3d4e5f6', branches: ['main'], tags: [], fetchedAt: Date.now(),
      candidates: [
        { path: 'events/api.yaml', kind: 'openapi', title: 'Events', version: '1.0.0', formatVersion: '3.1.0', operations: 0, webhooks: 1, refFiles: 0, referencedBy: 0 },
        { path: 'models/api.yaml', kind: 'openapi', title: 'Models', version: '1.0.0', formatVersion: '3.0.3', operations: 0, webhooks: 0, refFiles: 0, referencedBy: 0 },
      ],
    });
    app.ListAPISpecVersions = async () => ({ follow: 'version', versions: [{ version: '1.0.0', commit: 'c1', date: '2026-12-14T09:00:00Z', latest: true }], head: '1.0.0', fetchedAt: 1 });
    app.ReadAPISpec = async (location) => {
      const path = (location as { path: string }).path;
      const doc = path.startsWith('events')
        ? { openapi: '3.1.0', info: { title: 'Events', version: '1.0.0' }, webhooks: { orderCreated: { post: { summary: 'Order created', responses: { 200: { description: 'ok' } } } } } }
        : { openapi: '3.0.3', info: { title: 'Models', version: '1.0.0' }, paths: {}, components: { schemas: { Order: { type: 'object', properties: { id: { type: 'string' } } } } } };
      return { content: JSON.stringify(doc), title: doc.info.title, version: '1.0.0', ref: 'main', commit: 'c1', date: '2026-12-14T09:00:00Z', files: [path], fetchedAt: Date.now() };
    };
  }, { repo });
  const dialog = await addContracts(page);
  await dialog.getByRole('checkbox', { name: /Models/ }).check();
  await dialog.getByRole('button', { name: 'Add 2 specs' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);

  const source = page.locator('.apispec-source');
  await expect(source.getByRole('table', { name: 'Specs' }).getByRole('row')).toHaveCount(3);
  await expect(source.getByRole('row', { name: /Events/ })).toContainText('Reference only');
  await expect(source.getByRole('row', { name: /Models/ })).toContainText('Reference only');
  await expect(source.getByRole('button', { name: 'Create collection' })).toHaveCount(0);
  await reviewShot(source, { path: test.info().outputPath('api-specs-reference-only.png') });

  const sidebar = page.locator('.apispec-sidebar');
  await sidebar.getByRole('button', { name: /^Events/ }).click();
  const reference = page.getByLabel('API reference');
  await expect(reference.getByRole('button', { name: /orderCreated/ })).toHaveAttribute('aria-current', 'true');
  await expect(reference.getByText('This spec has no operations, so it gets no collection.')).toBeVisible();
  await expect(reference.getByRole('button', { name: 'Create collection from spec' })).toHaveCount(0);

  await sidebar.getByRole('button', { name: /^Models/ }).click();
  await expect(reference.getByRole('tab', { name: 'Schemas' })).toHaveAttribute('aria-selected', 'true');
  await expect(reference.getByRole('heading', { name: 'Order' })).toBeVisible();
  const store = await page.evaluate(() => window.__kurloE2E.store);
  expect(store.collections.filter(collection => collection.openapi?.spec)).toEqual([]);
});

async function installFileSpecBridge(page: Page) {
  await installApiSpecBridge(page);
  await page.addInitScript(({ orders }) => {
    type Call = (...args: unknown[]) => Promise<unknown>;
    const win = window as unknown as { go: { api: { App: Record<string, Call> } }; runtime: { OnFileDrop?: unknown }; __drop: (x: number, y: number, paths: string[]) => void };
    const app = win.go.api.App;
    const root = '/Users/dev/services/kurlo';
    win.runtime.OnFileDrop = (callback: (x: number, y: number, paths: string[]) => void) => { win.__drop = callback; };
    app.OpenFileDialog = async () => `${root}/contracts/orders.yaml`;
    app.ResolveAPISpecFilePath = async (source) => {
      const value = source as string;
      const path = value.startsWith('/') ? value : `${root}/${value}`;
      return { path, relative: value.startsWith(root) ? value.slice(root.length + 1) : '', exists: path.endsWith('.yaml') };
    };
    app.ReadAPISpecFile = async () => ({ content: JSON.stringify(orders), title: 'Orders API', version: '2.4.0', ref: '', commit: '', date: '', files: ['orders.yaml'], fetchedAt: 1 });
    app.ReadImportFile = async (path) => {
      const value = path as string;
      const content = value.endsWith('.yaml') ? JSON.stringify(orders) : JSON.stringify({ info: { name: 'Shop', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json', _postman_id: 'p1' }, item: [] });
      return { path: value, name: value.split('/').pop(), content };
    };
  }, { orders });
}

async function dropFiles(page: Page, target: { boundingBox: () => Promise<{ x: number; y: number; width: number; height: number } | null> }, paths: string[]) {
  const box = await target.boundingBox();
  if (!box) throw new Error('The drop target is not rendered');
  await page.evaluate(({ x, y, paths }) => (window as unknown as { __drop: (x: number, y: number, paths: string[]) => void }).__drop(x, y, paths), { x: box.x + box.width / 2, y: box.y + box.height / 2, paths });
}

test('chooses a spec file in the dialog and fills the dialog with a spec dropped on API specs', async ({ page }) => {
  await installFileSpecBridge(page);
  await page.goto('/');
  await openSpecs(page);
  await page.getByRole('button', { name: 'Add specs', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add specs' });
  await dialog.getByRole('radio', { name: 'File system' }).click();
  await dialog.getByRole('button', { name: 'Choose file…' }).click();
  await expect(dialog.getByPlaceholder('contracts/payments.yaml')).toHaveValue('/Users/dev/services/kurlo/contracts/orders.yaml');
  await expect(dialog.locator('.apispec-add-path')).toHaveText('Reads /Users/dev/services/kurlo/contracts/orders.yaml · saved as contracts/orders.yaml');
  await reviewShot(dialog, { path: test.info().outputPath('api-specs-choose-file.png') });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();

  const section = page.locator('.sidebar-specs-head');
  await section.evaluate(element => element.classList.add('wails-drop-target-active'));
  await reviewShot(page, { path: test.info().outputPath('api-specs-drop-target.png') });
  await section.evaluate(element => element.classList.remove('wails-drop-target-active'));
  await dropFiles(page, section, ['/Users/dev/services/kurlo/contracts/orders.yaml']);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('radio', { name: 'File system' })).toHaveAttribute('aria-checked', 'true');
  await expect(dialog.getByPlaceholder('contracts/payments.yaml')).toHaveValue('/Users/dev/services/kurlo/contracts/orders.yaml');
  await expect(dialog.getByRole('checkbox', { name: 'Create a collection for each spec' })).toBeChecked();
  await expect(dialog.locator('.apispec-add-path')).toHaveText('Reads /Users/dev/services/kurlo/contracts/orders.yaml · saved as contracts/orders.yaml');
  await expect(dialog.getByRole('textbox', { name: 'Name' })).toHaveAttribute('placeholder', 'Orders API');
  await reviewShot(page, { path: test.info().outputPath('api-specs-drop-dialog.png') });
  await dialog.getByRole('checkbox', { name: 'Create a collection for each spec' }).uncheck();
  await dialog.getByRole('button', { name: 'Add spec' }).click();
  await expect(dialog).toBeHidden();

  const store = () => page.evaluate(() => window.__kurloE2E.store);
  await expect.poll(async () => (await store()).workspaces?.[0]?.apiSpecs?.sources).toEqual([{ id: 'orders-api', name: 'Orders API', file: 'contracts/orders.yaml' }]);
  expect((await store()).collections.filter(collection => collection.openapi?.spec)).toEqual([]);
  await expect(page.getByLabel('API reference').getByRole('heading', { name: 'Orders API' })).toBeVisible();
});

test('adds a spec dropped elsewhere to API specs with a linked collection, and still imports other files', async ({ page }) => {
  await installFileSpecBridge(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Collections', exact: true }).click();
  const workspace = page.locator('.main-panel, main').first();
  await dropFiles(page, workspace, ['/Users/dev/services/kurlo/contracts/orders.yaml']);
  const store = () => page.evaluate(() => window.__kurloE2E.store);
  await expect.poll(async () => (await store()).workspaces?.[0]?.apiSpecs?.sources).toEqual([{ id: 'orders-api', name: 'Orders API', file: 'contracts/orders.yaml' }]);
  await expect.poll(async () => (await store()).collections.map(collection => collection.name)).toContain('Orders API');
  await expect(page.locator('.apispec-sidebar').getByRole('button', { name: 'Orders API 2.4.0' })).toBeVisible();
  await expect(page.getByLabel('API reference').getByText('1 of 1 operations have a request')).toBeVisible();
  await reviewShot(page, { path: test.info().outputPath('api-specs-dropped-elsewhere.png') });

  await dropFiles(page, workspace, ['/Users/dev/services/kurlo/contracts/orders.yaml']);
  await expect(page.getByText('Orders API is already in Specs')).toBeVisible();
  expect((await store()).workspaces?.[0]?.apiSpecs?.sources).toHaveLength(1);

  await dropFiles(page, page.locator('.apispec-sidebar'), ['/Users/dev/shop.postman_collection.json']);
  await expect.poll(async () => (await store()).collections.map(collection => collection.name)).toContain('Shop');
  await expect(page.getByRole('dialog', { name: 'Add specs' })).toHaveCount(0);
});

async function installFolderSpecBridge(page: Page) {
  await installFileSpecBridge(page);
  await page.addInitScript(({ orders }) => {
    type Call = (...args: unknown[]) => Promise<unknown>;
    const app = (window as unknown as { go: { api: { App: Record<string, Call> } } }).go.api.App;
    const root = '/Users/dev/services/kurlo';
    const folder = `${root}/contracts`;
    const titles: Record<string, string> = { 'orders.yaml': 'Orders API', 'billing/openapi.yaml': 'Billing API' };
    app.OpenDirectoryDialog = async () => folder;
    app.ResolveAPISpecFilePath = async (source) => {
      const value = source as string;
      const path = value.startsWith('/') ? value : `${root}/${value}`;
      const isDir = !/\.(ya?ml|json)$/.test(path);
      return { path, relative: path.startsWith(root) ? path.slice(root.length + 1) : '', exists: !isDir, isDir };
    };
    app.InspectAPISpecFolder = async (source) => ({
      path: source,
      candidates: [
        { path: 'orders.yaml', file: 'contracts/orders.yaml', kind: 'openapi', title: 'Orders API', version: '2.4.0', formatVersion: '3.0.3', operations: 1, webhooks: 0, refFiles: 0, referencedBy: 0 },
        { path: 'billing/openapi.yaml', file: 'contracts/billing/openapi.yaml', kind: 'openapi', title: 'Billing API', version: '1.4.0', formatVersion: '3.1.0', operations: 2, webhooks: 0, refFiles: 1, referencedBy: 0 },
        { path: 'shared/money.yaml', file: 'contracts/shared/money.yaml', kind: 'shared', operations: 0, webhooks: 0, refFiles: 0, referencedBy: 1 },
        { path: 'events/asyncapi.yaml', file: 'contracts/events/asyncapi.yaml', kind: 'asyncapi', title: 'Events', formatVersion: '2.6.0', operations: 0, webhooks: 0, refFiles: 0, referencedBy: 0 },
      ],
    });
    app.ReadAPISpecFile = async (source) => {
      const rel = (source as string).replace(/^contracts\//, '');
      return { content: JSON.stringify({ ...orders, info: { title: titles[rel] ?? 'Orders API', version: '1.0.0' } }), title: titles[rel] ?? 'Orders API', version: '1.0.0', ref: '', commit: '', date: '', files: [rel], fetchedAt: 1 };
    };
    const readImport = app.ReadImportFile;
    app.ReadImportFile = async (path) => (/\.(ya?ml|json)$/.test(path as string) ? readImport(path) : { path, name: '', content: '', error: `${(path as string).split('/').pop()} is a folder` });
  }, { orders });
}

test('finds every spec in a chosen or dropped folder and adds the picked ones as files', async ({ page }) => {
  await installFolderSpecBridge(page);
  await page.goto('/');
  await openSpecs(page);
  await page.getByRole('button', { name: 'Add specs', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add specs' });
  await dialog.getByRole('radio', { name: 'File system' }).click();
  await dialog.getByRole('button', { name: 'Choose folder…' }).click();
  await expect(dialog.getByPlaceholder('contracts/payments.yaml')).toHaveValue('/Users/dev/services/kurlo/contracts');
  await expect(dialog.getByText('Specs found in /Users/dev/services/kurlo/contracts')).toBeVisible();
  await expect(dialog.getByRole('checkbox', { name: /orders\.yaml/ })).toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: /billing\/openapi\.yaml/ })).toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: /events\/asyncapi\.yaml/ })).not.toBeChecked();
  await expect(dialog.getByText('Shared file, fetched with the spec that references it')).toBeVisible();
  await expect(dialog.getByRole('textbox', { name: 'Name' })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Ignore orders.yaml' })).toHaveCount(0);
  await reviewShot(dialog, { path: test.info().outputPath('api-specs-add-folder.png') });
  await captureDocsScreenshot(page, 'api-specs-add-folder');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();

  await dropFiles(page, page.locator('.sidebar-specs-head'), ['/Users/dev/services/kurlo/contracts']);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('radio', { name: 'File system' })).toHaveAttribute('aria-checked', 'true');
  await expect(dialog.getByRole('button', { name: 'Add 2 specs' })).toBeEnabled();
  await dialog.getByRole('checkbox', { name: /billing\/openapi\.yaml/ }).uncheck();
  await dialog.getByRole('checkbox', { name: 'Create a collection for each spec' }).uncheck();
  await dialog.getByRole('button', { name: 'Add 1 spec' }).click();
  await expect(dialog).toBeHidden();

  const store = () => page.evaluate(() => window.__kurloE2E.store);
  await expect.poll(async () => (await store()).workspaces?.[0]?.apiSpecs?.sources).toEqual([{ id: 'orders-api', name: 'Orders API', file: 'contracts/orders.yaml' }]);
  await expect(page.getByLabel('API reference').getByRole('heading', { name: 'Orders API' })).toBeVisible();

  await page.getByRole('button', { name: 'Add specs', exact: true }).click();
  await dialog.getByRole('radio', { name: 'File system' }).click();
  await dialog.getByPlaceholder('contracts/payments.yaml').fill('contracts');
  await expect(dialog.getByRole('checkbox', { name: /orders\.yaml/ })).toBeDisabled();
  await expect(dialog.getByText('Already added')).toBeVisible();
  await dialog.getByRole('button', { name: 'Add 1 spec' }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await store()).workspaces?.[0]?.apiSpecs?.sources?.map(source => source.file)).toEqual(['contracts/orders.yaml', 'contracts/billing/openapi.yaml']);
});

test('shows the path of a spec only after a pause and never while scrolling the list', async ({ page }) => {
  await installApiSpecBridge(page);
  const dialog = await addContracts(page);
  await dialog.getByRole('checkbox', { name: 'Create a collection for each spec' }).uncheck();
  await dialog.getByRole('button', { name: 'Add 2 specs' }).click();
  await expect(dialog).toBeHidden();
  const rows = page.locator('.apispec-sidebar-spec');
  const tips = page.locator('.apispec-sidebar [role="tooltip"]');
  const visible = () => tips.evaluateAll(items => items.filter(item => getComputedStyle(item).display !== 'none').length);
  await page.evaluate(() => {
    const seen = window as unknown as { __tipsSeen: number };
    seen.__tipsSeen = 0;
    new MutationObserver(records => { seen.__tipsSeen += records.filter(record => (record.target as HTMLElement).dataset.tipOpen !== undefined).length; })
      .observe(document.querySelector('.apispec-sidebar')!, { subtree: true, attributes: true, attributeFilter: ['data-tip-open'] });
  });
  await rows.nth(0).hover();
  await rows.nth(1).hover();
  expect(await visible()).toBe(0);
  await expect.poll(visible).toBe(1);
  expect(await page.evaluate(() => (window as unknown as { __tipsSeen: number }).__tipsSeen)).toBe(1);
  const tip = rows.nth(1).locator('[role="tooltip"]');
  await expect(tip).toBeInViewport({ ratio: 0.9 });
  await expect(tip).toContainText('orders/openapi.yaml');
  await page.locator('.apispec-sidebar').evaluate(element => element.dispatchEvent(new Event('scroll')));
  expect(await visible()).toBe(0);
});

test('keeps Specs menus above the page, sized to their options and closed by Escape or a click outside', async ({ page }) => {
  await installApiSpecBridge(page);
  const dialog = await addContracts(page);
  const branch = dialog.getByRole('button', { name: 'Branch' });
  await branch.click();
  const menu = dialog.getByRole('listbox', { name: 'Branch' });
  const [menuBox, triggerBox, rem] = [await menu.boundingBox(), await branch.boundingBox(), await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))];
  expect(menuBox!.width).toBeLessThanOrEqual(15 * rem + 1);
  expect(Math.abs(menuBox!.x - triggerBox!.x)).toBeLessThanOrEqual(1);
  await page.keyboard.press('Escape');

  await dialog.getByRole('radio', { name: 'URL' }).click();
  await dialog.getByLabel('Spec URL').fill('https://partner.kurlo.test/openapi.json');
  await dialog.getByRole('radio', { name: 'File system' }).click();
  await expect(dialog.getByLabel('Spec file or folder')).toHaveValue('');
  await dialog.getByRole('radio', { name: 'URL' }).click();
  await expect(dialog.getByLabel('Spec URL')).toHaveValue('https://partner.kurlo.test/openapi.json');
  await dialog.getByRole('radio', { name: 'Git repository' }).click();
  await dialog.getByRole('checkbox', { name: 'Create a collection for each spec' }).uncheck();
  await dialog.getByRole('button', { name: 'Add 2 specs' }).click();
  await expect(dialog).toBeHidden();

  await page.locator('.apispec-sidebar-spec').first().click();
  const reference = page.getByLabel('API reference');
  const version = reference.getByRole('button', { name: 'Version', exact: true });
  const picker = page.getByRole('dialog', { name: 'Choose a version' });
  await version.click();
  await expect(picker.getByRole('option').first()).toBeVisible();
  const covered = await picker.evaluate(element => {
    const box = element.getBoundingClientRect();
    let outside = 0;
    for (let x = box.left + 4; x < box.right - 4; x += 8) for (let y = box.top + 4; y < box.bottom - 4; y += 8) if (!element.contains(document.elementFromPoint(x, y))) outside++;
    return outside;
  });
  expect(covered).toBe(0);
  await page.keyboard.press('Escape');
  await expect(picker).toBeHidden();
  await version.click();
  await expect(picker).toBeVisible();
  await reference.getByRole('heading').first().click();
  await expect(picker).toBeHidden();
});

test('keeps the branch and version lists on the source page while it fetches', async ({ page }) => {
  await installApiSpecBridge(page);
  const dialog = await addContracts(page);
  await dialog.getByRole('checkbox', { name: 'Create a collection for each spec' }).uncheck();
  await dialog.getByRole('button', { name: 'Add 2 specs' }).click();
  const source = page.locator('.apispec-source');
  const pinned = source.getByRole('button', { name: /^Pinned version of Billing API/ });
  await expect(pinned).toBeVisible();
  await page.evaluate(() => {
    const app = (window as unknown as { go: { api: { App: Record<string, (...args: unknown[]) => Promise<unknown>> } } }).go.api.App;
    const fetch = app.FetchAPISpecRepo;
    app.FetchAPISpecRepo = async (...args) => { await new Promise(resolve => setTimeout(resolve, 500)); return fetch(...args); };
  });
  await source.getByRole('button', { name: 'Fetch now' }).click();
  await expect(source.getByRole('button', { name: 'Fetch now' })).toBeDisabled();
  await expect(pinned).toBeVisible();
  await expect(source.getByRole('button', { name: 'Branch: main (default)' })).toBeVisible();
  await expect(source.getByRole('button', { name: 'Fetch now' })).toBeEnabled();
});
