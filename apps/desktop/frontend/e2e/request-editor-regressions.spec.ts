import { expectResizeHandle, expectUnobstructed, zoomToMaximum } from './support/layout';
import { expect, test, type Page } from '@playwright/test';
import { reviewShot } from './support/reviewShot';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { SavedRequest } from '../src/lib/types/models';
import { installKurloBridge, type E2EWindow } from './support/bridge';

const query = 'query Read { book { title } book { author } }';
const graphql: Partial<SavedRequest> = {
  requestType: 'graphql', requestTab: 'query', bodyType: 'graphql',
  graphqlSchema: 'type Query { book: Book } type Book { title: String author: String }',
  bodyContent: JSON.stringify({ query, variables: {} }),
};

async function openRequest(page: Page, fields: Partial<SavedRequest> = {}) {
  await installKurloBridge(page, '', 'darwin/e2e', false, {
    activeId: 'editor', openIds: ['editor'],
    requests: [{ id: 'editor', name: 'Editor test', collectionId: '', requestType: 'http',
      method: 'POST', url: 'https://editor.kurlo.test/request', ...fields }],
  });
  await page.goto('/');
  await expect(page.locator('.request-composer')).toBeVisible();
}

test('blocks the send shortcut while Settings is open and restores it on close', async ({ page }) => {
  await openRequest(page);
  await page.getByRole('button', { name: /^Settings/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.getByRole('tab', { name: 'General', exact: true }).press('Meta+Enter');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByLabel('Request URL').press('Meta+Enter');
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.sentRequests.length)).toBe(1);
  await expect(page.locator('.response-area')).toContainText('200');
  expect(await page.evaluate(() => window.__kurloE2E.sentRequests.length)).toBe(1);
});

for (const protocol of ['HTTP', 'GraphQL']) {
  test(`sends twice from the ${protocol} editor without modifying the document`, async ({ page }) => {
    const isGraphQL = protocol === 'GraphQL';
    const text = isGraphQL ? query : 'first\nsecond';
    await openRequest(page, isGraphQL ? graphql : { requestTab: 'body', bodyType: 'text', bodyContent: text });
    const lines = page.getByTestId(isGraphQL ? 'graphql-query-editor' : 'request-body-editor').locator('.cm-line');
    await lines.first().click();
    for (const count of [1, 2]) {
      await page.keyboard.press('Meta+Enter');
      await expect.poll(() => page.evaluate(() => window.__kurloE2E.sentRequests.length)).toBe(count);
      await expect(page.locator('.request-composer .btn-send')).toHaveAccessibleName(isGraphQL ? 'Query' : 'Send');
    }
    expect(await lines.allTextContents()).toEqual(text.split('\n'));
    const sent = await page.evaluate(() => window.__kurloE2E.sentRequests.map(call => call.body));
    expect(sent.map(body => isGraphQL ? JSON.parse(body).query : body)).toEqual([text, text]);
  });
}

for (const scale of [1.25, 1.5]) {
  test(`keeps the Socket.IO Send button clickable at ${scale * 100}%`, async ({ page }) => {
    await page.setViewportSize({ width: 1120, height: 680 });
    await openRequest(page, { requestType: 'socketio', requestTab: 'body', sioEventName: 'greet' });
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    for (let step = 0; step < (scale === 1.25 ? 2 : 3); step++) await page.keyboard.press('Meta+=');
    await expect(page.locator('html')).toHaveCSS('font-size', 16 * scale + 'px');
    await reviewShot(page, { path: join(tmpdir(), `kurlo-socketio-send-${scale}.png`), animations: 'disabled' });
    const send = page.locator('.ws-message-send');
    await expect.poll(() => send.evaluate(button => {
      const rect = button.getBoundingClientRect();
      const y = rect.top + rect.height / 2;
      return [rect.left + 2, rect.right - 2].every(x => button.contains(document.elementFromPoint(x, y)));
    })).toBe(true);
    await send.click();
    await expect.poll(() => page.evaluate(() => window.__kurloE2E.socketIOEmits.map(call => call.message.eventName))).toEqual(['greet']);
  });
}

