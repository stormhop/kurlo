import { installKurloBridge } from './support/bridge';
import { captureDocsScreenshot } from './support/screenshots';
import { reviewShot } from './support/reviewShot';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const repo = 'ssh://git@git.kurlo.test/arch/contracts.git';
const fixture = (name: string) => readFileSync(new URL(`../src/tests/fixtures/${name}.json`, import.meta.url), 'utf8');

const events = (protocol: string, title: string) => JSON.stringify({
  asyncapi: '3.0.0',
  info: { title, version: '1.3.0' },
  servers: { main: { host: 'broker.kurlo.test:9092', protocol } },
  channels: { orders: { address: 'orders.placed', title: 'Placed orders', messages: { placed: { name: 'OrderPlaced', headers: { type: 'object', properties: { trace: { type: 'string', description: 'Trace ID' } } }, payload: { $ref: '#/components/schemas/Order' } } } } },
  operations: {
    onPlaced: { action: 'send', channel: { $ref: '#/channels/orders' }, summary: 'Order placed', description: 'Sent when the customer pays.' },
    placeOrder: { action: 'receive', channel: { $ref: '#/channels/orders' }, summary: 'Place an order' },
  },
  components: { schemas: { Order: { type: 'object', required: ['id'], properties: { id: { type: 'integer', description: 'Order number' }, total: { type: 'string' } } } } },
});

async function installSpecs(page: Page) {
  await installKurloBridge(page);
  await page.addInitScript(({ repo, docs }) => {
    type Call = (...args: unknown[]) => Promise<unknown>;
    const win = window as unknown as { go: { api: { App: Record<string, Call> } }; __specs: { head: string; inspected: unknown[][]; discovered: Array<Record<string, unknown>>; described: unknown[][] } };
    win.__specs = { head: '11111111aaaa', inspected: [], discovered: [], described: [] };
    const app = win.go.api.App;
    app.InspectAPISpecRepo = async (...args) => {
      win.__specs.inspected.push(args);
      return {
        repo, defaultBranch: 'main', branch: 'main', commit: 'a1', branches: ['main'], tags: [], fetchedAt: Date.now(),
        candidates: [
          { path: 'events/orders/asyncapi.yaml', kind: 'asyncapi', title: 'Order events', version: '1.3.0', formatVersion: '3.0.0', operations: 2, protocols: ['kafka'], refFiles: 2, referencedBy: 0 },
          { path: 'events/cache.yaml', kind: 'asyncapi', title: 'Cache events', version: '1.3.0', formatVersion: '3.0.0', operations: 2, protocols: ['redis'], refFiles: 0, referencedBy: 0 },
          { path: 'proto/common/v1/money.proto', kind: 'proto', title: 'money', operations: 0, messages: 1, refFiles: 0, referencedBy: 1 },
          { path: 'proto/payments/v1/payments.proto', kind: 'proto', title: 'payments.v1.Payments', operations: 3, services: 1, messages: 4, refFiles: 1, referencedBy: 0 },
          { path: 'proto/users/v1/users.proto', kind: 'proto', title: 'users.v1.Users', operations: 1, services: 1, messages: 1, refFiles: 0, referencedBy: 0, error: 'users.proto imports common/user.proto, and several files match it: a/common/user.proto, b/common/user.proto. Set the import paths of the source' },
        ],
      };
    };
    app.FetchAPISpecRepo = async () => ({ follow: '', versions: [], head: '', fetchedAt: Date.now() });
    app.ListAPISpecVersions = async location => {
      const loc = location as { path: string };
      if (!loc.path.endsWith('.proto')) return { follow: 'version', versions: [{ version: '1.3.0', commit: 'e1', date: '2026-12-10T09:00:00Z', latest: true }], head: '1.3.0', fetchedAt: 1 };
      const all = [{ version: 'a07e55b0c1d2', commit: 'a07e55b0c1d2', date: '2026-12-20T09:00:00Z', note: 'Replace Cancel with Refund' }, { version: '11111111aaaa', commit: '11111111aaaa', date: '2026-12-01T09:00:00Z', note: 'Add Payments' }];
      const versions = win.__specs.head === 'a07e55b0c1d2' ? all : all.slice(1);
      return { follow: 'version', versions: versions.map((version, index) => ({ ...version, latest: index === 0 })), head: win.__specs.head, fetchedAt: 1 };
    };
    app.ReadAPISpec = async location => {
      const loc = location as { path: string; version: string };
      const version = loc.path.endsWith('.proto') ? loc.version || win.__specs.head : '1.3.0';
      const content = loc.path.endsWith('.proto') ? (version === 'a07e55b0c1d2' ? docs.next : docs.current) : loc.path.includes('cache') ? docs.cache : docs.events;
      return { kind: loc.path.endsWith('.proto') ? 'proto' : 'asyncapi', content, title: '', version, ref: 'main', commit: `${version}0000`, date: '2026-12-14T09:00:00Z', files: [loc.path], fetchedAt: Date.now() };
    };
    app.GrpcDiscover = async request => {
      win.__specs.discovered.push(request as Record<string, unknown>);
      return { source: 'proto', services: ['payments.v1.Payments'], methods: ['Create', 'Cancel', 'Watch'].map(name => ({ fullName: `payments.v1.Payments/${name}`, service: 'payments.v1.Payments', name, requestType: 'r', responseType: 'r', exampleMessage: '{}', clientStreaming: false, serverStreaming: name === 'Watch' })) };
    };
    app.DescribeSpecSchema = async (...args) => {
      win.__specs.described.push(args);
      return { type: 'PROTOBUF', id: 0, version: 0, versions: [], messages: ['payments.v1.CreateRequest', 'payments.v1.Payment'], example: args[1] ? '{"accountId":"a-1"}' : '' };
    };
  }, { repo, docs: { current: fixture('payments-v1'), next: fixture('payments-v2'), events: events('kafka', 'Order events'), cache: events('redis', 'Cache events') } });
}

