import { expect, test, type Page } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chooseRequestType, fillCodeEditor } from './support/actions';
import { installKurloBridge, type E2EWindow } from './support/bridge';
import { reviewShot } from './support/reviewShot';
import { captureDocsScreenshot } from './support/screenshots';

const shot = (page: Page, name: string, project: string) => reviewShot(page, { path: join(tmpdir(), `kurlo-nats-${name}-${project}.png`), animations: 'disabled' });

async function openNats(page: Page) {
  await installKurloBridge(page);
  await page.goto('/');
  await page.evaluate(() => {
    const bridge = (window as E2EWindow).go.api.App;
    const message = (sequence: number, subject: string, value: string) => ({ subject, value, headers: [], stream: 'ORDERS', sequence: String(sequence), timestamp: `2026-01-01T11:23:${10 + sequence}Z`, size: value.length });
    bridge.InspectNats = async () => ({
      server: 'nats-1', version: '2.14.3',
      endpoints: [{ subject: 'orders.get', service: 'orders', name: 'get' }],
      streams: [{ name: 'ORDERS', subjects: ['orders.created', 'orders.paid', 'orders.*.log'], messages: 3 }],
    });
    bridge.SendRequest = async req => {
      window.__kurloE2E.sentRequests.push(req);
      const nats = req.nats!;
      if (nats.subject === 'orders.missing') return { statusCode: 0, status: '', error: 'nobody is listening on orders.missing: the server is reachable, but no service subscribes to this subject', body: '', headers: [], duration: 2 };
      if (nats.mode === 'publish') return { statusCode: 200, status: 'Stored', body: '{"subject":"orders.created","size":23,"stream":"ORDERS","sequence":4812,"messageId":"order-17"}', headers: [], duration: 6, size: 94 };
      if (nats.mode === 'subscribe') return { statusCode: 200, status: 'Received', natsMessages: true, natsStopReason: 'end', headers: [], duration: 14, body: JSON.stringify([message(1, 'orders.created', '{"id":17,"total":"12.34"}'), message(2, 'orders.paid', '{"id":17}'), message(3, 'orders.created', '{"id":18,"total":"9.00"}')]) };
      return { statusCode: 200, status: 'Replied', body: '{"id":17,"status":"paid","total":"12.34"}', headers: [{ key: 'X-Trace', value: 'abc', enabled: true }], duration: 4, size: 41 };
    };
  });
  await page.getByLabel('New unsaved request').click();
  await chooseRequestType(page, 'NATS');
  await page.getByLabel('NATS server URL').fill('nats://localhost:4222');
}

const lastSent = (page: Page) => page.evaluate(() => window.__kurloE2E.sentRequests.at(-1));

async function chooseMode(page: Page, from: string, to: string) {
  await page.getByRole('button', { name: `NATS operation: ${from}` }).click();
  await page.getByRole('option', { name: to, exact: true }).click();
}

test('sends a NATS request to a discovered subject and shows the reply', async ({ page }, testInfo) => {
  await openNats(page);
  await expect(page.locator('.saved-request-tab.active svg[data-kind="nats"]')).toBeVisible();
  await page.getByRole('button', { name: 'Test connection' }).click();
  await expect(page.getByRole('button', { name: 'Connected', exact: true })).toBeVisible();
  await page.getByLabel('Subject', { exact: true }).click();
  await expect(page.getByText('orders.*.log')).toHaveCount(0);
  await page.getByText('orders.get', { exact: true }).last().click();
  await expect(page.getByLabel('Subject', { exact: true })).toHaveValue('orders.get');
  await fillCodeEditor(page, 'nats-message-editor', '{"id":17}');
  await page.locator('.btn-send').click();
  await expect(page.locator('.response-status-bar')).toContainText('Replied');
  await expect(page.locator('.response-body-viewer')).toContainText('paid');
  await expect.poll(() => lastSent(page)).toMatchObject({ method: 'NATS', url: 'nats://localhost:4222', body: '{"id":17}', nats: { mode: 'request', subject: 'orders.get', replies: 'first' } });
  await shot(page, 'request', testInfo.project.name);
  await captureDocsScreenshot(page, 'request-nats');
  await page.getByLabel('Subject', { exact: true }).fill('orders.missing');
  await page.locator('.btn-send').click();
  await expect(page.getByText('nobody is listening on orders.missing', { exact: false })).toBeVisible();
});