test('removes all occurrences of an unchecked GraphQL field from the outgoing query', async ({ page }) => {
  await openRequest(page, graphql);
  const book = page.getByRole('checkbox', { name: 'book', exact: true });
  await page.getByLabel('Expand book', { exact: true }).click();
  await expect(page.getByRole('checkbox', { name: 'author', exact: true })).toBeChecked();
  await book.uncheck();
  await page.getByRole('button', { name: 'Query', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.sentRequests.length)).toBe(1);
  const sent = await page.evaluate(() => JSON.parse(window.__kurloE2E.sentRequests[0].body).query);
  expect(sent).toMatch(/query Read\s*\{\s*__typename\s*\}/);
  await expect(book).not.toBeChecked();
});

test('ignores a pending introspection response after Clear', async ({ page }) => {
  await openRequest(page, { ...graphql, requestTab: 'schema' });
  await page.evaluate(() => {
    const app = (window as unknown as E2EWindow).go.api.App;
    const send = app.SendRequest;
    app.SendRequest = async request => {
      const response = await send(request);
      await new Promise<void>(release => { window.__kurloE2E.responseGate = { ready: true, release }; });
      return { ...response, body: 'type Query { restored: String }' };
    };
  });
  await page.getByRole('button', { name: 'Refresh introspection' }).click();
  await page.waitForFunction(() => window.__kurloE2E.responseGate?.ready);
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  const importSchema = page.getByRole('button', { name: 'Import a GraphQL schema', exact: true });
  await expect(importSchema).toBeEnabled();
  await page.evaluate(() => window.__kurloE2E.responseGate!.release());
  await importSchema.click();
  await expect(page.getByRole('button', { name: 'Choose a file' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Clear', exact: true })).toBeHidden();
});

test('explains a refused introspection and loads the schema on the next try', async ({ page }) => {
  await openRequest(page, { ...graphql, requestTab: 'schema', graphqlSchema: '' });
  await page.evaluate(() => {
    const app = (window as unknown as E2EWindow).go.api.App;
    const send = app.SendRequest;
    let calls = 0;
    app.SendRequest = async request => {
      const response = await send(request);
      calls += 1;
      if (calls === 1) return { ...response, statusCode: 400, status: '400 Bad Request', body: JSON.stringify({ errors: [{ message: 'This operation has been blocked as a potential Cross-Site Request Forgery (CSRF).' }] }) };
      return { ...response, statusCode: 200, status: '200 OK', body: 'type Query { restored: String }' };
    };
  });
  await page.getByRole('button', { name: 'Using GraphQL introspection.' }).click();
  await expect(page.getByText('400 Bad Request: This operation has been blocked as a potential Cross-Site Request Forgery (CSRF).')).toBeVisible();
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-graphql-schema-error.png'), animations: 'disabled' });
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('button', { name: 'Refresh introspection' })).toBeVisible();
  await expect(page.getByText('Could not load the GraphQL schema')).toBeHidden();
});

test('resizes the GraphQL explorer with arrow keys', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await openRequest(page, graphql);
  const below = page.getByRole('button', { name: 'Show the response below the request' });
  if (await below.isVisible()) await below.click();
  const divider = page.getByLabel('Resize GraphQL explorer');
  await expectResizeHandle(divider, 'vertical');
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-graphql-divider.png'), animations: 'disabled' });
  const x = () => divider.evaluate(button => button.getBoundingClientRect().left);
  const before = await x();
  await divider.press('ArrowRight');
  await expect.poll(x).toBeGreaterThan(before);
  await divider.press('ArrowLeft');
  await expect.poll(x).toBe(before);
  await expect(divider).toBeFocused();
});

test('keeps GraphQL editable with Performance open and while zooming', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.addInitScript(() => localStorage.setItem('kurlo.responseLayout.v1', 'below'));
  await openRequest(page, graphql);
  const dock = page.getByRole('button', { name: 'Toggle performance dock' });
  const editor = page.getByTestId('graphql-query-editor');
  const controls = page.getByRole('group', { name: 'GraphQL panels' });
  const checkEditor = async () => {
    await expect.poll(() => editor.evaluate(el => el.clientHeight / parseFloat(getComputedStyle(document.documentElement).fontSize))).toBeGreaterThan(2);
    await expect.poll(() => editor.evaluate(root => {
      const line = root.querySelector('.cm-line');
      const scroller = root.querySelector('.cm-scroller');
      if (!line || !scroller) return false;
      const lineBox = line.getBoundingClientRect();
      const scrollerBox = scroller.getBoundingClientRect();
      const left = Math.max(lineBox.left, scrollerBox.left);
      const right = Math.min(lineBox.right, scrollerBox.left + scroller.clientLeft + scroller.clientWidth - 4);
      const y = lineBox.top + lineBox.height / 2;
      if (right - left < 40 || y < scrollerBox.top || y > scrollerBox.bottom || y > window.innerHeight) return false;
      return [left + 2, (left + right) / 2, right - 2].every(x => line.contains(document.elementFromPoint(x, y)));
    })).toBe(true);
    await expect(page.getByTestId('response-idle')).toBeInViewport();
  };
  await dock.click();
  await expect(controls).toBeVisible();
  await checkEditor();
  await dock.click();
  await expect(controls).toBeHidden();
  await page.setViewportSize({ width: 1120, height: 680 });
  await page.evaluate(() => window.__kurloE2E.emit('kurlo:zoom', 'in'));
  await expect(controls).toBeVisible();
  await checkEditor();
  await controls.getByRole('button', { name: 'Explorer' }).click();
  await expect(page.getByRole('checkbox', { name: 'book', exact: true })).toBeChecked();
  await controls.getByRole('button', { name: 'Variables' }).click();
  await expect(page.getByTestId('graphql-variables-editor')).toBeVisible();
  await controls.getByRole('button', { name: 'Query editor' }).click();
  await zoomToMaximum(page);
  await checkEditor();
  await editor.locator('.cm-line').first().click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('subscription OnTick { tick }');
  await expectUnobstructed(controls.getByRole('button', { name: 'Beautify', exact: true }));
  await controls.getByRole('button', { name: 'Connection payload' }).click();
  await expect(page.getByTestId('graphql-connection-payload-editor')).toBeVisible();
  await controls.getByRole('button', { name: 'Query editor' }).click();
  await editor.locator('.cm-line').first().click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('query Check { book { title } }');
  await expect(editor).toContainText('query Check');
  await page.evaluate(() => window.__kurloE2E.emit('kurlo:zoom', 'reset'));
  await expect(controls).toBeHidden();
  await expect(editor).toContainText('query Check');
  await page.getByRole('button', { name: 'Query', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.sentRequests[0]?.body)).toContain('query Check');
});

