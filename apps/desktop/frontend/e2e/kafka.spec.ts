import { expect, test } from '@playwright/test';
import { chooseRequestType, fillCodeEditor } from './support/actions';
import { installKurloBridge, type E2EWindow } from './support/bridge';
import { reviewShot } from './support/reviewShot';
import { captureDocsScreenshot } from './support/screenshots';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('produces and consumes Kafka records and saves the subscription', async ({ page }) => {
  await installKurloBridge(page);
  await page.goto('/');
  await page.evaluate(() => {
    const bridge = (window as E2EWindow).go.api.App;
    bridge.ListKafkaTopics = async () => ['orders.created', 'orders.paid', 'shipments.created'];
    bridge.SendRequest = async req => {
      window.__kurloE2E.sentRequests.push(req);
      const record = { topic: 'orders.created', key: 'order-42', value: '{"id":42,"event":"created"}', partition: 1, offset: '108', timestamp: '2026-01-01T11:23:10Z', headers: [] };
      return { statusCode: 200, status: req.kafka?.mode === 'produce' ? 'Produced' : 'Consumed', body: JSON.stringify(req.kafka?.mode === 'consume' ? [record, { ...record, key: 'order-43', value: '{"id":43,"event":"created"}', offset: '109' }, { ...record, key: 'order-44', value: '{"id":44,"event":"created"}', offset: '110' }] : [record]), headers: [], duration: 12 };
    };
  });
  await page.getByLabel('New unsaved request').click();
  await chooseRequestType(page, 'Kafka');
  await page.getByLabel('Bootstrap brokers').fill('localhost:9092');
  await expect(page.locator('.saved-request-tab.active svg[data-kind="kafka"]')).toBeVisible();
  await expect(page.getByLabel('Method and protocol').first().locator('svg[data-kind="kafka"]')).toBeVisible();
  await page.getByLabel('Producer topic').fill('orders.created');
  await page.getByLabel('Message key', { exact: true }).fill('order-42');
  await fillCodeEditor(page, 'kafka-message-editor', '{"id":42,"event":"created"}');
  await page.getByRole('button', { name: 'Test connection' }).click();
  await expect(page.getByRole('button', { name: 'Connected', exact: true })).toBeVisible();
  await page.locator('.btn-send').click();
  await expect(page.getByLabel('Kafka response')).toContainText('Produced');
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.sentRequests.at(-1))).toMatchObject({
    url: 'localhost:9092', body: '{"id":42,"event":"created"}', kafka: { mode: 'produce', topic: 'orders.created', key: 'order-42' },
  });
  await captureDocsScreenshot(page, 'request-kafka-producer');
  await page.getByRole('button', { name: 'Kafka operation: Produce' }).click();
  await page.getByRole('option', { name: 'Consume', exact: true }).click();
  await page.getByRole('checkbox', { name: 'orders.created' }).check();
  await page.getByRole('button', { name: 'Start from: Latest' }).click();
  await page.getByRole('option', { name: 'Earliest' }).click();
  await page.getByLabel('Stop value').fill('3');
  await page.locator('.btn-send').click();
  await expect(page.getByLabel('Kafka response')).toContainText('Consumed');
  await page.getByRole('tab', { name: 'Metadata', exact: true }).click();
  await expect(page.getByLabel('Selected Kafka record')).toContainText('"offset": "108"');
  await page.getByRole('tab', { name: 'Value', exact: true }).click();
  await captureDocsScreenshot(page, 'request-kafka');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const dialog = page.getByRole('dialog');
  if (await dialog.isVisible()) await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.store.requests.find(r => r.requestType === 'kafka' && !r.isDraft)?.kafka)).toMatchObject({
    mode: 'consume', topics: [{ name: 'orders.created' }], startFrom: 'earliest', stopValue: '3',
  });
  const saved = await page.evaluate(() => window.__kurloE2E.store.requests.find(r => r.requestType === 'kafka' && !r.isDraft)!);
  const tab = page.locator('.saved-request-tab.active');
  await tab.hover();
  await tab.getByLabel('Close tab').click();
  await expect(page.locator('.collection-request').filter({ hasText: saved.name }).first().locator('svg[data-kind="kafka"]')).toBeVisible();
  await page.locator('.collection-request').filter({ hasText: saved.name }).first().click();
  await expect(page.getByLabel('Bootstrap brokers')).toHaveValue('localhost:9092');
  await expect(page.getByLabel('Stop value')).toHaveValue('3');
  await expect(page.getByLabel('Consume settings')).toContainText('orders.created');
  await page.evaluate(() => {
    const bridge = (window as E2EWindow).go.api.App;
    bridge.SendRequest = req => new Promise(resolve => {
      window.__kurloE2E.emit('kafka:records:' + req.kafkaStreamId, [{ topic: 'orders.created', key: null, value: 'live order', partition: 1, offset: '112', timestamp: '2026-01-01T12:00:00Z', headers: [] }]);
      bridge.CancelRequest = async () => { resolve({ error: 'context canceled' }); };
    });
  });
  await page.locator('.btn-send').click();
  await expect(page.getByLabel('Selected Kafka record')).toContainText('live order');
  await page.locator('.btn-send').click();
  await expect(page.getByLabel('Kafka response')).toContainText('Stopped');
  await expect(page.getByLabel('Selected Kafka record')).toContainText('live order');
});