test('shows why a NATS connection test failed', async ({ page }) => {
  await openNats(page);
  await page.evaluate(() => { (window as E2EWindow).go.api.App.InspectNats = async () => { throw new Error('could not connect to the NATS server: connection refused'); }; });
  await page.getByRole('button', { name: 'Test connection' }).click();
  await expect(page.getByRole('button', { name: 'Retry connection' })).toBeVisible();
  await expect(page.getByText('could not connect to the NATS server')).toBeVisible();
  await chooseMode(page, 'Request', 'Subscribe');
  await expect(page.getByText('could not connect to the NATS server')).toBeVisible();
  await page.getByLabel('NATS server URL').fill('nats://other:4222');
  await expect(page.getByText('could not connect to the NATS server')).toHaveCount(0);
});

test('publishes to JetStream and shows the acknowledgement', async ({ page }, testInfo) => {
  await openNats(page);
  await chooseMode(page, 'Request', 'Publish');
  await page.getByLabel('Subject', { exact: true }).fill('orders.created');
  await page.getByLabel('Message ID', { exact: true }).fill('order-17');
  await page.getByRole('checkbox', { name: 'Wait for JetStream ack' }).check();
  await fillCodeEditor(page, 'nats-message-editor', '{"id":17,"total":"12.34"}');
  await expect(page.locator('.btn-send')).toContainText('Publish');
  await page.locator('.btn-send').click();
  await expect(page.locator('.response-status-bar')).toContainText('Stored');
  await expect(page.locator('.response-body-viewer')).toContainText('4812');
  await expect.poll(() => lastSent(page)).toMatchObject({ nats: { mode: 'publish', jetstream: true, messageId: 'order-17' } });
  await shot(page, 'publish', testInfo.project.name);
});

test('reads a stream, filters it and restores the saved request', async ({ page }, testInfo) => {
  await openNats(page);
  await chooseMode(page, 'Request', 'Subscribe');
  await expect(page.locator('.btn-send')).toContainText('Subscribe');
  await shot(page, 'live', testInfo.project.name);
  await page.getByRole('tab', { name: 'JetStream stream' }).click();
  await expect(page.getByRole('button', { name: 'Stop after: End of stream' })).toBeVisible();
  await page.getByLabel('Stream', { exact: true }).fill('ORDERS');
  await page.getByRole('button', { name: 'Start from: First message' }).click();
  await page.getByRole('option', { name: 'Last messages' }).click();
  await expect(page.getByLabel('Message count')).toHaveValue('100');
  await page.getByLabel('New subject').fill('orders.>');
  await page.locator('.btn-send').click();
  const panel = page.getByLabel('NATS response');
  await expect(panel).toContainText('Received');
  await expect(panel).toContainText('end of stream');
  await expect.poll(() => lastSent(page)).toMatchObject({ nats: { mode: 'subscribe', source: 'stream', stream: 'ORDERS', subjects: ['orders.>'], startFrom: 'last', startValue: '100', stopAfter: 'end' } });
  await panel.getByRole('button', { name: 'Filter by subject: All subjects' }).click();
  await panel.getByTestId('stream-header').getByRole('option', { name: 'orders.paid' }).click();
  await expect(panel.locator('.broker-message')).toHaveCount(1);
  await panel.getByRole('tab', { name: 'Metadata' }).click();
  await expect(page.getByLabel('Selected NATS message')).toContainText('"sequence": "2"');
  await panel.getByRole('button', { name: 'Filter by subject: orders.paid' }).click();
  await page.getByRole('option', { name: 'All subjects' }).click();
  await panel.getByRole('tab', { name: 'Data', exact: true }).click();
  await shot(page, 'stream', testInfo.project.name);
  await captureDocsScreenshot(page, 'request-nats-stream');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const dialog = page.getByRole('dialog');
  if (await dialog.isVisible()) await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.store.requests.find(r => r.requestType === 'nats' && !r.isDraft)?.nats)).toMatchObject({ mode: 'subscribe', stream: 'ORDERS', subjects: ['orders.>'] });
  const tab = page.locator('.saved-request-tab.active');
  await tab.hover();
  await tab.getByLabel('Close tab').click();
  await page.locator('.collection-request').filter({ has: page.locator('svg[data-kind="nats"]') }).first().click();
  await expect(page.getByLabel('Stream', { exact: true })).toHaveValue('ORDERS');
  await expect(page.getByLabel('Subject 1', { exact: true })).toHaveValue('orders.>');
});

test('streams live messages and keeps them after Stop', async ({ page }) => {
  await openNats(page);
  await chooseMode(page, 'Request', 'Subscribe');
  await page.getByLabel('New subject').fill('orders.>');
  await page.getByLabel('New subject').press('Enter');
  await page.getByLabel('Queue group').fill('billing');
  await expect(page.getByText('takes some of its messages away from your services')).toBeVisible();
  await page.evaluate(() => {
    const bridge = (window as E2EWindow).go.api.App;
    bridge.SendRequest = req => new Promise(resolve => {
      window.__kurloE2E.emit('nats:messages:' + req.natsStreamId, [{ subject: 'orders.created', value: 'live order', headers: [{ key: 'X-Trace', value: 'abc' }], timestamp: '2026-01-01T12:00:00Z', size: 10 }]);
      bridge.CancelRequest = async () => { resolve({ error: 'context canceled' }); };
    });
  });
  await page.locator('.btn-send').click();
  await expect(page.getByLabel('Selected NATS message')).toContainText('live order');
  await page.locator('.btn-send').click();
  await expect(page.getByLabel('NATS response')).toContainText('Stopped');
  await expect(page.getByLabel('Selected NATS message')).toContainText('live order');
});