async function openDialog(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Collections', exact: true }).click();
  await page.getByRole('tab', { name: 'Specs' }).click();
  await page.getByRole('button', { name: 'Add specs', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add specs' });
  await dialog.getByPlaceholder('ssh://git@bitbucket.example.com/team/contracts.git').fill(repo);
  await dialog.getByRole('button', { name: 'Find specs' }).click();
  await expect(dialog.getByText('Connected with your git access.')).toBeVisible();
  return dialog;
}

async function addAll(page: Page) {
  const dialog = await openDialog(page);
  await dialog.getByRole('button', { name: 'Add 3 specs' }).click();
  await expect(dialog).toBeHidden();
}

const store = (page: Page) => page.evaluate(() => window.__kurloE2E.store);

test('adds .proto and AsyncAPI specs next to OpenAPI and builds their collections', async ({ page }) => {
  await installSpecs(page);
  const dialog = await openDialog(page);
  await expect(dialog.getByText('gRPC · 3 methods · imports 1 file')).toBeVisible();
  await expect(dialog.getByText('1.3.0 · AsyncAPI 3.0.0 · Kafka · 2 operations · 2 $ref files')).toBeVisible();
  await expect(dialog.getByText('1.3.0 · AsyncAPI 3.0.0 · redis · 2 operations · reference only')).toBeVisible();
  await expect(dialog.getByRole('checkbox', { name: /money\.proto/ })).not.toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: /money\.proto/ })).toBeEnabled();
  await expect(dialog.getByRole('checkbox', { name: /users\.proto/ })).toBeDisabled();
  await reviewShot(dialog, { path: test.info().outputPath('spec-kinds-add.png') });
  await captureDocsScreenshot(page, 'specs-add-kinds');

  await dialog.getByRole('radio', { name: 'gRPC' }).click();
  await expect(dialog.locator('.apispec-add-candidate-path')).toHaveCount(3);
  await dialog.getByRole('radio', { name: 'All' }).click();
  await dialog.getByRole('textbox', { name: 'Proto import paths' }).fill('proto, ./third_party/');
  await dialog.getByRole('textbox', { name: 'Proto import paths' }).press('Enter');
  await expect.poll(() => page.evaluate(() => (window as unknown as { __specs: { inspected: unknown[][] } }).__specs.inspected.at(-1)?.[4])).toEqual(['proto', 'third_party']);
  await dialog.getByRole('button', { name: 'Add 3 specs' }).click();
  await expect(dialog).toBeHidden();

  const saved = await store(page);
  const apiSpecs = saved.workspaces?.[0]?.apiSpecs;
  expect(apiSpecs?.sources[0].protoPaths).toEqual(['proto', 'third_party']);
  expect(apiSpecs?.specs.map(spec => [spec.id, spec.kind, spec.version])).toEqual(expect.arrayContaining([['orders', 'asyncapi', '1.3.0'], ['cache', 'asyncapi', '1.3.0'], ['payments', 'proto', '11111111aaaa']]));
  expect(saved.collections.filter(collection => collection.specs?.length).map(collection => [collection.name, collection.specs])).toEqual(expect.arrayContaining([['Order events', ['orders']], ['payments.v1.Payments', ['payments']]]));
  expect(saved.collections.some(collection => collection.name === 'Cache events')).toBe(false);
  const create = saved.requests.find(request => request.name === 'Create');
  expect(create).toMatchObject({ requestType: 'grpc', grpcProtoFilePath: 'spec:payments', grpcMethod: 'payments.v1.Payments/Create' });

  const tree = page.locator('.apispec-sidebar');
  await expect(tree.locator('.apispec-sidebar-kind')).toHaveText(['EVENT', 'EVENT', 'gRPC']);
  await expect(tree.locator('.apispec-sidebar-spec', { hasText: 'Payments' })).toContainText('payments.v1');
  await reviewShot(page, { path: test.info().outputPath('spec-kinds-tree.png') });
});