test('keeps thousands of topics and records responsive and selectable', async ({ page }) => {
  await installKurloBridge(page);
  await page.goto('/');
  await page.evaluate(() => {
    const bridge = (window as E2EWindow).go.api.App;
    bridge.ListKafkaTopics = async () => Array.from({ length: 3000 }, (_, i) => `topic.${String(i).padStart(4, '0')}`);
    bridge.SendRequest = async () => {
      const records = Array.from({ length: 10000 }, (_, i) => ({ topic: 'topic.0001', key: 'key-' + i, value: JSON.stringify({ i }), partition: i % 3, offset: String(1000000 + i), timestamp: new Date(1767268990000 + i * 1000).toISOString(), headers: [] }));
      return { statusCode: 200, status: 'Consumed', body: JSON.stringify(records), headers: [], duration: 10 };
    };
  });
  await page.getByLabel('New unsaved request').click();
  await chooseRequestType(page, 'Kafka');
  await page.getByLabel('Bootstrap brokers').fill('localhost:9092');
  await page.getByRole('button', { name: 'Kafka operation: Produce' }).click();
  await page.getByRole('option', { name: 'Consume', exact: true }).click();
  await page.getByRole('button', { name: 'Test connection' }).click();
  await expect(page.getByText('3000', { exact: true })).toBeVisible();
  expect(await page.locator('.topic-option').count()).toBeLessThan(400);
  await page.getByLabel('Filter topics').fill('2999');
  await page.getByRole('checkbox', { name: 'topic.2999' }).check();
  await expect(page.getByLabel('Consume settings')).toContainText('topic.2999');
  await page.locator('.btn-send').click();
  await expect(page.getByLabel('Kafka response')).toContainText('10,000 messages');
  expect(await page.locator('.kafka-record').count()).toBeLessThan(400);
  await page.locator('.record-rows').evaluate(node => { node.scrollTop = node.scrollHeight; });
  await page.locator('.kafka-record').filter({ hasText: 'key-9998' }).click();
  const chosen = page.locator('.kafka-record[aria-selected="true"]');
  await expect(chosen).toContainText('key-9998');
  await page.keyboard.press('ArrowDown');
  await expect(chosen).toContainText('key-9999');
  await page.keyboard.press('Home');
  await expect(chosen).toContainText('key-0');
  await expect(chosen).toBeFocused();
  await page.keyboard.press('Backspace');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.keyboard.press('End');
  await expect(chosen).toContainText('key-9999');
  await expect(chosen).toBeInViewport();
  await expect(chosen).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await page.getByRole('tab', { name: 'Metadata', exact: true }).click();
  await expect(page.getByLabel('Selected Kafka record')).toContainText('"offset": "1009998"');
  await page.getByRole('button', { name: 'Search response' }).click();
  await page.getByLabel('Search messages').fill('key-42');
  await expect(page.locator('.kafka-record').first()).toContainText('key-42');
});

