import type { E2EWindow } from './support/bridge';
import { reviewShot } from './support/reviewShot';
import { chooseAppSelect, chooseRequestType, fillCodeEditor } from './support/actions';

import { installKurloBridge } from './support/bridge';

import { DOCS_VIEWPORT, docsScreenshotDir } from './support/config';

import { openRequestWithSavedMessages } from './support/protocols';

import { captureDocsScreenshot } from './support/screenshots';

import { expect, test, type Locator } from '@playwright/test';

import { tmpdir } from 'node:os';

import { join } from 'node:path';

test.describe("Kurlo desktop browser E2E", () => {
  test('creates requests of each protocol without a chooser dialog', async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');

    await page.getByLabel('New unsaved request').click();
    await expect(page.getByRole('dialog', { name: 'New request' })).toHaveCount(0);
    await expect(page.getByLabel('Method and protocol')).toHaveText('GET');

    const palette = page.getByRole('dialog', { name: 'Search requests, chats and commands' });
    const input = palette.getByRole('combobox', { name: 'Search requests, chats and commands' });
    await page.locator('.status-search-btn').click();
    await input.fill('> new websocket');
    await expect(palette.getByRole('option').first()).toHaveAttribute('data-command-id', 'create-request-ws');
    await input.press('Enter');
    await expect(page.getByRole('dialog', { name: 'New request' })).toHaveCount(0);
    await expect(page.getByLabel('Method and protocol')).toHaveText('WS');
  });

  test('sends a WebSocket message with the send shortcut and stays connected', async ({ page }) => {
    await installKurloBridge(page, '', 'windows/e2e');
    await page.goto('/');
    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'WebSocket Request');
    await page.getByLabel('Request URL').fill('wss://ws.kurlo.test/socket');
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(page.locator('.ws-panel')).toContainText('Connected');
    await fillCodeEditor(page, 'websocket-message-editor', JSON.stringify({ hello: 'shortcut' }));
    await page.keyboard.press('Control+Enter');
    await expect(page.locator('.ws-message-list')).toContainText('shortcut');
    await expect(page.getByRole('button', { name: 'Disconnect', exact: true })).toBeVisible();
  });

  test('saves WebSocket messages with the request and sends them again from the menu', async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');
    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'WebSocket Request');
    await page.getByLabel('Request URL').fill('wss://ws.kurlo.test/socket');

    const savedButton = page.getByRole('button', { name: /^Saved messages/ });
    await fillCodeEditor(page, 'websocket-message-editor', '{"op":"subscribe","channel":"orders"}');
    await savedButton.click();
    const menu = page.getByRole('dialog', { name: 'Saved messages' });
    await expect(menu).toContainText('Save the message in the editor');
    const nameField = menu.getByLabel('Saved message name');
    await expect(nameField).toBeFocused();
    await expect(nameField).toHaveValue('Message 1');
    await nameField.fill('Subscribe orders');
    await nameField.press('Enter');
    await expect(menu.getByRole('button', { name: 'Load Subscribe orders' })).toContainText('{"op":"subscribe","channel":"orders"}');
    await expect(nameField).toHaveValue('Message 2');
    await expect(menu.getByRole('button', { name: 'Send Subscribe orders' })).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(savedButton).toHaveAccessibleName('Saved messages, 1');

    await fillCodeEditor(page, 'websocket-message-editor', 'ping');
    await savedButton.click();
    await menu.getByLabel('Saved message name').fill('Plain ping');
    await menu.getByRole('button', { name: 'Save current' }).click();
    await menu.getByRole('button', { name: 'Load Subscribe orders' }).click();
    await expect(menu).toHaveCount(0);
    await expect(page.getByTestId('websocket-message-editor').locator('.cm-content')).toHaveText('{"op":"subscribe","channel":"orders"}');

    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(page.locator('.ws-panel')).toContainText('Connected');
    await savedButton.click();
    await captureDocsScreenshot(page, 'websocket-saved-messages');
    await menu.getByRole('button', { name: 'Send Plain ping' }).click();
    await expect(page.locator('.ws-message-list')).toContainText('echo:ping');
    await expect(page.getByTestId('websocket-message-editor').locator('.cm-content')).toHaveText('ping');
    await menu.getByRole('button', { name: 'Delete Plain ping' }).click();
    await expect(menu.getByRole('button', { name: 'Load Plain ping' })).toHaveCount(0);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click().catch(() => {});
    await expect.poll(async () => page.evaluate(() => {
      const store = window.__kurloE2E.store as { requests?: Array<{ url?: string; savedMessages?: unknown }> };
      return store.requests?.find(request => request.url === 'wss://ws.kurlo.test/socket')?.savedMessages ?? null;
    })).toEqual([{ id: expect.any(String), name: 'Subscribe orders', content: '{"op":"subscribe","channel":"orders"}', bodyType: 'json' }]);
  });

  test('saves a Socket.IO event with its arguments and ack and loads it back', async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');
    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'Socket.IO Request');
    await page.getByLabel('Request URL').fill('https://io.kurlo.test');
    await page.locator('.sio-event-name-input').fill('room:join');
    await page.getByRole('checkbox', { name: 'Ack' }).check();
    await fillCodeEditor(page, 'socketio-message-editor', '{"room":"orders"}');

    await page.getByRole('button', { name: /^Saved messages/ }).click();
    const menu = page.getByRole('dialog', { name: 'Saved messages' });
    await expect(menu.getByLabel('Saved message name')).toHaveValue('room:join');
    await menu.getByRole('button', { name: 'Save current' }).click();
    await expect(menu.getByRole('button', { name: 'Load room:join' })).toContainText('room:join · 1 arg · ack');
    await page.keyboard.press('Escape');

    await page.locator('.sio-event-name-input').fill('room:leave');
    await page.getByRole('checkbox', { name: 'Ack' }).uncheck();
    await fillCodeEditor(page, 'socketio-message-editor', 'bye');

    await page.getByRole('button', { name: /^Saved messages/ }).click();
    await menu.getByRole('button', { name: 'Load room:join' }).click();
    await expect(page.locator('.sio-event-name-input')).toHaveValue('room:join');
    await expect(page.getByRole('checkbox', { name: 'Ack' })).toBeChecked();
    await expect(page.getByTestId('socketio-message-editor').locator('.cm-content')).toHaveText('{"room":"orders"}');

    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(page.locator('.sio-panel')).toContainText('Connected');
    await page.getByRole('button', { name: /^Saved messages/ }).click();
    await menu.getByRole('button', { name: 'Send room:join' }).click();
    await expect(page.locator('.sio-panel .ws-message-list')).toContainText('ack for “room:join”');
  });

  for (const scale of [1, 1.5]) {
    test(`scrolls through 100 saved messages and stops saving at the limit at ${scale}`, async ({ page }, testInfo) => {
      await page.addInitScript(value => localStorage.setItem('kurlo.uiScale.v1', String(value)), scale);
      await page.setViewportSize({ width: 1100, height: 720 });
      const menu = await openRequestWithSavedMessages(page, 100);
      const list = menu.getByRole('list', { name: 'Saved messages list' });

      await expect(menu.getByRole('button', { name: 'Save current' })).toBeDisabled();
      await expect(menu.getByRole('status').filter({ hasText: 'up to 100 saved messages' })).toBeVisible();
      await expect(list.getByRole('listitem')).toHaveCount(100);
      const geometry = await list.evaluate(node => {
        const menuBox = node.closest('[role="dialog"]')!.getBoundingClientRect();
        return { scrolls: node.scrollHeight > node.clientHeight, sideways: node.scrollWidth > node.clientWidth, fits: menuBox.bottom <= window.innerHeight && menuBox.right <= window.innerWidth };
      });
      expect(geometry).toEqual({ scrolls: true, sideways: false, fits: true });

      const visibleAt = (locator: Locator) => locator.evaluate(node => {
        const box = node.getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return Boolean(hit && node.contains(hit));
      });
      const trigger = page.getByRole('button', { name: /^Saved messages/ });
      const triggerTop = await trigger.evaluate(node => node.getBoundingClientRect().top);
      expect(await visibleAt(menu.getByRole('button', { name: 'Save current' }))).toBe(true);

      const last = menu.getByRole('button', { name: 'Load Message 100', exact: true });
      await list.hover();
      for (let step = 0; step < 4; step += 1) await page.mouse.wheel(0, 30000);
      await expect.poll(() => list.evaluate(node => Math.ceil(node.scrollTop + node.clientHeight) >= node.scrollHeight)).toBe(true);
      await expect.poll(() => visibleAt(last)).toBe(true);
      expect(await trigger.evaluate(node => node.getBoundingClientRect().top)).toBe(triggerTop);
      expect(await visibleAt(menu.getByRole('searchbox', { name: 'Filter saved messages' }))).toBe(true);
      await reviewShot(page, { path: join(tmpdir(), `kurlo-saved-messages-100-${scale}-${testInfo.project.name}.png`), animations: 'disabled' });

      await menu.getByRole('searchbox', { name: 'Filter saved messages' }).fill('orders-42"');
      await expect(list.getByRole('listitem')).toHaveCount(1);
      await expect(menu.getByRole('button', { name: 'Load Message 42', exact: true })).toBeVisible();
      await menu.getByRole('searchbox', { name: 'Filter saved messages' }).fill('nothing-like-this');
      await expect(menu).toContainText('No saved message matches “nothing-like-this”');
      await menu.getByRole('searchbox', { name: 'Filter saved messages' }).fill('');

      await menu.getByRole('button', { name: 'Delete Message 7', exact: true }).click();
      await expect(menu.getByRole('button', { name: 'Save current' })).toBeEnabled();
      await expect(menu.getByRole('status').filter({ hasText: 'up to 100 saved messages' })).toHaveCount(0);

      await menu.getByRole('button', { name: 'Load Message 100', exact: true }).click();
      await expect(page.getByTestId('websocket-message-editor').locator('.cm-content')).toHaveText('{"op":"subscribe","channel":"orders-100"}');
    });
  }

  test('keeps long saved messages inside the menu without sideways scrolling', async ({ page }, testInfo) => {
    const savedMessages = Array.from({ length: 12 }, (_, index) => ({
      id: `long-${index}`,
      name: index % 2 ? `Echo order ${index} for the warehouse in the northern distribution region` : `Echo order ${index}`,
      content: JSON.stringify({ type: 'order', id: index, items: [{ sku: `SKU-${index}`, qty: 2 }], total: index * 3.75, note: 'x'.repeat(200) }),
      bodyType: 'json',
    }));
    await installKurloBridge(page, '', 'browser/e2e', false, {
      collections: [{ id: 'col-ws', workspaceId: 'workspace-e2e', name: 'Test' }],
      requests: [{ id: 'ws-echo', collectionId: 'col-ws', collection: 'Test', name: 'WS echo', requestType: 'ws', method: 'GET', url: 'ws://localhost:4567/ws', auth: { type: 'none' }, savedMessages }],
      activeId: 'ws-echo',
      openIds: ['ws-echo'],
    });
    await page.setViewportSize({ width: 1100, height: 900 });
    await page.goto('/');
    await page.getByRole('button', { name: /^Saved messages/ }).click();
    const menu = page.getByRole('dialog', { name: 'Saved messages' });
    const list = menu.getByRole('list', { name: 'Saved messages list' });
    await expect(list.getByRole('listitem')).toHaveCount(12);
    const layout = await list.evaluate(node => {
      const rows = [...node.querySelectorAll('li')].map(item => {
        const load = item.querySelector('.saved-messages-load')!.getBoundingClientRect();
        const actions = [...item.querySelectorAll('button:not(.saved-messages-load)')].map(button => button.getBoundingClientRect());
        const texts = [...item.querySelectorAll('.saved-messages-item-name, .saved-messages-item-hint')].map(span => span.getBoundingClientRect());
        return { textInside: texts.every(text => text.right <= load.right + 0.5), actionsAfter: actions.every(action => action.left >= load.right - 0.5) };
      });
      return { sideways: node.scrollWidth > node.clientWidth, rows: rows.every(row => row.textInside && row.actionsAfter) };
    });
    expect(layout).toEqual({ sideways: false, rows: true });
    await expect(menu.getByRole('button', { name: /^Load Echo order 1 for the warehouse/ })).toHaveAttribute('aria-label', /northern distribution region/);
    await reviewShot(page, { path: join(tmpdir(), `kurlo-saved-messages-long-${testInfo.project.name}.png`), animations: 'disabled' });
  });

  test('shows the first 100 of a longer saved message list and finds the rest by search', async ({ page }) => {
    const menu = await openRequestWithSavedMessages(page, 120);
    const list = menu.getByRole('list', { name: 'Saved messages list' });
    await expect(list.getByRole('listitem')).toHaveCount(100);
    await expect(menu).toContainText('20 more not shown. Search to find them.');
    await menu.getByRole('searchbox', { name: 'Filter saved messages' }).fill('orders-115"');
    await expect(menu.getByRole('button', { name: 'Load Message 115', exact: true })).toBeVisible();
  });

  test('emits a Socket.IO event without arguments when the message is empty', async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');
    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'Socket.IO Request');
    await page.getByLabel('Request URL').fill('https://io.kurlo.test');
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(page.locator('.sio-panel')).toContainText('Connected');

    await page.locator('.sio-event-name-input').fill('ping');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await fillCodeEditor(page, 'socketio-message-editor', '"fast"');
    await page.getByRole('button', { name: 'Send', exact: true }).click();

    await expect.poll(() => page.evaluate(() => window.__kurloE2E.socketIOEmits.map(entry => (entry.message as { args: string[] }).args))).toEqual([[], ['"fast"']]);
    await expect(page.locator('.sio-panel .ws-message-list')).toContainText('"fast"');
  });

  test('shows skipped gRPC requests without an unknown or sent status', async ({ page }) => {
    await installKurloBridge(page, '', 'browser/e2e', false, {
      activeId: 'grpc-skipped', openIds: ['grpc-skipped'],
      collections: [{ id: 'col-grpc-skip', workspaceId: 'workspace-e2e', name: 'gRPC API' }],
      requests: [{ id: 'grpc-skipped', collectionId: 'col-grpc-skip', name: 'Skipped call', requestType: 'grpc', method: 'POST', url: 'grpc.kurlo.test:443', grpcMethod: 'greeter.Greeter/Hello' }],
    });
    await page.goto('/');
    await page.evaluate(() => {
      (window as E2EWindow).go.api.App.SendGrpcRequest = async () => ({
        grpcCode: '', grpcMessage: '', status: '', headers: [], trailers: [], messages: [], body: '', duration: 0, size: 0,
        skipped: true, skipReason: 'Skipped by pre-request script', preRequestResult: { tests: [], logs: [] }, testResult: { tests: [], logs: [] },
      });
    });
    await page.getByRole('button', { name: 'Invoke', exact: true }).click();
    await expect(page.locator('.status-badge')).toHaveText('SKIPPED');
    await expect(page.getByTestId('stream-header')).toContainText('Skipped by pre-request script');
    await expect(page.getByText('Request skipped before sending', { exact: true })).toBeVisible();
    await reviewShot(page, { path: join(tmpdir(), 'kurlo-grpc-skipped.png'), animations: 'disabled' });
    await expect.poll(() => page.evaluate(() => (window.__kurloE2E.store.history as Array<{ status: string }>)[0]?.status)).toBe('SKIPPED');
  });

  test('pages a long gRPC stream and filters, clears and restores its messages', async ({ page }) => {
    await installKurloBridge(page, '', 'browser/e2e', false, {
      activeId: 'grpc-long', openIds: ['grpc-long'],
      requests: [{ id: 'grpc-long', collectionId: '', name: 'Long stream', folderPath: [], requestType: 'grpc', method: 'POST', url: 'grpc.kurlo.test:443', grpcMethod: 'greeter.Greeter/Hello' }],
    });
    await page.setViewportSize({ width: 1400, height: 860 });
    await page.goto('/');
    await page.evaluate(() => {
      const messages = Array.from({ length: 450 }, (_, index) => ({ index, direction: index % 3 === 0 ? 'outgoing' : 'incoming', body: JSON.stringify({ n: index }), size: 8, timestamp: 1_767_225_600_000 + index }));
      (window as E2EWindow).go.api.App.SendGrpcRequest = async () => ({
        grpcCode: 'OK', grpcMessage: '', status: 'OK', headers: [], trailers: [], messages, body: '', duration: 40, size: 3600, timestamp: 1_767_225_601_000,
      });
    });
    await page.getByRole('button', { name: 'Invoke', exact: true }).click();
    const header = page.getByTestId('stream-header');
    const rows = page.locator('.grpc-message-list .sse-event-row');
    await expect(header.locator('.stream-count')).toHaveText('450 messages');
    await expect(rows).toHaveCount(200);
    await expect(page.locator('.grpc-message-list .show-more')).toContainText('Showing 200 of 450');
    await expect(rows.first()).toContainText('{"n":449}');
    await page.getByRole('button', { name: 'Show 200 older' }).click();
    await expect(rows).toHaveCount(400);
    await page.getByRole('button', { name: 'Show 50 older' }).click();
    await expect(rows).toHaveCount(450);
    await expect(page.locator('.grpc-message-list .show-more')).toHaveCount(0);

    await header.getByRole('button', { name: 'Message filter: All messages' }).click();
    await page.getByRole('option', { name: 'Sent', exact: true }).click();
    await expect(rows).toHaveCount(150);
    await header.getByRole('button', { name: 'Message filter: Sent' }).click();
    await page.getByRole('option', { name: 'All messages', exact: true }).click();

    await header.getByRole('button', { name: 'Clear messages' }).click();
    await expect(header.locator('.stream-count')).toHaveText('0 messages');
    await expect(page.getByText('No response messages', { exact: true })).toBeVisible();
    await header.getByRole('button', { name: 'Restore' }).click();
    await expect(header.locator('.stream-count')).toHaveText('450 messages');
    await expect(rows).toHaveCount(200);
  });

  test('groups protocols by purpose under one row of HTTP methods', async ({ page }, testInfo) => {
    await installKurloBridge(page);
    await page.goto('/');
    await page.getByLabel('New unsaved request').click();
    await page.getByLabel('Method and protocol').click();
    const menu = page.getByRole('listbox', { name: 'Method and protocol' });
    for (const [group, options] of [
      ['HTTP', ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS', 'QUERY', 'SSE']],
      ['API', ['GraphQL', 'gRPC']],
      ['Realtime', ['WebSocket', 'Socket.IO']],
      ['Messaging', ['Kafka', 'MQTT', 'NATS', 'RabbitMQ']],
      ['AI & tools', ['MCP', 'AI']],
    ] as const) await expect(menu.getByRole('group', { name: group, exact: true }).getByRole('option')).toHaveText([...options]);
    const get = (await menu.getByRole('option', { name: 'GET', exact: true }).boundingBox())!;
    const sse = (await menu.getByRole('option', { name: 'SSE', exact: true }).boundingBox())!;
    expect(Math.abs(get.y - sse.y)).toBeLessThan(2);
    expect(await menu.locator('.menu-item').evaluateAll(items => items.filter(item => item.scrollWidth > item.clientWidth).map(item => item.textContent))).toEqual([]);
    await reviewShot(page, { path: join(tmpdir(), `kurlo-request-picker-${testInfo.project.name}.png`), animations: 'disabled' });
    await page.getByRole('option', { name: 'AI', exact: true }).click();
    await expect(page.getByLabel('Provider base URL')).toBeVisible();
  });

  test('moves through the request picker with the keyboard', async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');
    await page.getByLabel('New unsaved request').click();
    const trigger = page.getByRole('button', { name: 'Method and protocol' });
    const option = (name: string) => page.getByRole('option', { name, exact: true });
    await trigger.focus();
    await page.keyboard.press('ArrowDown');
    await expect(option('GET')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(option('POST')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(option('GraphQL')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(option('Kafka')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(option('Kafka')).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowLeft');
    await expect(option('MQTT')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(trigger).toContainText('MQTT');
    await expect(trigger).toBeFocused();
  });

  test('keeps the whole request picker reachable in a small window', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 640, height: 420 });
    await installKurloBridge(page);
    await page.goto('/');
    await page.getByLabel('New unsaved request').click();
    await page.getByLabel('Method and protocol').click();
    const menu = page.getByRole('listbox', { name: 'Method and protocol' });
    const box = (await menu.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(640);
    const last = page.getByRole('option', { name: 'AI', exact: true });
    await last.scrollIntoViewIfNeeded();
    const lastBox = (await last.boundingBox())!;
    expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[role="option"]')?.textContent, [lastBox.x + lastBox.width / 2, lastBox.y + lastBox.height - 2])).toBe('AI');
    expect(box.y + box.height).toBeLessThanOrEqual((await page.locator('.status-bar').boundingBox())!.y);
    expect(await menu.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
    await reviewShot(page, { path: join(tmpdir(), `kurlo-request-picker-small-${testInfo.project.name}.png`), animations: 'disabled' });
    await page.getByRole('option', { name: 'AI', exact: true }).click();
    await expect(page.getByLabel('Provider base URL')).toBeVisible();
  });

  test('discovers an MCP server, calls a tool, and keeps the raw exchange', async ({ page }) => {
    if (docsScreenshotDir) await page.setViewportSize(DOCS_VIEWPORT);
    await installKurloBridge(page);
    await page.goto('/');

    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'MCP Request');
    await page.getByLabel('Request URL').fill('https://mcp.kurlo.test/mcp');

    await page.getByLabel('Request URL').press('Tab');

    const discover = page.locator('.mcp-discover');
    await expect(discover).toBeEnabled();
    await discover.click();

    await expect(page.locator('.mcp-server')).toContainText('E2E Weather');
    await expect(page.locator('.mcp-server')).toContainText('1 tool');

    await chooseAppSelect(page, page.locator('.mcp-select').first(), 'tools/call');
    await chooseAppSelect(page, page.locator('.mcp-select').nth(1), 'Weather lookup');
    await expect(page.locator('.mcp-editor')).toContainText('location');

    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.locator('.mcp-result-panel')).toContainText('It is 21C and clear.');
    await captureDocsScreenshot(page, 'request-mcp');

    await page.getByRole('tab', { name: 'Raw exchange' }).click();
    await expect(page.locator('.mcp-code')).toContainText('jsonrpc');

    const sent = await page.evaluate(() => window.__kurloE2E.sentMcpRequests.map(r => r.mcpMethod));
    expect(sent).toEqual(['server/discover', 'tools/list', 'tools/call']);
  });

  test('starts a local MCP server with a command and shows what it wrote to stderr', async ({ page }) => {
    if (docsScreenshotDir) await page.setViewportSize(DOCS_VIEWPORT);
    await installKurloBridge(page);
    await page.goto('/');

    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'MCP Request');
    await chooseAppSelect(page, page.locator('.mcp-transport'), 'stdio');
    await expect(page.getByLabel('Request URL')).toHaveCount(0);
    const command = page.getByLabel('MCP server command');
    await command.fill('npx -y @kurlo/weather-mcp --units metric');

    await expect(page.getByRole('tab', { name: /^Environment/ })).toBeVisible();
    await expect(page.getByRole('tab', { name: /^Headers/ })).toHaveCount(0);
    await expect(page.getByRole('tab', { name: /^Authorization/ })).toHaveCount(0);

    await page.getByRole('tab', { name: /^Environment/ }).click();
    const envRow = page.locator('.tab-content .kv-row').first();
    await envRow.getByPlaceholder('Key').fill('WEATHER_TOKEN');
    await envRow.getByPlaceholder('Value').fill('local-token');
    await expect(page.getByRole('tab', { name: /^Environment/ })).toContainText('1');
    await reviewShot(page, { path: join(tmpdir(), 'kurlo-mcp-stdio-env.png') });

    await page.getByRole('tab', { name: /^Arguments/ }).click();
    await page.locator('.mcp-discover').click();
    await expect(page.locator('.mcp-server')).toContainText('E2E Local Weather');
    await expect(page.locator('.mcp-server')).toContainText('1 tool');

    await chooseAppSelect(page, page.locator('.mcp-select').first(), 'tools/call');
    await chooseAppSelect(page, page.locator('.mcp-select').nth(1), 'Weather lookup');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.locator('.mcp-result-panel')).toContainText('It is 18C and windy.');
    await expect(page.locator('.mcp-response-area .status-badge')).toHaveText('stdio');
    await captureDocsScreenshot(page, 'request-mcp-stdio');
    await reviewShot(page, { path: join(tmpdir(), 'kurlo-mcp-stdio-result.png') });

    await page.getByRole('tab', { name: 'Server log' }).click();
    await expect(page.locator('#mcp-response-stderr')).toContainText('[weather-mcp] handled tools/call');
    await expect(page.locator('#mcp-response-stderr')).toContainText('token set');
    await page.getByRole('tab', { name: /^Notifications/ }).click();
    await expect(page.locator('#mcp-response-notifications')).toContainText('fetching forecast');

    await page.getByRole('button', { name: 'Restart server' }).click();
    await expect(page.getByText('The MCP server starts again on the next call')).toBeVisible();

    const sent = await page.evaluate(() => window.__kurloE2E.sentMcpRequests.map(r => ({ method: r.mcpMethod, transport: r.mcpTransport, command: r.mcpCommand, url: r.url, env: r.mcpEnv })));
    expect(sent.map(r => r.method)).toEqual(['server/discover', 'tools/list', 'tools/call']);
    expect(sent.every(r => r.transport === 'stdio' && r.url === '' && r.command === 'npx -y @kurlo/weather-mcp --units metric')).toBe(true);
    expect(sent[2].env).toEqual([{ key: 'WEATHER_TOKEN', value: 'local-token', enabled: true, isFile: false, fileName: '', contentType: '' }]);
    const restarted = await page.evaluate(() => window.__kurloE2E.restartedMcpServers.map(r => r.mcpCommand));
    expect(restarted).toEqual(['npx -y @kurlo/weather-mcp --units metric']);

    await command.fill('missing-server --stdio');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.locator('.mcp-result-panel')).toContainText('missing-server was not found');
    await expect(page.locator('.mcp-response-area .status-badge')).toHaveText('Failed');
    await reviewShot(page, { path: join(tmpdir(), 'kurlo-mcp-stdio-error.png') });

    await chooseAppSelect(page, page.locator('.mcp-transport'), 'HTTP');
    await expect(page.getByLabel('Request URL')).toBeVisible();
    await expect(page.getByRole('tab', { name: /^Headers/ })).toBeVisible();
    await expect(page.getByRole('tab', { name: /^Environment/ })).toHaveCount(0);
  });

  test('keeps the MCP send button as compact as HTTP and drops the transport focus after a pointer choice', async ({ page, browserName }) => {
    await installKurloBridge(page);
    await page.goto('/');

    await page.getByLabel('New unsaved request').click();
    const httpSend = await page.locator('.request-bar .btn-send').boundingBox();
    await chooseRequestType(page, 'MCP Request');

    const send = page.locator('.request-bar .btn-send');
    await expect(send).toHaveText(/^Send/);
    await expect(page.locator('.request-bar .btn-send-caret')).toHaveCount(0);
    const mcpSend = await send.boundingBox();
    expect(Math.abs((mcpSend?.width ?? 0) - (httpSend?.width ?? 0))).toBeLessThanOrEqual(1);
    expect(Math.abs((mcpSend?.height ?? 0) - (httpSend?.height ?? 0))).toBeLessThanOrEqual(1);

    const trigger = page.locator('.mcp-transport .app-select-trigger');
    for (const choice of ['stdio', 'HTTP']) {
      await chooseAppSelect(page, page.locator('.mcp-transport'), choice);
      await expect(trigger).toContainText(choice);
      await expect(trigger).toHaveCSS('box-shadow', 'none');
      await expect(trigger).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
    }

    if (browserName !== 'chromium') return;
    await page.locator('.request-bar').getByLabel('Request URL').focus();
    await page.keyboard.press('Shift+Tab');
    await expect(trigger).toBeFocused();
    await expect(trigger).not.toHaveCSS('box-shadow', 'none');
  });

  test('names the MCP revision of a server that needs a session', async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');

    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'MCP Request');
    await page.getByLabel('Request URL').fill('https://legacy.kurlo.test/mcp');
    await page.getByLabel('Request URL').press('Tab');
    await page.locator('.mcp-discover').click();

    await expect(page.locator('.mcp-server')).toContainText('E2E Legacy');
    await expect(page.locator('.mcp-server')).toContainText('MCP 2025-06-18');
    if (process.env.KURLO_E2E_SHOT) await page.locator('.mcp-call').screenshot({ path: process.env.KURLO_E2E_SHOT });

    await page.getByLabel('Request URL').fill('https://mcp.kurlo.test/mcp');
    await page.getByLabel('Request URL').press('Tab');
    await page.locator('.mcp-discover').click();
    await expect(page.locator('.mcp-server')).toContainText('E2E Weather');
    await expect(page.locator('.mcp-server')).not.toContainText('MCP 2026');
  });
});