test('protects the URL from Send while opening the code panel and restores the sidebar', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 680 });
  await openRequest(page);
  const sidebar = page.locator('.shell > .sidebar');
  const code = page.getByRole('button', { name: 'Code snippet', exact: true });
  const panel = page.getByRole('complementary', { name: 'Code snippet panel' });
  const url = page.getByLabel('Request URL');
  await code.click();
  await expect(panel).toBeVisible();
  await expect(sidebar).toBeVisible();
  await zoomToMaximum(page);
  await expect(sidebar).toBeHidden();
  await expectUnobstructed(url);
  await expectUnobstructed(page.getByRole('button', { name: 'Send options' }));
  await expectUnobstructed(code);
  const box = (await url.boundingBox())!;
  expect(box.width).toBeGreaterThan(130);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(url).toBeFocused();
  await url.fill('https://editor.kurlo.test/updated');
  await expect(panel).toContainText('/updated');
  expect(await page.evaluate(() => window.__kurloE2E.sentRequests)).toHaveLength(0);
  await code.click();
  await expect(sidebar).toBeVisible();
  await expect(url).toHaveValue('https://editor.kurlo.test/updated');
  await code.click();
  await expect(sidebar).toBeHidden();
  await page.getByRole('button', { name: 'Toggle sidebar', exact: true }).click();
  await expect(sidebar).toBeVisible();
  await expect(panel).toBeHidden();
  await page.getByRole('button', { name: 'Toggle sidebar', exact: true }).click();
  await expect(sidebar).toBeHidden();
  await code.click();
  await expect(panel).toBeVisible();
  await code.click();
  await expect(panel).toBeHidden();
  await expect(sidebar).toBeHidden();
});
