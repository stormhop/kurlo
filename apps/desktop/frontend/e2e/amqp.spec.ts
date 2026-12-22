import { expect, test, type Page } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chooseRequestType, fillCodeEditor } from './support/actions';
import { installKurloBridge, type E2EWindow } from './support/bridge';
import { reviewShot } from './support/reviewShot';
import { captureDocsScreenshot } from './support/screenshots';

const shot = (page: Page, name: string, project: string) => reviewShot(page, { path: join(tmpdir(), `kurlo-amqp-${name}-${project}.png`), animations: 'disabled' });

async function openRabbit(page: Page) {
  await installKurloBridge(page);
  await page.goto('/');
  await page.evaluate(() => {
    const bridge = (window as E2EWindow).go.api.App;
    const message = (second: number, routingKey: string, value: string) => ({ exchange: 'orders', routingKey, value, headers: [{ key: 'x-trace', value: 'abc' }], properties: { contentType: 'application/json', type: 'OrderEvent', persistent: true }, timestamp: `2026-01-01T11:23:${10 + second}Z`, size: value.length });
    bridge.InspectAmqp = async req => {
      if (req.url.includes('closed')) throw new Error('could not connect to RabbitMQ: connection refused');
      return { product: 'RabbitMQ', version: '4.4.2', cluster: 'rabbit@shop' };
    };
    bridge.SendRequest = async req => {
      window.__kurloE2E.sentRequests.push(req);
      const amqp = req.amqp!;
      if (amqp.routingKey === 'order.lost') return { statusCode: 0, status: '', error: 'no queue is bound to exchange "orders" for routing key "order.lost", so the message was dropped', body: '', headers: [], duration: 3 };
      if (amqp.mode === 'consume') return { statusCode: 200, status: 'Received', amqpMessages: true, amqpStopReason: amqp.source === 'queue' ? 'end' : 'records', headers: [], duration: 18, body: JSON.stringify([message(1, 'order.created', '{"id":17,"total":"12.34"}'), message(2, 'order.paid', '{"id":17}'), message(3, 'order.created', '{"id":18,"total":"9.00"}')]) };
      if (amqp.mode === 'request') return { statusCode: 200, status: 'Replied', body: '{"id":17,"status":"paid","total":"12.34"}', headers: [{ key: 'content-type', value: 'application/json', enabled: true }], duration: 4, size: 41 };
      return { statusCode: 200, status: 'Accepted', body: '{"exchange":"orders","routingKey":"order.created","size":23,"messageId":"order-17"}', headers: [], duration: 5, size: 83 };
    };
  });
  await page.getByLabel('New unsaved request').click();
  await chooseRequestType(page, 'RabbitMQ');
  await page.getByLabel('RabbitMQ URL').fill('amqp://localhost:5672');
}

const lastSent = (page: Page) => page.evaluate(() => window.__kurloE2E.sentRequests.at(-1));

async function chooseMode(page: Page, from: string, to: string) {
  await page.getByRole('button', { name: `RabbitMQ operation: ${from}` }).click();
  await page.getByRole('option', { name: to, exact: true }).click();
}