test('offers NATS sign-in types and connection settings', async ({ page }, testInfo) => {
  await openNats(page);
  await page.getByRole('tab', { name: /^Authorization|^Auth/ }).first().click();
  await page.getByRole('button', { name: 'Auth type' }).click();
  await expect(page.getByRole('option')).toHaveText(['Inherit auth', 'No auth', 'Username and password', 'Token', 'NKey', 'Credentials file']);
  await page.getByRole('option', { name: 'NKey' }).click();
  await page.getByLabel('User seed').fill('SUAEXAMPLE');
  await shot(page, 'auth', testInfo.project.name);
  await page.getByRole('tab', { name: 'Settings', exact: true }).click();
  await page.getByLabel('Inbox prefix').fill('_MINE');
  await shot(page, 'settings', testInfo.project.name);
  await page.getByRole('tab', { name: /^Message/ }).click();
  await page.getByLabel('Subject', { exact: true }).fill('orders.get');
  await page.locator('.btn-send').click();
  await expect.poll(() => lastSent(page)).toMatchObject({ auth: { type: 'nkey', natsSeed: 'SUAEXAMPLE' }, nats: { inboxPrefix: '_MINE' } });
});

async function linkOrderProto(page: Page) {
  await page.evaluate(() => {
    const bridge = (window as E2EWindow).go.api.App;
    bridge.OpenFileDialog = async () => 'schemas/order.proto';
    bridge.DescribeKafkaSchemaFile = async (path, message) => {
      if (path !== 'schemas/order.proto') throw new Error(`the schema file ${path} does not exist`);
      return { type: 'PROTOBUF', version: 0, versions: [], messages: ['shop.GetOrder', 'shop.Order'], example: message ? '{"id":"0"}' : '' };
    };
  });
}

test('sends a Protobuf request and decodes the reply', async ({ page }, testInfo) => {
  await openNats(page);
  await linkOrderProto(page);
  await page.getByLabel('Subject', { exact: true }).fill('orders.get');
  await page.getByRole('button', { name: 'Message format: JSON' }).click();
  await page.getByRole('option', { name: 'Protobuf' }).click();
  const schema = page.getByRole('group', { name: 'Protobuf schema' });
  await expect(schema.getByRole('button', { name: 'Insert example' })).toBeDisabled();
  await schema.getByRole('button', { name: 'Choose file…' }).click();
  await expect(schema.getByRole('button', { name: 'Message type: Choose a type' })).toBeVisible();
  await schema.getByLabel('Protobuf schema file', { exact: true }).fill('missing.proto');
  await expect(schema).toContainText('the schema file missing.proto does not exist');
  await schema.getByLabel('Protobuf schema file', { exact: true }).fill('order.avsc');
  await expect(schema).toContainText('Choose a .proto file.');
  await schema.getByLabel('Protobuf schema file', { exact: true }).fill('schemas/order.proto');
  await schema.getByRole('button', { name: 'Insert example' }).click();
  await expect(schema).toContainText('Choose the message type first.');
  await schema.getByRole('button', { name: /^Message type/ }).click();
  await page.getByRole('option', { name: 'shop.GetOrder' }).click();
  await schema.getByRole('button', { name: 'Reply type: Not decoded' }).click();
  await page.getByRole('option', { name: 'shop.Order' }).click();
  await schema.getByRole('button', { name: 'Insert example' }).click();
  await expect(page.getByTestId('nats-message-editor')).toContainText('"id"');
  await page.locator('.btn-send').click();
  await expect(page.locator('.response-body-viewer')).toContainText('paid');
  await expect.poll(() => lastSent(page)).toMatchObject({ nats: { format: 'protobuf', schemaPath: 'schemas/order.proto', schemaMessage: 'shop.GetOrder', replyMessage: 'shop.Order' } });
  await shot(page, 'protobuf', testInfo.project.name);
  await chooseMode(page, 'Request', 'Publish');
  await expect(schema.getByRole('button', { name: /^Reply type/ })).toHaveCount(0);
});