test('reads gRPC services and events, and tries a method', async ({ page }) => {
  await installSpecs(page);
  await addAll(page);
  const tree = page.locator('.apispec-sidebar');
  const reference = page.getByLabel('API reference');
  await tree.getByRole('button', { name: /payments\.proto/ }).click();
  await expect(reference.getByText('gRPC proto3')).toBeVisible();
  await expect(reference.getByText('3 of 3 operations have a request')).toBeVisible();
  await reference.getByRole('navigation', { name: 'Operations' }).getByRole('button', { name: /Watch/ }).click();
  await expect(reference.getByText('The server streams its answer.')).toBeVisible();
  await reference.getByRole('navigation', { name: 'Operations' }).getByRole('button', { name: /Create/ }).click();
  await expect(reference.getByRole('table', { name: 'Request fields' }).getByText('Account to charge.')).toBeVisible();
  await reviewShot(page, { path: test.info().outputPath('spec-kinds-grpc.png') });
  if (process.env.KURLO_DOCS_SCREENSHOT_DIR) await expect(page.getByText(/^Added 3 specs/)).toBeHidden();
  await captureDocsScreenshot(page, 'specs-reference-grpc');

  await tree.getByRole('button', { name: /orders\/asyncapi\.yaml/ }).click();
  await expect(reference.getByText('The service sends this message. In Kurlo you consume it.')).toBeVisible();
  await expect(reference.getByRole('table', { name: 'OrderPlaced fields' }).getByText('Order number')).toBeVisible();
  await reviewShot(page, { path: test.info().outputPath('spec-kinds-events.png') });
  await tree.getByRole('button', { name: /events\/cache\.yaml/ }).click();
  await expect(reference.getByText('Kurlo has no redis requests, so it is here to read.')).toBeVisible();
  await expect(reference.getByRole('button', { name: 'Try it' })).toHaveCount(0);

  await tree.getByRole('button', { name: /payments\.proto/ }).click();
  await reference.getByRole('button', { name: 'Try it' }).click();
  await page.getByRole('tab', { name: 'Service definition' }).click();
  await expect(page.getByRole('button', { name: 'Spec from this workspace' })).toHaveText(/payments\.v1\.Payments/);
  await reviewShot(page, { path: test.info().outputPath('spec-kinds-service.png') });
  await page.getByRole('button', { name: 'Refresh server reflection' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __specs: { discovered: Array<Record<string, unknown>> } }).__specs.discovered.at(-1))).toMatchObject({
    protoFilePath: 'spec:payments', useReflection: false, specs: { payments: { kind: 'proto', git: repo, path: 'proto/payments/v1/payments.proto', version: '11111111aaaa' } },
  });
});