test('lays out Kafka broker settings like other request settings', async ({ page }) => {
  await installKurloBridge(page);
  await page.goto('/');
  await page.getByLabel('New unsaved request').click();
  await chooseRequestType(page, 'Kafka');
  await page.getByLabel('Bootstrap brokers').fill('localhost:9092');
  await page.getByLabel('Producer topic').fill('orders.created');
  await page.getByRole('tab', { name: 'Settings', exact: true }).click();
  const settings = page.locator('.settings-section');
  await expect(settings.locator('.settings-title')).toHaveText('Broker connection');
  await expect(settings.getByRole('button', { name: 'Save as default' })).toBeVisible();
  for (const name of ['Secure connection (TLS)', 'Compression', 'Request timeout']) {
    await expect(settings.locator('.settings-row-title', { hasText: name })).toBeVisible();
  }
  const timeout = settings.locator('.setting-inline-number input.setting-number');
  await timeout.fill('5000');
  await page.locator('.btn-send').click();
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.sentRequests.at(-1)?.timeoutMs)).toBe(5000);
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-kafka-settings.png') });
});

test('names the failed Kafka operation like other request errors', async ({ page }) => {
  await installKurloBridge(page);
  await page.goto('/');
  await page.evaluate(() => {
    (window as E2EWindow).go.api.App.SendRequest = async () => ({ statusCode: 0, status: '', body: '[]', headers: [], duration: 200, error: 'the brokers did not answer within 200 ms; raise Request timeout in Settings or check the broker address' });
  });
  await page.getByLabel('New unsaved request').click();
  await chooseRequestType(page, 'Kafka');
  await page.getByLabel('Bootstrap brokers').fill('localhost:9092');
  await page.getByLabel('Producer topic').fill('orders.created');
  await page.locator('.btn-send').click();
  await expect(page.locator('.kafka-response .request-error-title')).toHaveText('Could not produce');
  await page.getByRole('button', { name: 'Kafka operation: Produce' }).click();
  await page.getByRole('option', { name: 'Consume', exact: true }).click();
  await expect(page.locator('.kafka-response .request-error-title')).toHaveText('Could not produce');
  await page.getByRole('button', { name: 'Kafka operation: Consume' }).click();
  await page.getByRole('option', { name: 'Produce', exact: true }).click();
  await expect(page.locator('.kafka-response .request-error-card')).toContainText('did not answer within 200 ms');
});