test('decodes a subscription and marks messages that do not fit', async ({ page }, testInfo) => {
  await openNats(page);
  await linkOrderProto(page);
  await chooseMode(page, 'Request', 'Subscribe');
  await page.getByLabel('New subject').fill('orders.>');
  await page.getByLabel('New subject').press('Enter');
  const schema = page.getByRole('group', { name: 'Protobuf schema' });
  await expect(schema.getByRole('button', { name: 'Insert example' })).toHaveCount(0);
  await schema.getByRole('button', { name: 'Choose file…' }).click();
  await schema.getByRole('button', { name: /^Message type/ }).click();
  await page.getByRole('option', { name: 'shop.Order' }).click();
  await page.evaluate(() => {
    (window as E2EWindow).go.api.App.SendRequest = async req => {
      window.__kurloE2E.sentRequests.push(req);
      const base = { subject: 'orders.created', headers: [], timestamp: '2026-01-01T12:00:00Z', size: 8 };
      return { statusCode: 200, status: 'Received', natsMessages: true, natsStopReason: 'records', headers: [], duration: 5, body: JSON.stringify([{ ...base, value: '{"id":"17"}', schema: 'shop.Order' }, { ...base, value: '/2Jyb2tlbg==', encoding: 'base64', issue: 'the message does not match shop.Order' }]) };
    };
  });
  await page.locator('.btn-send').click();
  const detail = page.getByLabel('Selected NATS message');
  await expect(detail).toContainText('shop.Order');
  await expect(detail).toContainText('"id": "17"');
  await page.locator('.broker-message').first().click();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.broker-message').nth(1)).toBeFocused();
  await expect(detail).toContainText('the message does not match shop.Order');
  await expect(detail).toContainText('base64');
  await expect.poll(() => lastSent(page)).toMatchObject({ nats: { mode: 'subscribe', schemaPath: 'schemas/order.proto', schemaMessage: 'shop.Order' } });
  await shot(page, 'protobuf-read', testInfo.project.name);
});

test('fills the connection from a nats CLI context', async ({ page }, testInfo) => {
  await openNats(page);
  await page.evaluate(() => {
    const bridge = (window as E2EWindow).go.api.App;
    bridge.ListNatsContexts = async () => [{ name: 'prod', description: 'Main cluster', selected: true }, { name: 'dev' }, { name: 'gone' }];
    bridge.ReadNatsContext = async name => {
      if (name === 'gone') throw new Error('the context gone no longer exists');
      if (name === 'dev') return { url: 'nats://localhost:4222', authType: 'none', notes: [] };
      return { url: 'tls://nats.shop.test', authType: 'nkey', seed: 'SUFROMFILE', certPath: '~/c.pem', keyPath: '~/k.pem', inboxPrefix: '_MINE', handshakeFirst: true, notes: ['If your system does not trust the server, add ~/ca.pem in Settings → Certificates.'] };
    };
  });
  await page.getByLabel('NATS server URL').fill('');
  const picker = page.getByRole('button', { name: /^nats CLI context/ });
  await shot(page, 'context-url', testInfo.project.name);
  await page.setViewportSize({ width: 700, height: 720 });
  await shot(page, 'context-url-narrow', testInfo.project.name);
  await page.setViewportSize({ width: 1280, height: 720 });
  await picker.click();
  await expect(page.getByRole('option')).toHaveText(['Choose a context', 'prod · Main cluster', 'dev', 'gone']);
  await page.getByRole('option', { name: 'gone' }).click();
  await expect(page.getByText('the context gone no longer exists')).toBeVisible();
  await picker.click();
  await page.getByRole('option', { name: 'prod' }).click();
  await expect(page.getByLabel('NATS server URL')).toHaveValue('tls://nats.shop.test');
  await expect(page.getByText('add ~/ca.pem in Settings → Certificates')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Test connection' })).toBeVisible();
  await shot(page, 'context-imported', testInfo.project.name);
  await page.getByLabel('Subject', { exact: true }).fill('orders.get');
  await page.locator('.btn-send').click();
  await expect.poll(() => lastSent(page)).toMatchObject({ url: 'tls://nats.shop.test', auth: { type: 'nkey', natsSeed: 'SUFROMFILE' }, clientCertPath: '~/c.pem', clientKeyPath: '~/k.pem', nats: { inboxPrefix: '_MINE', handshakeFirst: true } });
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await expect(page.getByText('add ~/ca.pem in Settings → Certificates')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Settings', exact: true }).click();
  await shot(page, 'context-settings', testInfo.project.name);
  await picker.click();
  await page.getByRole('option', { name: 'dev' }).click();
  await expect(page.getByLabel('NATS server URL')).toHaveValue('nats://localhost:4222');
  await page.locator('.btn-send').click();
  await expect.poll(() => lastSent(page)).toMatchObject({ url: 'nats://localhost:4222', auth: { type: 'none' }, clientCertPath: '', nats: { inboxPrefix: '', handshakeFirst: false } });
});