test('reviews a new version, adds a request for a new method and leaves the others alone', async ({ page }) => {
  await installSpecs(page);
  await addAll(page);
  await page.evaluate(() => { (window as unknown as { __specs: { head: string } }).__specs.head = 'a07e55b0c1d2'; });
  const tree = page.locator('.apispec-sidebar');
  await tree.locator('.apispec-sidebar-source').click();
  await page.getByRole('button', { name: 'Fetch now' }).click();
  await page.getByRole('button', { name: 'Review a07e55b' }).click();
  const review = page.getByLabel('Review a new version');
  await expect(review.getByRole('region', { name: 'Removed' })).toContainText('Cancel');
  await expect(review.getByText('1 request will fail: the operation is gone.')).toBeVisible();
  await expect(review.getByRole('region', { name: 'Changed' })).toContainText('Request: amount: string · int64 → common.v1.Money');
  await expect(review.getByRole('region', { name: 'Added' }).getByRole('checkbox', { name: 'Add a request' })).toBeChecked();
  await reviewShot(page, { path: test.info().outputPath('spec-kinds-review.png') });
  if (process.env.KURLO_DOCS_SCREENSHOT_DIR) await expect(page.getByText(/^Added 3 specs/)).toBeHidden();
  await captureDocsScreenshot(page, 'specs-review');
  const before = (await store(page)).requests.filter(request => request.requestType === 'grpc');
  await review.getByRole('button', { name: 'Move to a07e55b' }).click();
  await expect(page.getByLabel('API reference')).toBeVisible();
  const saved = await store(page);
  expect(saved.workspaces?.[0]?.apiSpecs?.specs.find(spec => spec.id === 'payments')?.version).toBe('a07e55b0c1d2');
  const after = saved.requests.filter(request => request.requestType === 'grpc');
  expect(after.map(request => request.name).sort()).toEqual(['Cancel', 'Create', 'Refund', 'Watch']);
  expect(after.find(request => request.name === 'Create')?.bodyContent).toBe(before.find(request => request.name === 'Create')?.bodyContent);
});

test('picks a spec as the schema of a Kafka message', async ({ page }) => {
  await installSpecs(page);
  await addAll(page);
  await page.locator('.apispec-sidebar').getByRole('button', { name: /orders\/asyncapi\.yaml/ }).click();
  const reference = page.getByLabel('API reference');
  await reference.getByRole('navigation', { name: 'Operations' }).getByRole('button', { name: /Place an order/ }).click();
  await reference.getByRole('complementary', { name: 'Use this operation' }).getByRole('button', { name: 'Place an order' }).click();
  const schema = page.getByRole('group', { name: 'Message schema' });
  await expect(schema).toContainText('Order events');
  await reviewShot(page, { path: test.info().outputPath('spec-kinds-kafka.png') });
  await schema.getByRole('button', { name: 'Clear message schema' }).click();
  await page.getByRole('button', { name: /^Message schema/ }).click();
  await page.getByRole('option', { name: 'Order events' }).click();
  await expect(schema).toContainText('1.3.0');
});

test('warns before removing a spec that requests read', async ({ page }) => {
  await installSpecs(page);
  await addAll(page);
  await page.locator('.apispec-sidebar-line', { hasText: 'payments.v1' }).click({ button: 'right' });
  await page.getByRole('button', { name: 'Remove spec' }).click();
  await expect(page.getByText('3 requests read a schema from it and will stop working until you choose another one.')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click();
  await expect.poll(async () => (await store(page)).collections.some(collection => collection.specs?.includes('payments'))).toBe(false);
});

test('keeps names and versions readable in a narrow window', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 640 });
  await installSpecs(page);
  await addAll(page);
  await page.locator('.apispec-sidebar').getByRole('button', { name: /payments\.proto/ }).click();
  await expect(page.locator('.apispec-sidebar-spec', { hasText: 'Payments' }).locator('.apispec-sidebar-version')).toHaveText('1111111');
  await expect(page.getByLabel('API reference').getByRole('button', { name: 'Try it' })).toBeInViewport();
  await reviewShot(page, { path: test.info().outputPath('spec-kinds-narrow.png') });
  await page.locator('.apispec-sidebar-source').click();
  await expect(page.getByRole('textbox', { name: 'Proto import paths' })).toBeVisible();
  await reviewShot(page, { path: test.info().outputPath('spec-kinds-source.png') });
});