test.describe('Protocol badge', () => {
  test('stays as narrow as its label after the request is created', async ({ page }) => {
    await installKurloBridge(page);
    await page.addInitScript(() => {
      const request = (id: string, requestType: string, url: string, method = 'GET') => ({ id, name: id, collectionId: 'collection-ef', collection: 'EF', folderPath: [], requestType, method, url });
      const store = window.__kurloE2E.store as Record<string, unknown>;
      store.collections = [{ id: 'collection-ef', workspaceId: 'workspace-e2e', name: 'EF', filesystemName: 'EF' }];
      store.requests = [
        request('http', 'http', 'https://api.example.test/'),
        request('ws', 'ws', 'wss://echo.websocket.org'),
        request('gql', 'graphql', 'https://countries.trevorblades.com/', 'POST'),
        request('sio', 'socketio', 'https://api.example.test/'),
      ];
      store.activeId = 'http';
      store.openIds = ['http', 'ws', 'gql', 'sio'];
    });
    await page.goto('/');
    const widths: Record<string, number> = {};
    for (const id of ['http', 'ws', 'gql', 'sio']) {
      await page.getByRole('tab', { name: new RegExp(`\\b${id}$`) }).first().click();
      const trigger = page.getByRole('button', { name: 'Method and protocol' });
      await expect(trigger).toBeVisible();
      widths[id] = Math.round((await trigger.boundingBox())!.width);
    }
    await page.getByRole('tab', { name: /\bws$/ }).first().click();
    for (const type of ['WebSocket', 'Socket.IO', 'GraphQL']) {
      await page.getByLabel('New unsaved request').click();
      await chooseRequestType(page, type);
      const trigger = page.getByRole('button', { name: 'Method and protocol' });
      widths[`${type} draft`] = Math.round((await trigger.boundingBox())!.width);
      await page.getByLabel('Request URL').fill(type === 'WebSocket' ? 'wss://echo.websocket.org' : 'https://api.example.test/');
      widths[`${type} with url`] = Math.round((await trigger.boundingBox())!.width);
    }
    for (const [label, width] of Object.entries(widths)) expect(width, label).toBeLessThanOrEqual(widths.http + 32);
    expect(widths.ws, 'the WS picker leaves room for the URL').toBeLessThanOrEqual(78);
  });
});