test('decodes registry records and keeps the registry settings with the request', async ({ page }) => {
  await installKurloBridge(page);
  await page.goto('/');
  await page.evaluate(() => {
    const bridge = (window as E2EWindow).go.api.App;
    bridge.ListSchemaSubjects = async req => {
      window.__kurloE2E.sentRequests.push(req);
      return Array.from({ length: 12 }, (_, i) => `subject-${i}`);
    };
    bridge.SendRequest = async req => {
      window.__kurloE2E.sentRequests.push(req);
      const base = { topic: 'orders', partition: 0, timestamp: '2026-01-01T11:23:10Z', headers: [] };
      const records = [
        { ...base, offset: '418', key: 'o-17', value: '{"id":9007199254740993,"total":"12.34"}', validation: 'Valid', valueSchema: { id: 41, subject: 'orders-value', version: 3, type: 'AVRO', message: 'shop.Order' } },
        { ...base, offset: '419', key: 'o-18', value: 'AAAAACoC', encoding: 'base64', validation: 'Not decoded', schemaIssue: 'schema ID 42 is not in this Schema Registry' },
      ];
      return { statusCode: 200, status: 'Consumed', body: JSON.stringify(records), headers: [], duration: 10 };
    };
  });
  await page.getByLabel('New unsaved request').click();
  await chooseRequestType(page, 'Kafka');
  await page.getByLabel('Bootstrap brokers').fill('localhost:9092');
  await page.getByRole('button', { name: 'Kafka operation: Produce' }).click();
  await page.getByRole('option', { name: 'Consume', exact: true }).click();
  await page.getByLabel('Topic name or pattern').fill('orders');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('tab', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Test registry' })).toBeDisabled();
  await page.locator('#request-registry-url').fill('https://registry.example.com');
  await expect(page.locator('.settings-row-title', { hasText: 'Verify server certificate' })).toBeVisible();
  await page.getByRole('button', { name: 'Schema Registry authentication: None' }).click();
  await page.getByRole('option', { name: 'Username and password' }).click();
  await page.locator('#request-registry-user').fill('key');
  await page.locator('#request-registry-password').fill('secret');
  await page.getByRole('button', { name: 'Test registry' }).click();
  await expect(page.getByText('Connected · 12 subjects')).toBeVisible();
  await page.locator('#request-registry-password').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/kafka-registry-settings.png' });
  await page.locator('.btn-send').click();
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.sentRequests.at(-1)?.schemaRegistry)).toEqual({ url: 'https://registry.example.com', auth: 'basic', user: 'key', password: 'secret' });
  const detail = page.getByLabel('Selected Kafka record');
  await expect(page.locator('.kafka-record').first()).toContainText('Avro · v3');
  await expect(detail).toContainText('"id": 9007199254740993');
  await page.getByRole('tab', { name: 'Metadata', exact: true }).click();
  await expect(detail).toContainText('"subject": "orders-value"');
  await page.locator('.kafka-record').nth(1).click();
  await expect(detail).toContainText('schema ID 42 is not in this Schema Registry');
  await page.screenshot({ path: 'test-results/kafka-registry-records.png' });
  await page.setViewportSize({ width: 760, height: 620 });
  await page.screenshot({ path: 'test-results/kafka-registry-narrow.png' });
});

test('shares a collection registry with its requests until a request sets its own', async ({ page }) => {
  await installKurloBridge(page, '', 'browser/e2e', false, {
    collections: [{ id: 'shop', workspaceId: 'workspace-e2e', name: 'Shop events' }],
    requests: [{ id: 'orders', collectionId: 'shop', collection: 'Shop events', name: 'Orders', requestType: 'kafka', url: 'localhost:9092', auth: { type: 'none' }, bodyType: 'none', body: '', kafka: { mode: 'consume', topics: [{ name: 'orders' }] } }],
  });
  await page.goto('/');
  await page.locator('.collection-name').filter({ hasText: 'Shop events' }).click({ button: 'right' });
  await page.locator('.menu-item').filter({ hasText: /settings/i }).first().click();
  await page.locator('.collection-tabs').getByRole('tab', { name: 'Proxy', exact: true }).click();
  await page.locator('#collection-registry-url').fill('https://shared.example.com');
  await page.getByRole('button', { name: 'Schema Registry authentication: None' }).click();
  await page.getByRole('option', { name: 'Bearer token' }).click();
  await page.locator('#collection-registry-password').fill('shared-token');
  await page.screenshot({ path: 'test-results/kafka-registry-collection.png' });
  await page.locator('.collection-workspace').getByRole('button', { name: /^Save/ }).first().click();
  await page.locator('.collection-request').filter({ hasText: 'Orders' }).first().click();
  await page.locator('.btn-send').click();
  const sent = () => page.evaluate(() => window.__kurloE2E.sentRequests.at(-1)?.schemaRegistry);
  await expect.poll(sent).toEqual({ url: 'https://shared.example.com', auth: 'bearer', user: '', password: 'shared-token' });
  await page.getByRole('tab', { name: 'Settings', exact: true }).click();
  await expect(page.getByText('Applied from collection: https://shared.example.com')).toBeVisible();
  await page.locator('#request-registry-url').fill('https://own.example.com');
  await page.locator('.btn-send').click();
  await expect.poll(sent).toEqual({ url: 'https://own.example.com', auth: 'none', user: '', password: '' });
});

