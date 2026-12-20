import { applyTheme } from './support/contrast';
import { reviewShot } from './support/reviewShot';
import { chooseRequestSection, chooseRequestType } from './support/actions';
import { installKurloBridge } from './support/bridge';
import { installSecretProviderBridge } from './support/secretProviders';
import { expectResizeHandle, expectUnobstructed, zoomToMaximum } from './support/layout';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

async function titleStyle(title: Locator) {
  return title.evaluate(node => {
    const style = getComputedStyle(node);
    const probe = document.createElement('span');
    probe.style.color = 'var(--text)';
    document.body.append(probe);
    const text = getComputedStyle(probe).color;
    probe.remove();
    return { size: style.fontSize, weight: style.fontWeight, color: style.color === text, period: /\.$/.test(node.textContent!.trim()) };
  });
}

async function newHttpRequest(page: Page) {
  await installKurloBridge(page);
  await page.goto('/');
  await page.getByLabel('New unsaved request').click();
  await chooseRequestType(page, 'HTTP Request');
}

const TITLE = { size: '13px', weight: '500', color: true, period: false };

test.describe('UI primitives', () => {
  test('draws empty states with one title style and a bird where nothing happened yet', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 860 });
    await newHttpRequest(page);
    const idle = page.locator('.response-idle');
    await expect(idle.locator('.kurlo-bird')).toBeVisible();
    expect(await titleStyle(idle.locator('.empty-state-title'))).toEqual(TITLE);
    await page.getByRole('button', { name: 'History' }).click();
    const history = page.locator('.history-empty');
    await expect(history.locator('.kurlo-bird')).toBeVisible();
    expect(await titleStyle(history.locator('.empty-state-title'))).toEqual(TITLE);
    await reviewShot(page, { path: join(tmpdir(), 'kurlo-ui-empty-states.png'), animations: 'disabled' });
    await page.getByRole('button', { name: 'Agent', exact: true }).click();
    for (const title of ['No chats yet', 'No archived chats']) {
      if (title === 'No archived chats') await page.getByRole('button', { name: 'Archived', exact: true }).click();
      const empty = page.locator('.agent-sidebar .empty-state-sidebar');
      await expect(empty.locator('.kurlo-bird')).toBeVisible();
      await expect(empty.locator('.empty-state-title')).toHaveText(title);
      expect(await titleStyle(empty.locator('.empty-state-title'))).toEqual(TITLE);
    }
  });

  test('lines up every switch of the request settings at the right edge', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await newHttpRequest(page);
    await chooseRequestSection(page, 'Settings');
    const switches = page.locator('.request-editor .settings-row-split').getByRole('switch');
    await expect(switches.first()).toBeVisible();
    expect(await switches.count()).toBeGreaterThan(4);
    const rights = await page.locator('.request-editor .settings-row-split .switch-track').evaluateAll(tracks => tracks.map(track => Math.round(track.getBoundingClientRect().right)));
    expect(new Set(rights).size).toBe(1);
    await expect(page.locator('.request-editor .switch-state')).toHaveCount(0);
    await reviewShot(page.locator('.request-editor'), { path: join(tmpdir(), 'kurlo-ui-settings-rows.png'), animations: 'disabled' });
  });

  test('builds the request tables from one kv table with a Key placeholder', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 860 });
    await newHttpRequest(page);
    await chooseRequestSection(page, 'Headers');
    await expect(page.getByTestId('request-header-row').first().getByPlaceholder('Key', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Resize key column')).toHaveCount(1);
    await chooseRequestSection(page, 'Vars');
    await expect(page.locator('.request-vars-table').first().getByPlaceholder('Name', { exact: true })).toBeVisible();
    const nameDivider = page.getByLabel('Resize name column').first();
    await expect(nameDivider).toBeAttached();
    await expect(nameDivider).toBeHidden();
    await page.getByRole('button', { name: 'Show the response below the request' }).click();
    await expectResizeHandle(nameDivider, 'column');
    await reviewShot(page.locator('.request-editor'), { path: join(tmpdir(), 'kurlo-ui-kv-table.png'), animations: 'disabled' });
  });

  test('highlights environment column dividers across the whole table like Headers', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 860 });
    await installKurloBridge(page, '', 'browser/e2e', false, {
      environments: [{
        id: 'dev', workspaceId: 'workspace-e2e', name: 'Development',
        values: [
          { id: 1, key: 'specsDir', value: '/api/specs', enabled: true },
          { id: 2, key: 'spa', value: 'http://localhost:4200', enabled: true },
          { id: 3, key: 'db_pass', value: '', secret: true, enabled: true, secretRef: { provider: 'passwork', path: 'db', field: 'password' } },
        ],
      }],
      activeEnvironmentId: 'dev',
    });
    await installSecretProviderBridge(page, { providers: [{
      id: 'passwork', type: 'passwork', trusted: true, itemNames: { db: 'Database' }, fieldLanguage: 'ru',
    }] });
    await page.goto('/');
    await applyTheme(page, 'dark', 'nord');
    await page.getByLabel('New unsaved request').click();
    await chooseRequestSection(page, 'Headers');
    await page.getByRole('button', { name: 'Show the response below the request' }).click();
    const values = [['Referer', 'http://localhost:4200'], ['Accept', 'application/json']];
    for (const [index, [name, value]] of values.entries()) {
      const row = page.getByTestId('request-header-row').nth(index);
      await row.getByPlaceholder('Key', { exact: true }).fill(name);
      await row.getByPlaceholder('Value', { exact: true }).fill(value);
    }
    const headers = page.locator('.headers-kv-table').filter({ has: page.getByTestId('request-header-row') });
    await headers.locator('.kv-head-cell').first().click();
    const key = headers.getByLabel('Resize key column');
    await key.hover();
    const line = (handle: Locator) => handle.evaluate(node => {
      const style = getComputedStyle(node, '::before');
      return { width: style.width, color: style.backgroundColor, height: parseFloat(style.height) };
    });
    const reference = await line(key);
    expect(reference.width).toBe('1px');
    expect(reference.height).toBe((await key.boundingBox())!.height);
    const dir = process.env.KURLO_E2E_ARTIFACT_DIR ?? tmpdir();
    await reviewShot(headers, { path: join(dir, 'headers-divider.png'), animations: 'disabled' });
    await page.getByRole('button', { name: 'Environments', exact: true }).click();
    await page.locator('.environment-item-main').filter({ hasText: 'Development' }).click();
    const table = page.locator('.environment-editor-card');
    const dividers = table.locator('.kv-col-resizer');
    await expect(dividers).toHaveCount(3);
    await expectUnobstructed(table.getByRole('button', { name: /Linked to passwork/ }));
    await expectUnobstructed(table.getByRole('button', { name: 'Link spa to a secret manager' }));
    await expectUnobstructed(table.getByRole('button', { name: 'Default', exact: true }).first());
    const height = await table.evaluate(node => node.clientHeight);
    for (let i = 0; i < 3; i++) {
      const handle = dividers.nth(i);
      await handle.hover({ position: { x: 6, y: 12 } });
      await expectResizeHandle(handle, 'column');
      if (!i) await reviewShot(table, { path: join(dir, 'environment-divider.png'), animations: 'disabled' });
      expect(await line(handle)).toEqual({ ...reference, height });
      const box = (await handle.boundingBox())!;
      const column = (await table.locator('.env-column').nth(i).boundingBox())!;
      expect(Math.abs(box.x + box.width / 2 - column.x - column.width)).toBeLessThan(1);
      await page.mouse.move(box.x + box.width / 2, box.y + height - 12);
      expect(await handle.evaluate(node => node.matches(':hover'))).toBe(true);
      expect(await line(handle)).toEqual({ ...reference, height });
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + 16, box.y + height - 12, { steps: 4 });
      await page.mouse.up();
      await expect.poll(async () => (await handle.boundingBox())!.x).toBeCloseTo(box.x + 16, 0);
    }
    await page.mouse.move(0, 0);
    await dividers.first().press('ArrowLeft');
    expect(await line(dividers.first())).toEqual({ ...reference, height });
    await dividers.first().blur();
    expect(await dividers.first().evaluate(node => getComputedStyle(node, '::before').content)).toBe('none');
  });

  test('heads the cookies page with the page header and a bird empty state', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 860 });
    await newHttpRequest(page);
    await page.getByRole('button', { name: 'Cookies', exact: true }).click();
    const cookies = page.locator('.cookie-workspace');
    await expect(cookies.locator('.page-header h1')).toHaveText('Cookies');
    await expect(cookies.locator('.environment-workspace-head')).toHaveCount(0);
    await expect(cookies.locator('.empty-state .kurlo-bird')).toBeVisible();
    expect(await titleStyle(cookies.locator('.empty-state-title'))).toEqual(TITLE);
    await reviewShot(page, { path: join(tmpdir(), 'kurlo-ui-cookies-empty.png'), animations: 'disabled' });
  });

  test('gives every message editor the same toolbar and an empty-editor hint', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 860 });
    await installKurloBridge(page);
    await page.goto('/');
    const tabs = async () => (await page.locator('.request-editor-tabs-shell [role="tab"]').allInnerTexts()).map(text => text.trim().split('\n')[0]);

    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'Kafka');
    expect(await tabs()).toEqual(['Docs', 'Message', 'Auth', 'Headers', 'Vars', 'Scripts', 'File', 'Settings']);
    const kafkaToolbar = page.locator('.kafka-producer .message-tools');
    await expect(kafkaToolbar.getByRole('button', { name: /Beautify/ })).toBeVisible();
    await expect(kafkaToolbar.getByRole('button', { name: /^Saved messages/ })).toBeVisible();
    await expect(page.locator('.kafka-producer .cm-placeholder')).toHaveText('{ "key": "value" }');
    await reviewShot(page.locator('.request-editor'), { path: join(tmpdir(), 'kurlo-ui-kafka-toolbar.png'), animations: 'disabled' });

    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'MQTT');
    expect(await tabs()).toEqual(['Docs', 'Message', 'Topics', 'Properties', 'Last Will', 'Auth', 'Vars', 'File', 'Settings']);
    await expect(page.locator('.message-value .cm-placeholder')).toHaveText('{ "key": "value" }');
    await reviewShot(page.locator('.request-editor'), { path: join(tmpdir(), 'kurlo-ui-mqtt-toolbar.png'), animations: 'disabled' });

    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'Socket.IO Request');
    await chooseRequestSection(page, 'Events');
    await expect(page.getByTestId('sio-event-row').first().getByPlaceholder('Event', { exact: true })).toBeVisible();
    await page.getByTestId('sio-event-row').first().getByPlaceholder('Event', { exact: true }).fill('order:created');
    const listen = page.getByRole('checkbox', { name: 'Listen to order:created' });
    await listen.check();
    await expect(listen).toBeChecked();
    await expect(page.locator('.request-editor-tabs-shell [role="tab"]', { hasText: 'Events' })).toContainText('1');
    await reviewShot(page.locator('.request-editor'), { path: join(tmpdir(), 'kurlo-ui-sio-events.png'), animations: 'disabled' });
  });

  test('opens the request settings of a GraphQL request', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 860 });
    await installKurloBridge(page);
    await page.goto('/');
    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'GraphQL Request');
    await chooseRequestSection(page, 'Settings');
    await expect(page.locator('.request-editor-tabs-shell [role="tab"][aria-selected="true"]')).toHaveText('Settings');
    await expect(page.locator('.request-editor .settings-row-split', { hasText: 'Automatically follow redirects' })).toBeVisible();
    await reviewShot(page.locator('.request-editor'), { path: join(tmpdir(), 'kurlo-ui-graphql-settings.png'), animations: 'disabled' });
  });

  test('draws one idle response with a bird and a shortcut for every protocol', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 860 });
    await installKurloBridge(page);
    await page.goto('/');
    const protocols = [
      ['HTTP Request', 'Send a request to see the response', 'to send'],
      ['WebSocket Request', 'Connect to see messages', 'to connect'],
      ['Socket.IO Request', 'Connect to see events', 'to connect'],
      ['SSE', 'Connect to see events', 'to connect'],
      ['MQTT', 'Connect to the broker to see messages', 'to connect'],
      ['gRPC Request', 'Invoke a method to see the response', 'to invoke'],
      ['Kafka', 'Produce a record to see what the broker stored', 'to produce'],
      ['MCP Request', 'Send a call to see what the server answers', 'to send'],
      ['AI Request', 'Send the prompt to see the reply', 'to send'],
    ] as const;
    for (const [label, title, hint] of protocols) {
      await page.getByLabel('New unsaved request').click();
      await chooseRequestType(page, label);
      const idle = page.getByTestId('response-idle');
      await expect(idle.locator('.kurlo-bird')).toBeVisible();
      await expect(idle.locator('.empty-state-title')).toHaveText(title);
      expect(await titleStyle(idle.locator('.empty-state-title'))).toEqual(TITLE);
      await expect(idle.locator('.empty-state-hint')).toContainText(hint);
      expect(await idle.evaluate(node => getComputedStyle(node).fontFamily)).not.toMatch(/mono/i);
      await expect(page.getByTestId('stream-header')).toHaveCount(0);
    }
  });

  test('lines up Kafka topic bounds and MQTT message properties with their tables', async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 800 });
    await installKurloBridge(page);
    await page.goto('/');
    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'Kafka');
    await page.getByLabel('Bootstrap brokers').fill('localhost:9092');
    await page.getByRole('button', { name: 'Kafka operation: Produce' }).click();
    await page.getByRole('option', { name: 'Consume', exact: true }).click();
    for (const topic of ['orders.stream.demo', 'orders.paid']) {
      await page.getByPlaceholder('Add topic name or ^pattern').fill(topic);
      await page.getByRole('button', { name: 'Add', exact: true }).click();
    }
    await page.getByRole('button', { name: 'Partitions and offsets for orders.paid' }).click();
    const bounds = page.locator('.bounds');
    await expect(bounds).toBeVisible();
    expect(await bounds.evaluate(element => getComputedStyle(element).borderBottomLeftRadius)).not.toBe('0px');
    await page.getByRole('button', { name: 'Partitions and offsets for orders.stream.demo' }).click();
    expect(await page.locator('.sub-row').last().evaluate(element => getComputedStyle(element).borderTopWidth)).toBe('1px');

    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'MQTT');
    await page.getByRole('button', { name: /^Properties/ }).click();
    const width = (label: string) => page.getByLabel(label, { exact: true }).evaluate(element => Math.round(element.getBoundingClientRect().width));
    const expiry = await width('Message message expiry interval');
    expect(await width('Message content type')).toBe(expiry);
    expect(await width('Message response topic')).toBe(expiry);
    const row = page.getByRole('group', { name: 'Message user properties' }).locator('.prop-row').nth(1);
    const cells = await row.evaluate(element => [...element.children].map(child => Math.round(child.getBoundingClientRect().width)));
    const inputs = await row.locator('input:not([type="checkbox"])').evaluateAll(elements => elements.map(element => Math.round(element.getBoundingClientRect().width)));
    expect(inputs).toEqual([cells[1], cells[2]]);
  });

  test('counts every event a long stream sent and says how many it keeps', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 860 });
    await installKurloBridge(page);
    await page.goto('/');
    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'SSE');
    await page.getByLabel('Request URL').fill('https://sse.kurlo.test/events');
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(page.locator('.sse-event-row').first()).toBeVisible();
    await page.evaluate(async () => {
      const e2e = (window as any).__kurloE2E;
      const sessionId = e2e.sseConnects.at(-1).sessionId;
      for (let start = 0; start < 4997; start += 1666) {
        const events = Array.from({ length: Math.min(1666, 4997 - start) }, (_, index) => ({ id: `n-${start + index}`, event: 'item', data: `{"seq":${start + index}}`, timestamp: Date.now() }));
        e2e.emit('sse:events', { sessionId, events });
      }
    });
    const header = page.getByTestId('stream-header');
    await expect(header.locator('.stream-count')).toHaveText('5,000 events');
    await expect(header.getByRole('tab', { name: /^Messages/ }).locator('.badge')).toHaveText('5,000');
    const summary = 'Showing the latest 3,000 of 5,000 events. Older ones are dropped to save memory.';
    await header.locator('.stream-count').hover();
    await expect(page.getByRole('tooltip')).toHaveText(summary);
    const note = page.locator('.stream-dropped-note');
    await note.scrollIntoViewIfNeeded();
    await expect(note).toHaveText(summary);
    await reviewShot(page.locator('.sse-panel'), { path: join(tmpdir(), 'kurlo-ui-stream-dropped.png'), animations: 'disabled' });

    await header.getByRole('button', { name: 'Clear events' }).click();
    await expect(header.locator('.stream-count')).toHaveText('0 events');
    await header.getByRole('button', { name: 'Restore' }).click();
    await expect(header.locator('.stream-count')).toHaveText('5,000 events');
  });

  test('wraps a long event body and hands the wheel to the event list at its end', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 860 });
    await installKurloBridge(page);
    await page.goto('/');
    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'SSE');
    await page.getByLabel('Request URL').fill('https://sse.kurlo.test/events');
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(page.locator('.sse-event-row').first()).toBeVisible();
    await page.evaluate(() => {
      const sessionId = (window as any).__kurloE2E.sseConnects.at(-1).sessionId;
      const events = Array.from({ length: 40 }, (_, index) => ({
        id: `long-${index}`,
        event: 'item',
        data: JSON.stringify({ item: { id: index, description: `payload-${index} `.repeat(60).trim(), tags: Array.from({ length: 30 }, (_, tag) => `tag-${tag}`) } }),
        timestamp: Date.now() + index,
      }));
      (window as any).__kurloE2E.emit('sse:events', { sessionId, events });
    });
    const row = page.locator('.sse-event-row', { hasText: 'payload-39' }).first();
    await row.locator('.sse-event-main').click();
    const body = row.locator('.sse-event-pre');
    await expect(body).toBeVisible();
    const sizes = await body.evaluate(element => ({ scrollWidth: element.scrollWidth, clientWidth: element.clientWidth, scrollHeight: element.scrollHeight, clientHeight: element.clientHeight }));
    expect(sizes.scrollWidth).toBeLessThanOrEqual(sizes.clientWidth);
    expect(sizes.scrollHeight).toBeGreaterThan(sizes.clientHeight);
    await reviewShot(page.locator('.sse-panel'), { path: join(tmpdir(), 'kurlo-ui-stream-wrapped-event.png'), animations: 'disabled' });

    const list = page.locator('.sse-event-list');
    const box = await body.boundingBox();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.wheel(0, 60);
    await expect.poll(() => body.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
    expect(await list.evaluate(element => element.scrollTop)).toBe(0);
    await body.evaluate(element => { element.scrollTop = element.scrollHeight; });
    const before = await list.evaluate(element => element.scrollTop);
    await page.mouse.wheel(0, 300);
    await expect.poll(() => list.evaluate(element => element.scrollTop)).toBeGreaterThan(before);
  });

  test('keeps the first SSE event below search at the smallest window and maximum zoom', async ({ page }) => {
    await page.setViewportSize({ width: 1120, height: 680 });
    await installKurloBridge(page);
    await page.goto('/');
    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'SSE');
    await page.getByLabel('Request URL').fill('https://sse.kurlo.test/events');
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    const header = page.getByTestId('stream-header');
    await header.getByRole('button', { name: 'Search response' }).click();
    await zoomToMaximum(page);
    await expectUnobstructed(header.getByLabel('Search events'));
    await expectUnobstructed(page.locator('.sse-event-main').first());
  });

  test('gives every realtime stream the same header with Messages and Headers', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 860 });
    await installKurloBridge(page);
    await page.goto('/');
    for (const [label, url] of [['WebSocket Request', 'wss://ws.kurlo.test/socket'], ['Socket.IO Request', 'http://sio.kurlo.test'], ['SSE', 'https://sse.kurlo.test/events']] as const) {
      await page.getByLabel('New unsaved request').click();
      await chooseRequestType(page, label);
      await page.getByLabel('Request URL').fill(url);
      await page.getByRole('button', { name: 'Connect', exact: true }).click();
      const header = page.getByTestId('stream-header');
      await expect(header.locator('.status-badge')).toBeVisible();
      await expect(header.locator('.stream-count')).toHaveText(/^\d[\d,]* (message|event)s?$/);
      await expect(header.locator('.stream-size')).toHaveText(/ B$|KB$/);
      expect(await header.getByRole('tab').evaluateAll(tabs => tabs.map(tab => tab.firstChild?.textContent?.trim()))).toEqual(['Messages', 'Headers']);
      await expect(header.getByRole('tab', { name: /^Messages/ }).locator('.badge')).toHaveText(/^\d+$/);
      await expect(header.getByRole('button', { name: /filter: All (messages|events)/ })).toBeVisible();
      await expect(header.getByRole('button', { name: 'Search response' })).toBeVisible();
      await expect(header.getByRole('button', { name: /^Clear (messages|events)$/ })).toBeEnabled();
      await header.getByRole('button', { name: 'Search response' }).click();
      await expectUnobstructed(page.locator('.sse-event-row').first());
      await header.getByLabel(/^Search (messages|events)$/).fill('nothing-like-this');
      await expect(page.locator('.sse-empty-state .empty-state-title')).toHaveText('No ' + (label === 'WebSocket Request' ? 'messages' : 'events') + ' match “nothing-like-this”');
      expect(await page.locator('.sse-empty-state').evaluate(node => getComputedStyle(node).fontFamily)).not.toMatch(/mono/i);
      await page.getByRole('button', { name: 'Clear filter' }).click();
      await expect(page.locator('.sse-event-row').first()).toBeVisible();
      await reviewShot(page.locator('.sse-panel'), { path: join(tmpdir(), `kurlo-ui-stream-${label.split(' ')[0].toLowerCase()}.png`), animations: 'disabled' });
      await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
    }
  });
});