test('publishes with properties and explains a message no queue received', async ({ page }, testInfo) => {
  await openRabbit(page);
  await expect(page.locator('.saved-request-tab.active svg[data-kind="amqp"]')).toBeVisible();
  await expect(page.getByText('Routing key (queue name)')).toBeVisible();
  await page.getByLabel('Exchange', { exact: true }).fill('orders');
  await expect(page.getByText('Routing key (queue name)')).toHaveCount(0);
  await page.getByLabel('Routing key', { exact: true }).fill('order.created');
  await fillCodeEditor(page, 'amqp-message-editor', '{"id":17,"total":"12.34"}');
  await page.getByRole('tab', { name: /^Properties/ }).click();
  await page.getByLabel('Message ID', { exact: true }).fill('order-17');
  await page.getByRole('checkbox', { name: 'Persistent' }).uncheck();
  await expect(page.getByRole('tab', { name: /^Properties/ })).toContainText('2');
  await shot(page, 'properties', testInfo.project.name);
  await page.getByRole('tab', { name: /^Message/ }).click();
  await expect(page.locator('.btn-send')).toContainText('Publish');
  await page.locator('.btn-send').click();
  await expect(page.locator('.response-status-bar')).toContainText('Accepted');
  await expect.poll(() => lastSent(page)).toMatchObject({ method: 'AMQP', url: 'amqp://localhost:5672', amqp: { mode: 'publish', exchange: 'orders', routingKey: 'order.created', messageId: 'order-17', transient: true } });
  await shot(page, 'publish', testInfo.project.name);
  await page.getByLabel('Routing key', { exact: true }).fill('order.lost');
  await page.locator('.btn-send').click();
  await expect(page.getByText('no queue is bound to exchange', { exact: false })).toBeVisible();
});

test('sends a RabbitMQ request and shows the reply', async ({ page }, testInfo) => {
  await openRabbit(page);
  await page.getByRole('button', { name: 'Test connection' }).click();
  await expect(page.getByRole('button', { name: 'Connected', exact: true })).toBeVisible();
  await chooseMode(page, 'Publish', 'Request');
  await page.getByLabel('Routing key', { exact: true }).fill('orders.get');
  await fillCodeEditor(page, 'amqp-message-editor', '{"id":17}');
  await page.locator('.btn-send').click();
  await expect(page.locator('.response-status-bar')).toContainText('Replied');
  await expect(page.locator('.response-body-viewer')).toContainText('paid');
  await expect.poll(() => lastSent(page)).toMatchObject({ body: '{"id":17}', amqp: { mode: 'request', exchange: '', routingKey: 'orders.get' } });
  await shot(page, 'request', testInfo.project.name);
  await captureDocsScreenshot(page, 'request-rabbitmq');
});

test('shows why a connection test failed', async ({ page }) => {
  await openRabbit(page);
  await page.getByLabel('RabbitMQ URL').fill('amqp://closed:5672');
  await page.getByRole('button', { name: 'Test connection' }).click();
  await expect(page.getByRole('button', { name: 'Retry connection' })).toBeVisible();
  await expect(page.getByText('could not connect to RabbitMQ: connection refused')).toBeVisible();
  await page.getByLabel('RabbitMQ URL').fill('amqp://localhost:5672');
  await expect(page.getByText('could not connect to RabbitMQ: connection refused')).toHaveCount(0);
});

test('watches an exchange, filters messages and restores the saved request', async ({ page }, testInfo) => {
  await openRabbit(page);
  await page.getByRole('tab', { name: /^Properties/ }).click();
  await chooseMode(page, 'Publish', 'Consume');
  await expect(page.getByRole('tab', { name: /^Properties/ })).toHaveCount(0);
  await expect(page.locator('.btn-send')).toContainText('Consume');
  await page.getByLabel('Exchange', { exact: true }).fill('orders');
  await page.getByLabel('New binding key').fill('order.*');
  await page.locator('.btn-send').click();
  const panel = page.getByLabel('RabbitMQ response');
  await expect(panel).toContainText('Received');
  await expect.poll(() => lastSent(page)).toMatchObject({ amqp: { mode: 'consume', source: 'exchange', exchange: 'orders', bindingKeys: ['order.*'], stopAfter: 'records', stopValue: '100' } });
  await panel.getByRole('button', { name: 'Filter by routing key: All routing keys' }).click();
  await panel.getByTestId('stream-header').getByRole('option', { name: 'order.paid' }).click();
  await expect(panel.locator('.broker-message')).toHaveCount(1);
  await panel.getByRole('tab', { name: 'Metadata' }).click();
  await expect(page.getByLabel('Selected RabbitMQ message')).toContainText('"type": "OrderEvent"');
  await panel.getByRole('button', { name: 'Filter by routing key: order.paid' }).click();
  await page.getByRole('option', { name: 'All routing keys' }).click();
  await panel.getByRole('tab', { name: 'Data', exact: true }).click();
  await shot(page, 'exchange', testInfo.project.name);
  await captureDocsScreenshot(page, 'request-rabbitmq-exchange');
  await page.setViewportSize({ width: 700, height: 720 });
  await shot(page, 'exchange-narrow', testInfo.project.name);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const dialog = page.getByRole('dialog');
  if (await dialog.isVisible()) await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.store.requests.find(r => r.requestType === 'amqp' && !r.isDraft)?.amqp)).toMatchObject({ mode: 'consume', exchange: 'orders', bindingKeys: ['order.*'] });
  const tab = page.locator('.saved-request-tab.active');
  await tab.hover();
  await tab.getByLabel('Close tab').click();
  await page.locator('.collection-request').filter({ has: page.locator('svg[data-kind="amqp"]') }).first().click();
  await expect(page.getByLabel('Exchange', { exact: true })).toHaveValue('orders');
  await expect(page.getByLabel('Binding key 1', { exact: true })).toHaveValue('order.*');
});