test.describe('GraphQL explorer', () => {
  test('keeps every field row whole when the schema does not fit', async ({ page }) => {
    await installKurloBridge(page);
    await page.addInitScript(() => {
      const fields = [
        'continent(code: ID!): Continent',
        'continents(filter: ContinentFilterInput = {}): [Continent!]!',
        'countries(filter: CountryFilterInput = {}): [Country!]!',
        'country(code: ID!): Country',
        'language(code: ID!): Language',
        'languages(filter: LanguageFilterInput = {}): [Language!]!',
        ...Array.from({ length: 14 }, (_, index) => `extra${index}(id: ID!, first: Int = 10, after: String): [Country!]!`),
        'ordersByCustomerAndWarehouseAndRegionWithPaginationAndFilters(customerId: ID!, warehouseId: ID!, region: String, first: Int = 10, after: String, filter: String): [CountryConnectionPayloadWithPagination!]!',
      ];
      const schema = `type Query {\n  ${fields.join('\n  ')}\n}\ntype Continent { code: ID! }\ntype Country { code: ID! }\ntype Language { code: ID! }`;
      const store = window.__kurloE2E.store as Record<string, unknown>;
      store.collections = [{ id: 'collection-ef', workspaceId: 'workspace-e2e', name: 'EF', filesystemName: 'EF' }];
      store.requests = [{
        id: 'req-countries', name: 'New Request', collectionId: 'collection-ef', collection: 'EF', folderPath: [],
        requestType: 'graphql', method: 'POST', url: 'https://countries.trevorblades.com/', requestTab: 'query',
        bodyType: 'graphql', bodyContent: JSON.stringify({ query: 'query {\n  continents {\n    code\n  }\n}', variables: {} }),
        graphqlSchema: schema,
      }];
      store.activeId = 'req-countries';
      store.openIds = ['req-countries'];
    });
    await page.setViewportSize({ width: 1100, height: 640 });
    await page.goto('/');

    const rows = page.locator('.graphql-explorer-field');
    await expect.poll(() => rows.count()).toBeGreaterThan(0);
    expect(await rows.count()).toBe(21);
    const layout = await rows.evaluateAll(buttons => buttons.map(button => {
      const box = button.getBoundingClientRect();
      const args = button.querySelector('.graphql-field-args')?.getBoundingClientRect();
      const textRight = Math.max(...[...button.querySelectorAll('span')].map(span => span.getBoundingClientRect().right));
      return { top: box.top, bottom: box.bottom, argsBottom: args?.bottom ?? box.top, textInside: textRight <= box.right + 0.5 };
    }));
    expect(layout.filter(row => !row.textInside), 'field text stays inside its row').toEqual([]);
    for (let index = 0; index < layout.length; index += 1) {
      expect(layout[index].argsBottom, `arguments of row ${index} stay inside it`).toBeLessThanOrEqual(layout[index].bottom + 0.5);
      if (index) expect(layout[index].top, `row ${index} starts below row ${index - 1}`).toBeGreaterThanOrEqual(layout[index - 1].bottom - 0.5);
    }
    const clipped = await page.locator('.graphql-field-args, .graphql-field-name, .graphql-field-type').evaluateAll(elements => elements
      .filter(element => element.scrollHeight > element.clientHeight + 1)
      .map(element => `${element.className}: ${element.clientHeight}px of ${element.scrollHeight}px, line-height ${getComputedStyle(element).lineHeight}`));
    expect(clipped, 'text lines are not cut vertically').toEqual([]);
    const list = page.locator('.graphql-explorer-list');
    expect(await list.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true);
    expect(await list.evaluate(element => element.scrollWidth > element.clientWidth), 'the field list does not scroll sideways').toBe(false);
    await list.evaluate(element => { element.scrollTop = element.scrollHeight; });
    await reviewShot(page, { path: join(tmpdir(), `kurlo-graphql-explorer-long-${test.info().project.name}.png`), animations: 'disabled' });
  });
});