test('produces a message with a registry schema', async ({ page }) => {
  await installKurloBridge(page, '', 'browser/e2e', false, {
    collections: [{ id: 'shop', workspaceId: 'workspace-e2e', name: 'Shop events', defaults: { settings: { schemaRegistryUrl: 'https://shared.example.com' } } }],
    requests: [
      { id: 'orders', collectionId: 'shop', collection: 'Shop events', name: 'Orders', requestType: 'kafka', url: 'localhost:9092', auth: { type: 'none' }, bodyType: 'text', bodyContent: '', kafka: { mode: 'produce', topic: 'orders' } },
    ],
  });
  await page.goto('/');
  await page.evaluate(() => {
    const bridge = (window as E2EWindow).go.api.App;
    bridge.ListSchemaSubjects = async () => ['invoices-value', 'orders-value'];
    bridge.DescribeKafkaSchema = async (req, key) => {
      window.__kurloE2E.sentRequests.push(req);
      if (req.kafka?.schemaSubject === 'missing') throw new Error('the Schema Registry has no subject missing');
      return key
        ? { type: 'AVRO', id: 3, version: 1, versions: [1], messages: [], example: '""' }
        : { type: 'PROTOBUF', id: 7, version: 4, versions: [2, 4], messages: ['shop.Ignored', 'shop.Order'], example: '{"id":"0","note":""}' };
    };
    bridge.SendRequest = async req => {
      window.__kurloE2E.sentRequests.push(req);
      return { statusCode: 200, status: 'Produced', body: JSON.stringify([{ topic: 'orders', partition: 0, offset: '1', timestamp: '2026-01-01T11:23:10Z', key: '"o-1"', value: '{"id":"0"}', validation: 'Valid', valueSchema: { id: 7, version: 4, type: 'PROTOBUF' }, headers: [] }]), headers: [], duration: 10 };
    };
  });
  await page.locator('.collection-request').filter({ hasText: 'Orders' }).first().click();
  await page.getByRole('button', { name: 'Message format: JSON' }).click();
  await page.getByRole('option', { name: 'Protobuf' }).click();
  const picker = page.getByRole('group', { name: 'Message schema' });
  await picker.getByRole('button', { name: 'Insert example' }).click();
  await expect(page.getByTestId('kafka-message-editor')).toContainText('"note": ""');
  await picker.getByRole('button', { name: /^Message type/ }).click();
  await page.getByRole('option', { name: 'shop.Order', exact: true }).click();
  await picker.getByRole('button', { name: /^Message schema version/ }).click();
  await page.getByRole('option', { name: 'v2', exact: true }).click();
  await page.getByRole('button', { name: 'Key format: Text' }).click();
  await page.getByRole('option', { name: 'Avro' }).click();
  await page.getByLabel('Message key', { exact: true }).fill('o-1');
  await expect(page.getByRole('group', { name: 'Key schema' })).toBeVisible();
  await page.screenshot({ path: 'test-results/kafka-producer-schema.png' });
  await page.locator('.btn-send').click();
  await expect(page.locator('.kafka-record').first()).toContainText('Protobuf · v4');
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.sentRequests.at(-1))).toMatchObject({
    schemaRegistry: { url: 'https://shared.example.com' }, kafka: { format: 'protobuf', schemaVersion: '2', schemaMessage: 'shop.Order', keyFormat: 'avro' },
  });
  await picker.getByLabel('Message schema subject').fill('missing');
  await expect(picker.getByRole('status')).toContainText('no subject missing');
  await expect(picker.getByRole('button', { name: /^Message schema version: Latest/ })).toBeVisible();
  await page.setViewportSize({ width: 760, height: 620 });
  await page.screenshot({ path: 'test-results/kafka-producer-schema-narrow.png' });
});

test('points to Settings when a registry format has no registry', async ({ page }) => {
  await installKurloBridge(page);
  await page.goto('/');
  await page.getByLabel('New unsaved request').click();
  await chooseRequestType(page, 'Kafka');
  await page.getByRole('button', { name: 'Message format: JSON' }).click();
  await page.getByRole('option', { name: 'Avro' }).click();
  await page.getByRole('group', { name: 'Message schema' }).getByRole('button', { name: 'Open Settings' }).click();
  await expect(page.locator('#request-registry-url')).toBeVisible();
});