test('browses a queue and warns before taking its messages', async ({ page }, testInfo) => {
  await openRabbit(page);
  await chooseMode(page, 'Publish', 'Consume');
  await page.getByRole('tab', { name: 'Queue', exact: true }).click();
  await page.getByLabel('Queue', { exact: true }).fill('billing');
  await expect(page.getByText('Messages go back to the queue')).toBeVisible();
  await page.getByRole('button', { name: 'Stop after: Message count' }).click();
  await page.getByRole('option', { name: 'End of queue' }).click();
  await page.locator('.btn-send').click();
  await expect(page.getByLabel('RabbitMQ response')).toContainText('end of queue');
  await expect.poll(() => lastSent(page)).toMatchObject({ amqp: { source: 'queue', queue: 'billing', read: 'browse', stopAfter: 'end' } });
  await shot(page, 'browse', testInfo.project.name);
  await page.getByRole('button', { name: 'Reading: Browse and return' }).click();
  await page.getByRole('option', { name: 'Take and remove' }).click();
  await expect(page.getByText('your services will not get them')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stop after: Message count' })).toBeVisible();
  await shot(page, 'take', testInfo.project.name);
  await page.locator('.btn-send').click();
  await expect.poll(() => lastSent(page)).toMatchObject({ amqp: { read: 'take', stopAfter: 'records', stopValue: '100' } });
});

test('streams RabbitMQ messages and keeps them after Stop', async ({ page }) => {
  await openRabbit(page);
  await chooseMode(page, 'Publish', 'Consume');
  await page.getByLabel('Exchange', { exact: true }).fill('orders');
  await page.evaluate(() => {
    const bridge = (window as E2EWindow).go.api.App;
    bridge.SendRequest = req => new Promise(resolve => {
      window.__kurloE2E.emit('amqp:messages:' + req.amqpStreamId, [{ exchange: 'orders', routingKey: 'order.created', value: 'live order', headers: [], properties: {}, timestamp: '2026-01-01T12:00:00Z', size: 10 }]);
      bridge.CancelRequest = async () => { resolve({ error: 'context canceled' }); };
    });
  });
  await page.locator('.btn-send').click();
  await expect(page.getByLabel('Selected RabbitMQ message')).toContainText('live order');
  await page.locator('.btn-send').click();
  await expect(page.getByLabel('RabbitMQ response')).toContainText('Stopped');
  await expect(page.getByLabel('Selected RabbitMQ message')).toContainText('live order');
});

test('offers RabbitMQ sign-in types, settings and the message script', async ({ page }, testInfo) => {
  await openRabbit(page);
  await page.getByRole('tab', { name: /^Authorization|^Auth/ }).first().click();
  await page.getByRole('button', { name: 'Auth type' }).click();
  await page.getByRole('option', { name: 'No auth' }).click();
  await expect(page.getByText('or guest, which RabbitMQ usually accepts only on its own machine')).toBeVisible();
  await page.getByRole('button', { name: 'Auth type' }).click();
  await expect(page.getByRole('option')).toHaveText(['Inherit auth', 'No auth', 'Username and password', 'Access token', 'OAuth 2.0', 'Client certificate']);
  await page.getByRole('option', { name: 'Client certificate' }).click();
  await shot(page, 'auth', testInfo.project.name);
  await page.getByRole('tab', { name: 'Settings', exact: true }).click();
  await page.getByLabel('Temporary queue prefix').fill('tmp.');
  await shot(page, 'settings', testInfo.project.name);
  await chooseMode(page, 'Publish', 'Consume');
  await page.getByRole('tab', { name: /^Scripts/ }).click();
  await page.getByRole('tab', { name: 'On message' }).click();
  await fillCodeEditor(page, 'message-script', 'console.log(pm.message.routingKey)');
  await page.locator('.btn-send').click();
  await expect.poll(() => lastSent(page)).toMatchObject({ auth: { type: 'clientcert' }, amqp: { mode: 'consume', queuePrefix: 'tmp.', onMessage: 'console.log(pm.message.routingKey)' } });
});

test('waits for one matching message in every broker', async ({ page }, testInfo) => {
  await openRabbit(page);
  await chooseMode(page, 'Publish', 'Consume');
  await page.getByLabel('Exchange', { exact: true }).fill('orders');
  await page.evaluate(() => {
    (window as E2EWindow).go.api.App.SendRequest = async req => {
      window.__kurloE2E.sentRequests.push(req);
      return { statusCode: 0, status: '', error: 'no message has value.orderId = "o-17" within 4000 ms; other messages read: 1532', body: '[]', amqpMessages: true, headers: [], duration: 4000 };
    };
  });
  const wait = async (option: string) => {
    await page.getByRole('button', { name: /^Stop after:/ }).click();
    await page.getByRole('option', { name: option }).click();
    await expect(page.getByLabel('Stop value')).toHaveCount(0);
    await page.getByLabel('Match field').fill('value.orderId');
    await page.getByLabel('Match value').fill('o-17');
    await page.locator('.btn-send').click();
  };
  const expected = { stopAfter: 'match', stopField: 'value.orderId', stopValue: 'o-17' };
  await wait('Matching message');
  await expect(page.getByText('other messages read: 1532')).toBeVisible();
  await expect.poll(() => lastSent(page)).toMatchObject({ amqp: { ...expected, source: 'exchange' } });
  await shot(page, 'match', testInfo.project.name);
  await page.getByRole('tab', { name: 'Queue', exact: true }).click();
  await expect(page.getByLabel('Match value')).toHaveValue('o-17');
  await page.getByRole('button', { name: /^Stop after:/ }).click();
  await page.getByRole('option', { name: 'Message count' }).click();
  await expect(page.getByLabel('Stop value')).toHaveValue('100');

  await page.getByLabel('New unsaved request').click();
  await chooseRequestType(page, 'NATS');
  await page.getByLabel('NATS server URL').fill('nats://localhost');
  await page.getByRole('button', { name: 'NATS operation: Request' }).click();
  await page.getByRole('option', { name: 'Subscribe' }).click();
  await page.getByLabel('New subject').fill('orders.>');
  await page.getByLabel('New subject').press('Enter');
  await wait('Matching message');
  await expect.poll(() => lastSent(page)).toMatchObject({ nats: expected });

  await page.getByLabel('New unsaved request').click();
  await chooseRequestType(page, 'Kafka');
  await page.getByLabel('Bootstrap brokers').fill('localhost:9092');
  await page.getByRole('button', { name: /^Kafka operation/ }).click();
  await page.getByRole('option', { name: 'Consume' }).click();
  await wait('Matching record');
  await expect.poll(() => lastSent(page)).toMatchObject({ kafka: expected });
  await shot(page, 'match-kafka', testInfo.project.name);
});
