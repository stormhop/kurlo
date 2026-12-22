import { expect, test, type Page } from '@playwright/test';
import { chooseRequestType } from './support/actions';
import { installKurloBridge, type E2EWindow } from './support/bridge';

type Batch = { from: number; count: number; size: number };
type StressWindow = E2EWindow & { __push?: (batch: Batch) => void };

const brokers = [
  { kind: 'RabbitMQ', url: 'RabbitMQ URL', address: 'amqp://localhost', mode: /^RabbitMQ operation/, consume: 'Consume', panel: 'RabbitMQ response', detail: 'Selected RabbitMQ message', row: '.broker-message', list: '.message-rows' },
  { kind: 'NATS', url: 'NATS server URL', address: 'nats://localhost', mode: /^NATS operation/, consume: 'Subscribe', panel: 'NATS response', detail: 'Selected NATS message', row: '.broker-message', list: '.message-rows' },
  { kind: 'Kafka', url: 'Bootstrap brokers', address: 'localhost:9092', mode: /^Kafka operation/, consume: 'Consume', panel: 'Kafka response', detail: 'Selected Kafka record', row: '.kafka-record', list: '.record-rows' },
];

async function push(page: Page, batch: Batch) {
  await page.evaluate(batch => (window as StressWindow).__push!(batch), batch);
}

for (const broker of brokers) {
  test(`keeps ${broker.kind} responsive with ten thousand messages and one huge message`, async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');
    await page.evaluate(() => {
      const w = window as StressWindow;
      w.go.api.App.SendRequest = req => new Promise(() => {
        const event = req.kafkaStreamId ? 'kafka:records:' + req.kafkaStreamId : req.natsStreamId ? 'nats:messages:' + req.natsStreamId : 'amqp:messages:' + req.amqpStreamId;
        w.__push = ({ from, count, size }) => w.__kurloE2E.emit(event, Array.from({ length: count }, (_, n) => {
          const id = from + n;
          const address = `orders.region-${id % 1000}.created`;
          return { topic: address, subject: address, routingKey: address, exchange: 'orders', key: null, partition: 0, offset: String(id), value: JSON.stringify({ id, pad: 'x'.repeat(size) }), headers: [], properties: {}, timestamp: '2026-01-01T12:00:00Z', size };
        }));
      });
    });
    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, broker.kind);
    await page.getByLabel(broker.url).fill(broker.address);
    await page.getByRole('button', { name: broker.mode }).click();
    await page.getByRole('option', { name: broker.consume, exact: true }).click();
    await page.locator('.btn-send').click();
    await expect.poll(() => page.evaluate(() => Boolean((window as StressWindow).__push))).toBe(true);
    for (let from = 0; from < 10_000; from += 1000) await push(page, { from, count: 1000, size: 100 });
    const panel = page.getByLabel(broker.panel, { exact: true });
    await expect(panel).toContainText('10,000 messages');
    await push(page, { from: 10_000, count: 1, size: 8 << 20 });
    await expect(panel).toContainText('10,001 messages');
    await page.locator(broker.list).evaluate(el => { el.scrollTop = el.scrollHeight; });
    const huge = page.locator(broker.row).filter({ hasText: '"id":10000' });
    await expect(huge).toBeVisible();
    expect(await page.locator(broker.row).count()).toBeLessThan(400);
    expect(await huge.evaluate(el => el.textContent!.length)).toBeLessThan(1000);
    await huge.click();
    const detail = page.getByLabel(broker.detail);
    await expect(detail).toContainText('The first 256 KB are shown');
    expect(await detail.locator('pre').evaluate(el => el.textContent!.length)).toBe(256 * 1024);
  });
}