for (const protocol of [
  { requestType: 'http', method: 'GET' },
  { requestType: 'http', method: 'SSE' },
  { requestType: 'graphql', method: 'POST' },
  { requestType: 'ai', method: 'POST' },
  { requestType: 'mcp', method: 'POST' },
  { requestType: 'grpc', method: 'POST' },
  { requestType: 'ws', method: 'GET' },
  { requestType: 'socketio', method: 'GET' },
  { requestType: 'kafka', method: 'GET' },
  { requestType: 'mqtt', method: 'GET' },
]) {
  test(`shows each request section once for ${protocol.requestType} ${protocol.method}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 2800, height: 900 });
    await installKurloBridge(page, '', 'browser/e2e', false, {
      activeId: 'req-tabs',
      openIds: ['req-tabs'],
      requests: [{ id: 'req-tabs', collectionId: '', name: 'Sections test', ...protocol, url: '', requestTab: 'vars' }],
    });
    await page.goto('/');
    const shell = page.locator('.request-editor-tabs-shell');
    await expect(shell).toBeVisible();
    await expect(shell).not.toHaveClass(/compact/);
    const tabs = shell.getByRole('tab');
    const labels = await tabs.allTextContents();
    expect(labels.length).toBeGreaterThan(4);
    expect(new Set(labels).size).toBe(labels.length);
    await expect(shell.getByRole('tab', { name: 'Vars', exact: true })).toHaveCount(1);
    await expect(shell.getByRole('tab', { name: 'Vars', exact: true })).toHaveAttribute('aria-selected', 'true');
    await page.setViewportSize({ width: 600, height: 700 });
    await expect(shell).toHaveClass(/compact/);
    await page.getByRole('button', { name: 'Request section', exact: true }).click();
    const sections = page.getByRole('listbox', { name: 'Request sections' });
    await expect(sections.getByRole('option', { name: 'Vars', exact: true, selected: true })).toHaveCount(1);
    const compactLabels = await sections.getByRole('option').allTextContents();
    expect(compactLabels.length).toBe(labels.length);
    expect(new Set(compactLabels).size).toBe(compactLabels.length);
    await reviewShot(page, { path: join(tmpdir(), `kurlo-sections-${protocol.requestType}-${protocol.method}-${testInfo.project.name}.png`), animations: 'disabled' });
    await sections.getByRole('option', { name: 'Vars', exact: true, selected: true }).click();
    await expect(page.getByRole('button', { name: 'Request section', exact: true })).toContainText('Vars');
  });
}

test('inherits collection auth in a gRPC request', async ({ page }) => {
  await installKurloBridge(page, '', 'browser/e2e', false, {
    collections: [{
      id: 'col-grpc-auth', workspaceId: 'workspace-e2e', name: 'gRPC API',
      defaults: { headers: [], variables: [], auth: { type: 'bearer', bearerToken: 'collection-token' }, preRequestScriptJs: '', testScriptJs: '', settings: {} },
    }],
    requests: [{
      id: 'grpc-auth', collectionId: 'col-grpc-auth', collection: 'gRPC API', name: 'Inventory', folderPath: [],
      requestType: 'grpc', method: 'POST', url: 'grpc.kurlo.test:443', grpcMethod: 'shop.Inventory/GetItem', auth: { type: 'inherit' },
    }],
    activeId: 'grpc-auth', openIds: ['grpc-auth'],
  });
  await page.goto('/');
  await page.getByRole('tab', { name: /^Authorization/ }).click();
  await expect(page.getByRole('button', { name: 'Auth type' })).toHaveText('Inherit auth');
  await page.getByRole('button', { name: 'Invoke', exact: true }).click();
  await expect.poll(() => page.evaluate(() => {
    const sent = window.__kurloE2E.sentGrpcRequests.at(-1) as { auth?: { type?: string; token?: string } } | undefined;
    return sent && { type: sent.auth?.type, token: sent.auth?.token };
  })).toEqual({ type: 'bearer', token: 'collection-token' });
});

test('keeps Inherit auth when an HTTP request is switched to gRPC', async ({ page }) => {
  await installKurloBridge(page, '', 'browser/e2e', false, {
    collections: [{ id: 'col-switch', workspaceId: 'workspace-e2e', name: 'Switch API' }],
    requests: [{ id: 'req-switch', collectionId: 'col-switch', collection: 'Switch API', name: 'Switch', folderPath: [], requestType: 'http', method: 'GET', url: '', auth: { type: 'inherit' } }],
    activeId: 'req-switch', openIds: ['req-switch'],
  });
  await page.goto('/');
  await page.getByLabel('Method and protocol').click();
  await page.getByRole('option', { name: 'gRPC', exact: true }).click();
  await page.getByRole('tab', { name: /^Authorization/ }).click();
  await expect(page.getByRole('button', { name: 'Auth type' })).toHaveText('Inherit auth');
});

test('sends the client certificate with a gRPC call', async ({ page }) => {
  await installKurloBridge(page, '', 'browser/e2e', false, {
    collections: [{ id: 'col-grpc-mtls', workspaceId: 'workspace-e2e', name: 'gRPC API' }],
    requests: [{
      id: 'grpc-mtls', collectionId: 'col-grpc-mtls', collection: 'gRPC API', name: 'Secure call', folderPath: [],
      requestType: 'grpc', method: 'POST', url: 'grpcs://grpc.kurlo.test:443', grpcMethod: 'shop.Inventory/GetItem',
    }],
    activeId: 'grpc-mtls', openIds: ['grpc-mtls'],
  });
  await page.goto('/');
  await page.evaluate(() => {
    (window as E2EWindow).go.api.App.OpenFileDialog = async (title: string) => (title.includes('key') ? '/certs/client.key' : '/certs/client.crt');
  });
  await page.getByRole('tab', { name: /^Settings/ }).click();
  const certSetting = page.locator('.client-cert-setting');
  await expect(certSetting).toContainText('Client certificate (mTLS)');
  await expect(certSetting.getByRole('button', { name: 'Choose file…' }).nth(1)).toBeDisabled();
  await certSetting.getByRole('button', { name: 'Choose file…' }).first().click();
  await expect(certSetting.getByRole('textbox', { name: 'Client certificate path' })).toHaveValue('/certs/client.crt');
  await certSetting.getByRole('button', { name: 'Choose file…' }).nth(1).click();
  await expect(certSetting.getByRole('textbox', { name: 'Private key path' })).toHaveValue('/certs/client.key');
  await certSetting.getByPlaceholder('Leave blank if the key is unencrypted').fill('{{keyPassword}}');
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-grpc-client-cert.png'), animations: 'disabled' });

  await page.getByRole('button', { name: 'Invoke', exact: true }).click();
  await expect.poll(() => page.evaluate(() => {
    const sent = window.__kurloE2E.sentGrpcRequests.at(-1) as { clientCertPath?: string; clientKeyPath?: string; clientKeyPassword?: string } | undefined;
    return sent && { cert: sent.clientCertPath, key: sent.clientKeyPath, password: sent.clientKeyPassword };
  })).toEqual({ cert: '/certs/client.crt', key: '/certs/client.key', password: '{{keyPassword}}' });
});

test('persists a PFX container and passphrase for gRPC without a separate key', async ({ page }) => {
  if (docsScreenshotDir) await page.setViewportSize(DOCS_VIEWPORT);
  await installKurloBridge(page, '', 'browser/e2e', false, {
    collections: [{ id: 'pfx-api', workspaceId: 'workspace-e2e', name: 'PFX API' }],
    requests: [{ id: 'pfx-call', collectionId: 'pfx-api', name: 'PFX call', requestType: 'grpc', method: 'POST', url: 'grpcs://grpc.kurlo.test:443', grpcMethod: 'shop.Inventory/GetItem' }],
    activeId: 'pfx-call', openIds: ['pfx-call'],
  });
  await page.goto('/');
  await page.evaluate(() => { (window as E2EWindow).go.api.App.OpenFileDialog = async () => '/certs/client.pfx'; });
  await page.getByRole('tab', { name: /^Settings/ }).click();
  const certSetting = page.locator('.client-cert-setting');
  await certSetting.getByRole('button', { name: 'Choose file…' }).first().click();
  await certSetting.getByPlaceholder('Leave blank if the key is unencrypted').fill('{{pfxPassword}}');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window.__kurloE2E.store.requests as Array<{ settings?: { clientCertPath?: string; clientKeyPassword?: string } }>)[0]?.settings)).toMatchObject({ clientCertPath: '/certs/client.pfx', clientKeyPassword: '{{pfxPassword}}' });
  const saved = await page.evaluate(() => window.__kurloE2E.store);
  await page.addInitScript(store => { window.__kurloE2E.store = store; }, saved);
  await page.reload();
  await page.getByRole('tab', { name: /^Settings/ }).click();
  await expect(certSetting.getByRole('textbox', { name: 'Client certificate path' })).toHaveValue('/certs/client.pfx');
  await expect(certSetting.getByPlaceholder('Leave blank if the key is unencrypted')).toHaveValue('{{pfxPassword}}');
  await certSetting.scrollIntoViewIfNeeded();
  if (docsScreenshotDir) await certSetting.screenshot({ path: join(docsScreenshotDir, 'client-certificate-pfx.png'), animations: 'disabled' });
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-pfx-client-cert.png'), animations: 'disabled' });
  await page.getByRole('button', { name: 'Invoke', exact: true }).click();
  await expect.poll(() => page.evaluate(() => {
    const sent = window.__kurloE2E.sentGrpcRequests.at(-1) as { clientCertPath?: string; clientKeyPath?: string; clientKeyPassword?: string } | undefined;
    return sent && { cert: sent.clientCertPath, key: sent.clientKeyPath || '', password: sent.clientKeyPassword };
  })).toEqual({ cert: '/certs/client.pfx', key: '', password: '{{pfxPassword}}' });
});

test('streams gRPC messages one at a time on a bidirectional call', async ({ page }) => {
  await installKurloBridge(page, '', undefined, false, {
    requests: [{
      id: 'grpc-bidi', collectionId: '', name: 'Watch stock', folderPath: [],
      requestType: 'grpc', method: 'POST', url: 'grpc.kurlo.test:443', grpcMethod: 'shop.Inventory/WatchStock',
      bodyContent: JSON.stringify({ sku: 'sku-1' }, null, 2),
    }],
    activeId: 'grpc-bidi', openIds: ['grpc-bidi'],
  });
  await page.setViewportSize({ width: 1400, height: 860 });
  await page.goto('/');
  await page.getByLabel('gRPC method').click();
  await page.getByRole('option', { name: /Inventory \/ WatchStock/ }).click();
  const send = page.getByTestId('grpc-stream-send');
  const end = page.getByTestId('grpc-stream-end');
  await expect(send).toBeDisabled();
  await expect(page.getByRole('note', { name: 'Message format' })).toHaveText('JSON');
  await expect(page.getByRole('button', { name: 'Message format' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Invoke', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window.__kurloE2E.sentGrpcRequests.at(-1) as { interactive?: boolean } | undefined)?.interactive)).toBe(true);
  await expect(send).toBeEnabled();
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.grpcStreamMessages.length)).toBe(0);

  await send.click();
  await expect(page.locator('.grpc-message-list')).toContainText('"stock":6');
  await fillCodeEditor(page, 'grpc-message-editor', JSON.stringify({ sku: 'sku-2' }, null, 2));
  await page.keyboard.press(`${docsScreenshotDir ? 'Meta' : 'Control'}+Enter`);
  await expect(page.locator('.grpc-message-list')).toContainText('sku-2');
  await fillCodeEditor(page, 'grpc-message-editor', '{"sku":');
  await send.click();
  await expect(page.getByTestId('grpc-message-editor').locator('.cm-lintRange')).toHaveCount(1);
  await fillCodeEditor(page, 'grpc-message-editor', '{"warehouse":"north"}');
  await expect(page.getByTestId('grpc-message-editor').locator('.cm-lintRange')).toHaveCount(0);
  await send.click();
  const rejected = page.locator('.grpc-message-list .sse-event-error');
  await expect(rejected).toContainText('message has no field "warehouse"');
  await expect(rejected.locator('.sse-badge')).toHaveText('error');
  expect(await page.evaluate(() => window.__kurloE2E.grpcStreamMessages.map(item => JSON.parse(item.message).sku))).toEqual(['sku-1', 'sku-2']);
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-grpc-bidi-stream.png'), animations: 'disabled' });
  await captureDocsScreenshot(page, 'request-grpc-stream');

  await end.click();
  await expect(page.getByTestId('stream-header')).toContainText('OK');
  await expect(send).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Invoke', exact: true })).toBeVisible();
  await expect(page.locator('.grpc-message-list')).toContainText('sku-2');
});

test('keeps a cleared live gRPC log clear when the stream goes on', async ({ page }) => {
  await installKurloBridge(page, '', 'browser/e2e', false, {
    requests: [{ id: 'grpc-bidi', collectionId: '', name: 'Watch stock', folderPath: [], requestType: 'grpc', method: 'POST', url: 'grpc.kurlo.test:443', grpcMethod: 'shop.Inventory/WatchStock', bodyContent: '{"sku":"first-item"}' }],
    activeId: 'grpc-bidi', openIds: ['grpc-bidi'],
  });
  await page.goto('/');
  await page.getByLabel('gRPC method').click();
  await page.getByRole('option', { name: /Inventory \/ WatchStock/ }).click();
  await page.getByRole('button', { name: 'Invoke', exact: true }).click();
  await page.getByTestId('grpc-stream-send').click();
  const header = page.getByTestId('stream-header');
  await expect(header.locator('.stream-count')).toHaveText('2 messages');
  await header.getByRole('button', { name: 'Clear messages' }).click();
  await expect(header.locator('.stream-count')).toHaveText('0 messages');
  await fillCodeEditor(page, 'grpc-message-editor', '{"sku":"second-item"}');
  await page.getByTestId('grpc-stream-send').click();
  const list = page.locator('.grpc-message-list');
  await expect(list).toContainText('second-item');
  await expect(header.locator('.stream-count')).toHaveText('2 messages');
  await expect(list).not.toContainText('first-item');
});

test('keeps older live gRPC messages open when a new one arrives', async ({ page }) => {
  await installKurloBridge(page, '', 'browser/e2e', false, {
    requests: [{ id: 'grpc-live', collectionId: '', name: 'Live', folderPath: [], requestType: 'grpc', method: 'POST', url: 'grpc.kurlo.test:443', grpcMethod: 'shop.Inventory/WatchStock' }],
    activeId: 'grpc-live', openIds: ['grpc-live'],
  });
  await page.goto('/');
  await page.getByLabel('gRPC method').click();
  await page.getByRole('option', { name: /Inventory \/ WatchStock/ }).click();
  await page.getByRole('button', { name: 'Invoke', exact: true }).click();
  await expect(page.getByTestId('grpc-stream-send')).toBeEnabled();
  const emit = (start: number, end: number) => page.evaluate(([from, to]) => {
    for (let index = from; index <= to; index++) {
      window.__kurloE2E.emit('grpc:message', { requestId: 'grpc-live', message: { index, direction: 'incoming', body: JSON.stringify({ n: index }), size: 9, timestamp: 1767225600000 + index }, size: index * 9 });
    }
  }, [start, end]);
  await emit(1, 250);
  const rows = page.locator('.grpc-message-list .sse-event-row');
  await expect(rows).toHaveCount(200);
  await page.locator('.grpc-message-list .show-more').getByRole('button').click();
  await expect(rows).toHaveCount(250);
  await emit(251, 251);
  await expect(page.getByTestId('stream-header').locator('.stream-count')).toHaveText('251 messages');
  await expect(rows).toHaveCount(251);
});

test('shows a batch of live gRPC messages in order', async ({ page }) => {
  await installKurloBridge(page, '', 'browser/e2e', false, {
    requests: [{ id: 'grpc-batch', collectionId: '', name: 'Batch', folderPath: [], requestType: 'grpc', method: 'POST', url: 'grpc.kurlo.test:443', grpcMethod: 'shop.Inventory/WatchStock' }],
    activeId: 'grpc-batch', openIds: ['grpc-batch'],
  });
  await page.goto('/');
  await page.getByLabel('gRPC method').click();
  await page.getByRole('option', { name: /Inventory \/ WatchStock/ }).click();
  await page.getByRole('button', { name: 'Invoke', exact: true }).click();
  await expect(page.getByTestId('grpc-stream-send')).toBeEnabled();
  const emit = (from: number, to: number) => page.evaluate(([start, end]) => {
    const messages = Array.from({ length: end - start + 1 }, (_, offset) => ({ index: start + offset, direction: 'incoming', body: JSON.stringify({ n: start + offset }), size: 9, timestamp: 1767225600000 + start + offset }));
    window.__kurloE2E.emit('grpc:messages', { requestId: 'grpc-batch', messages, size: end * 9, duration: 40, timestamp: 1767225600000 + end });
  }, [from, to]);
  await emit(1, 100);
  await emit(95, 150);
  const header = page.getByTestId('stream-header');
  await expect(header.locator('.stream-count')).toHaveText('150 messages');
  const rows = page.locator('.grpc-message-list .sse-event-row');
  await expect(rows.first()).toContainText('{"n":150}');
  await expect(rows.nth(1)).toContainText('{"n":149}');
  await expect(rows).toHaveCount(150);
});

test('counts every message of a long gRPC stream and says how many it keeps', async ({ page }) => {
  await installKurloBridge(page, '', 'browser/e2e', false, {
    requests: [{ id: 'grpc-long-count', collectionId: '', name: 'Long count', folderPath: [], requestType: 'grpc', method: 'POST', url: 'grpc.kurlo.test:443', grpcMethod: 'shop.Inventory/WatchStock' }],
    activeId: 'grpc-long-count', openIds: ['grpc-long-count'],
  });
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  await page.getByLabel('gRPC method').click();
  await page.getByRole('option', { name: /Inventory \/ WatchStock/ }).click();
  await page.getByRole('button', { name: 'Invoke', exact: true }).click();
  await expect(page.getByTestId('grpc-stream-send')).toBeEnabled();
  const emit = (from: number, to: number) => page.evaluate(([start, end]) => {
    for (let first = start; first <= end; first += 100) {
      const last = Math.min(end, first + 99);
      const messages = Array.from({ length: last - first + 1 }, (_, offset) => ({ index: first + offset, direction: 'incoming', body: JSON.stringify({ n: first + offset }), size: 9, timestamp: 1767225600000 + first + offset }));
      window.__kurloE2E.emit('grpc:messages', { requestId: 'grpc-long-count', messages, size: last * 9, duration: 40, timestamp: 1767225600000 + last });
    }
  }, [from, to]);
  await emit(1, 5000);
  const header = page.getByTestId('stream-header');
  const summary = 'Showing the latest 500 of 5,000 messages. Older ones are dropped to save memory.';
  await expect(header.locator('.stream-count')).toHaveText('5,000 messages');
  await expect(header.getByRole('tab', { name: /^Messages/ }).locator('.badge')).toHaveText('5,000');
  await header.locator('.stream-count').hover();
  await expect(page.getByRole('tooltip')).toHaveText(summary);
  await expect(page.locator('.grpc-message-list .stream-dropped-note')).toHaveText(summary);
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-grpc-dropped-count.png'), animations: 'disabled' });

  await header.getByRole('button', { name: 'Clear messages' }).click();
  await expect(header.locator('.stream-count')).toHaveText('0 messages');
  await emit(5001, 5010);
  await expect(header.locator('.stream-count')).toHaveText('10 messages');
  await expect(page.locator('.grpc-message-list .stream-dropped-note')).toHaveCount(0);
  await header.getByRole('button', { name: 'Restore' }).click();
  await expect(header.locator('.stream-count')).toHaveText('5,010 messages');
});

test('builds and sends a nested GraphQL operation from live introspection', async ({ page }) => {
  const { startCatalogServer } = await import('./support/graphqlCatalog');
  const { server, url } = await startCatalogServer();
  try {
    await installKurloBridge(page, '', 'windows/e2e', false, {
      collections: [{ id: 'books', name: 'Library', workspaceId: 'workspace-e2e' }],
      requests: [{ id: 'catalog', name: 'Book catalog', collectionId: 'books', collection: 'Library',
        requestType: 'graphql', method: 'POST', url, requestTab: 'query', bodyType: 'graphql',
        bodyContent: JSON.stringify({ query: 'query BookDetails {\n  __typename\n}', variables: {} }) }],
      activeId: 'catalog', openIds: ['catalog'],
    });
    await page.setViewportSize({ width: 1440, height: 1020 });
    await page.goto('/');
    await page.exposeFunction('executeCatalogPayload', async (body: string) => {
      const result = await fetch(url, { method: 'POST', body, headers: { 'Content-Type': 'application/json' } });
      return result.text();
    });
    await page.evaluate(() => {
      const app = (window as unknown as E2EWindow).go.api.App;
      const send = app.SendRequest;
      const transport = window as unknown as { executeCatalogPayload: (body: string) => Promise<string> };
      app.SendRequest = async request => {
        const result = await send(request);
        const body = await transport.executeCatalogPayload(window.__kurloE2E.sentRequests.at(-1)!.body);
        return { ...result, body, size: body.length, preRequestResult: { logs: [], tests: [] }, testResult: { logs: [], tests: [] } };
      };
    });
    await page.getByRole('button', { name: 'Show the response below the request' }).click();
    await page.getByRole('button', { name: 'Use GraphQL introspection' }).click();
    const check = (name: string) => page.getByRole('checkbox', { name, exact: true });
    await check('book').check();
    await expect(page.getByLabel('Argument id')).toHaveValue('$id');
    await check('title').check();
    await check('year').check();
    await check('author').check();
    await check('name').check();
    await page.getByLabel('Edit variable $id').click();
    await fillCodeEditor(page, 'graphql-variables-editor', '{\n  "id": "1"\n}');
    await page.getByRole('button', { name: 'Query', exact: true }).click();
    await expect(page.locator('.response-body-viewer')).toContainText('A Wizard of Earthsea');
    await expect(page.locator('.response-body-viewer')).toContainText('Ursula K. Le Guin');
    const divider = await page.getByRole('button', { name: 'Resize panels' }).boundingBox();
    if (!divider) throw Error('Missing response divider');
    await page.mouse.move(divider.x + divider.width / 2, divider.y + divider.height / 2);
    await page.mouse.down();
    await page.mouse.move(divider.x + divider.width / 2, 686, { steps: 8 });
    await page.mouse.up();
    await captureDocsScreenshot(page, 'graphql-builder-variables');
    await page.getByRole('button', { name: 'Query editor', exact: true }).click();
    await expect(page.getByTestId('graphql-query-editor')).toContainText('book(id: $id)');
    if (docsScreenshotDir) {
      await page.locator('.graphql-query-grid').screenshot({ path: join(docsScreenshotDir, 'graphql-query-builder.png'), animations: 'disabled' });
    }

    const input = page.getByLabel('Argument id', { exact: true });
    await input.fill('"3"');
    await input.press('Enter');
    await expect(page.getByTestId('graphql-query-editor')).toContainText('book(id: "3")');
    await page.getByRole('button', { name: 'Query', exact: true }).click();
    await expect(page.locator('.response-body-viewer')).toContainText('Kindred');
    await input.press('Control+s');
    await expect.poll(() => page.evaluate(() => JSON.parse(window.__kurloE2E.store.requests[0].bodyContent))).toMatchObject({ variables: {}, query: expect.stringContaining('book(id: "3")') });
    await fillCodeEditor(page, 'graphql-query-editor', 'query Catalog { books { title } }');
    await expect(check('book')).not.toBeChecked();
    await page.getByRole('button', { name: 'Collapse book', exact: true }).click();
    await expect(check('books')).toBeChecked();
    await page.getByRole('button', { name: 'Expand books', exact: true }).click();
    await page.getByLabel('Use variable for limit').click();
    await expect(page.getByLabel('Argument limit')).toHaveValue('$limit');
    await expect(page.getByTestId('graphql-query-editor')).toContainText('$limit: Int');
    await page.getByLabel('Edit variable $limit').click();
    await fillCodeEditor(page, 'graphql-variables-editor', '{"limit": 2}');
    await page.getByRole('button', { name: 'Query', exact: true }).click();
    await expect(page.locator('.response-body-viewer')).toContainText('The Tombs of Atuan');
    await expect(page.locator('.response-body-viewer')).not.toContainText('Kindred');
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

test('subscribes to a GraphQL subscription over graphql-ws and unsubscribes', async ({ page }) => {
  await installKurloBridge(page, '', 'windows/e2e', false, {
    collections: [{ id: 'live', name: 'Live', workspaceId: 'workspace-e2e' }],
    requests: [{ id: 'ticks', name: 'Ticks', collectionId: 'live', collection: 'Live',
      requestType: 'graphql', method: 'POST', url: 'https://api.kurlo.test/graphql', requestTab: 'query', bodyType: 'graphql',
      bodyContent: JSON.stringify({ query: 'query Me {\n  me { id }\n}', variables: { n: 2 } }) }],
    activeId: 'ticks', openIds: ['ticks'],
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Query', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Connection payload', exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Show the response below the request' }).click();
  await fillCodeEditor(page, 'graphql-query-editor', 'subscription OnTick($n: Int) {\n  tick(n: $n)\n}');
  const subscribe = page.getByRole('button', { name: 'Subscribe', exact: true });
  await expect(subscribe).toBeVisible();
  await page.getByRole('button', { name: 'Connection payload', exact: true }).click();
  await fillCodeEditor(page, 'graphql-connection-payload-editor', '{\n  "authorization": "Bearer live-token"\n}');
  await subscribe.click();

  await expect(page.getByRole('button', { name: 'Unsubscribe', exact: true })).toBeVisible();
  const connect = await page.evaluate(() => window.__kurloE2E.webSocketConnects.at(-1)!);
  expect(connect.sessionId).toBe('ticks');
  expect(connect.request.graphqlSubscription).toBe(true);
  expect(connect.request.url).toBe('https://api.kurlo.test/graphql');
  expect(JSON.parse(connect.request.graphqlConnectionPayload ?? '')).toEqual({ authorization: 'Bearer live-token' });
  expect(JSON.parse(connect.request.body)).toEqual({ query: 'subscription OnTick($n: Int) {\n  tick(n: $n)\n}', variables: { n: 2 } });

  await page.evaluate(() => {
    const frame = (direction: string, data: string, isSystem = false) => ({
      id: `gql-${Math.random()}`, direction, type: 'text', data, encoding: 'plain', size: data.length,
      timestamp: Date.now(), isSystem, isError: false, message: '',
    });
    window.__kurloE2E.emit('ws:events', {
      sessionId: 'ticks',
      events: [
        frame('outgoing', '{"type":"connection_init","payload":{"authorization":"Bearer live-token"}}'),
        frame('incoming', '{"type":"connection_ack"}'),
        frame('outgoing', '{"id":"1","type":"subscribe","payload":{"query":"subscription OnTick { tick }"}}'),
        frame('incoming', '{"id":"1","type":"next","payload":{"data":{"tick":1}}}'),
        frame('incoming', '{"id":"1","type":"next","payload":{"data":{"tick":2}}}'),
      ],
    });
  });
  await expect(page.locator('.ws-message-list')).toContainText('"tick":2');
  await reviewShot(page, { path: join(tmpdir(), `kurlo-graphql-subscription-${test.info().project.name}.png`), animations: 'disabled' });

  await page.getByRole('button', { name: 'Unsubscribe', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Subscribe', exact: true })).toBeVisible();
  await expect(page.locator('.ws-panel')).toContainText('Disconnected by E2E');

  await page.keyboard.press('Control+s');
  await expect.poll(async () => page.evaluate(() => {
    const saved = window.__kurloE2E.store.requests.find(request => request.id === 'ticks');
    return saved ? JSON.parse(saved.bodyContent).connectionPayload : null;
  })).toEqual({ authorization: 'Bearer live-token' });
});

test('orders MCP request tabs like HTTP with Examples before Settings', async ({ page }) => {
  await page.setViewportSize({ width: 1900, height: 900 });
  await installKurloBridge(page);
  await page.goto('/');
  await page.getByLabel('New unsaved request').click();
  await chooseRequestType(page, 'MCP Request');
  const tabs = page.locator('.request-editor-tabs-shell').getByRole('tab');
  await expect(tabs).toHaveText([/^Docs/, /^Arguments/, /^Auth/, /^Headers/, /^Vars/, /^Scripts/, /^Examples/, /^File/, /^Settings/]);
});