test('reads and sends messages with local Protobuf and Avro files', async ({ page }) => {
  await installKurloBridge(page, '', 'browser/e2e', false, {
    collections: [{ id: 'shop', workspaceId: 'workspace-e2e', name: 'Shop events' }],
    requests: [
      { id: 'send', collectionId: 'shop', collection: 'Shop events', name: 'Send order', requestType: 'kafka', url: 'localhost:9092', auth: { type: 'none' }, bodyType: 'text', bodyContent: '', kafka: { mode: 'produce', topic: 'orders' } },
      { id: 'read', collectionId: 'shop', collection: 'Shop events', name: 'Read orders', requestType: 'kafka', url: 'localhost:9092', auth: { type: 'none' }, bodyType: 'text', bodyContent: '', kafka: { mode: 'consume', topics: [{ name: 'orders' }] } },
    ],
  });
  await page.goto('/');
  await page.evaluate(() => {
    const bridge = (window as E2EWindow).go.api.App;
    bridge.OpenFileDialog = async title => (title.includes('.avsc') ? 'schemas/key.avsc' : 'schemas/order.proto');
    bridge.DescribeKafkaSchemaFile = async (path, message) => {
      if (path.endsWith('.avsc')) return { type: 'AVRO', id: 0, version: 0, versions: [], messages: [], example: '{"tenant":""}' };
      if (path.includes('broken')) throw new Error('broken.proto: syntax error');
      return { type: 'PROTOBUF', id: 0, version: 0, versions: [], messages: ['shop.Money', 'shop.Order'], example: message ? '{"id":"0"}' : '' };
    };
    bridge.SendRequest = async req => {
      window.__kurloE2E.sentRequests.push(req);
      return { statusCode: 200, status: 'Produced', body: '[]', headers: [], duration: 10 };
    };
  });
  await page.locator('.collection-request').filter({ hasText: 'Send order' }).first().click();
  await page.getByRole('button', { name: 'Message format: JSON' }).click();
  await page.getByRole('option', { name: 'Protobuf' }).click();
  const picker = page.getByRole('group', { name: 'Message schema' });
  await picker.getByRole('button', { name: 'Message schema source: Registry' }).click();
  await page.getByRole('option', { name: 'File', exact: true }).click();
  await expect(picker.getByRole('button', { name: 'Insert example' })).toBeDisabled();
  await picker.getByRole('button', { name: 'Choose file…' }).click();
  await picker.getByRole('button', { name: 'Message type: Choose a type' }).click();
  await page.getByRole('option', { name: 'shop.Order', exact: true }).click();
  await picker.getByRole('button', { name: 'Insert example' }).click();
  await expect(page.getByTestId('kafka-message-editor')).toContainText('"id": "0"');
  await page.screenshot({ path: 'test-results/kafka-producer-file.png' });
  await page.locator('.btn-send').click();
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.sentRequests.at(-1)?.kafka)).toMatchObject({ format: 'protobuf', schemaSource: 'file', schemaPath: 'schemas/order.proto', schemaMessage: 'shop.Order' });
  await picker.getByLabel('Message schema file', { exact: true }).fill('schemas/broken.proto');
  await expect(picker.getByRole('status')).toContainText('syntax error');

  await page.locator('.collection-request').filter({ hasText: 'Read orders' }).first().click();
  await page.getByLabel('Consume settings').getByRole('button', { name: 'Choose file…' }).click();
  await page.getByRole('button', { name: 'Message type: Choose a type' }).click();
  await page.getByRole('option', { name: 'shop.Order', exact: true }).click();
  await page.locator('.bounds').getByRole('button', { name: 'Choose file…' }).click();
  await page.getByLabel('Key schema for orders', { exact: true }).fill('schemas/key.avsc');
  await page.screenshot({ path: 'test-results/kafka-consumer-file.png' });
  await page.locator('.btn-send').click();
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.sentRequests.at(-1)?.kafka?.topics)).toEqual([{ name: 'orders', schemaPath: 'schemas/order.proto', schemaMessage: 'shop.Order', keySchemaPath: 'schemas/key.avsc', keySchemaMessage: '' }]);
});
