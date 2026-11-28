import { reviewShot } from './support/reviewShot';
import { chooseRequestSection, chooseRequestType } from './support/actions';
import { installKurloBridge } from './support/bridge';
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
    await expect(page.getByLabel('Resize name column').first()).toBeAttached();
    await reviewShot(page.locator('.request-editor'), { path: join(tmpdir(), 'kurlo-ui-kv-table.png'), animations: 'disabled' });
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
