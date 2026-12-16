import { expect, test, type Locator, type Page } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installKurloBridge } from './support/bridge';
import { chooseRequestSection, collectionRow, fillCodeEditor } from './support/actions';
import { reviewShot } from './support/reviewShot';

const longScript = (prefix: string) => Array.from({ length: 220 }, (_, i) => `const ${prefix}${i + 1} = ${i + 1};`).join('\n');

const collection = {
  id: 'scripts-collection', workspaceId: 'workspace-e2e', name: 'Script requests',
  defaults: { preRequestScriptJs: longScript('collectionPre'), testScriptJs: longScript('collectionTest') },
};
const request = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, name, collectionId: collection.id, collection: collection.name,
  requestType: 'http', method: 'GET', url: `https://example.test/${id}`, auth: { type: 'none' }, ...extra,
});

async function start(page: Page, requests: Record<string, unknown>[], preserveStorage = false) {
  await installKurloBridge(page, '', 'browser/e2e', false, {
    collections: [collection], requests, activeId: 'one', openIds: requests.map(item => item.id),
  }, { preserveStorage });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('.saved-request-tab.active .tab-title')).toHaveText(String(requests[0].name));
}

const scriptTab = (page: Page, name: string) => page.locator('.script-section').getByRole('tab', { name: new RegExp(`^${name}`) });
const scroller = (editor: Locator) => editor.locator('.cm-scroller');
const activeLine = (editor: Locator) => editor.locator('.cm-activeLine');

async function placeCaretOnLine(page: Page, editor: Locator, text: string) {
  const line = editor.locator('.cm-line', { hasText: new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) });
  const settle = () => scroller(editor).evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await settle();
  for (let attempt = 0; attempt < 20 && !(await line.count()); attempt += 1) {
    await scroller(editor).evaluate(node => { node.scrollTop += node.clientHeight * 0.8; });
    await settle();
  }
  await line.click();
  await page.keyboard.press('End');
  await expect(activeLine(editor)).toHaveText(text);
}

const scrollTopOf = (editor: Locator) => scroller(editor).evaluate(node => node.scrollTop);

test('long scripts keep their caret, scroll and focus across script tabs, requests and settings tabs', async ({ page }) => {
  await start(page, [
    request('one', 'One', { preRequestScriptJs: longScript('pre'), testScriptJs: longScript('test') }),
    request('two', 'Two', { preRequestScriptJs: longScript('other') }),
  ]);
  await chooseRequestSection(page, 'Scripts');
  const pre = page.getByTestId('pre-request-script-editor');
  const tests = page.getByTestId('test-script-editor');

  await scroller(pre).evaluate(node => { node.scrollTop = node.scrollHeight / 2 - node.clientHeight / 2; });
  await placeCaretOnLine(page, pre, 'const pre112 = 112;');
  const preScroll = await scrollTopOf(pre);
  expect(preScroll).toBeGreaterThan(500);

  await scriptTab(page, 'Tests').click();
  await expect(tests).toBeVisible();
  expect(await scrollTopOf(tests)).toBe(0);
  await scroller(tests).evaluate(node => { node.scrollTop = node.scrollHeight - node.clientHeight; });
  await placeCaretOnLine(page, tests, 'const test205 = 205;');
  const testScroll = await scrollTopOf(tests);

  await scriptTab(page, 'Pre-request').click();
  await expect(pre.locator('.cm-editor')).toHaveClass(/cm-focused/);
  await expect.poll(async () => Math.abs(await scrollTopOf(pre) - preScroll)).toBeLessThan(2);
  await expect(activeLine(pre)).toHaveText('const pre112 = 112;');
  await page.keyboard.type(' // here');
  await expect(activeLine(pre)).toHaveText('const pre112 = 112; // here');
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-script-restored-caret.png') });

  await scriptTab(page, 'Tests').click();
  await expect(tests.locator('.cm-editor')).toHaveClass(/cm-focused/);
  await expect.poll(async () => Math.abs(await scrollTopOf(tests) - testScroll)).toBeLessThan(2);
  await expect(activeLine(tests)).toHaveText('const test205 = 205;');

  await scriptTab(page, 'Pre-request').click();
  await page.locator('.collection-list .collection-request').filter({ hasText: 'Two' }).click();
  await expect(page.getByLabel('Request URL')).toHaveValue('https://example.test/two');
  await chooseRequestSection(page, 'Scripts');
  await expect(pre.locator('.cm-line').first()).toHaveText('const other1 = 1;');
  expect(await scrollTopOf(pre)).toBe(0);
  await expect(pre.locator('.cm-editor')).not.toHaveClass(/cm-focused/);
  await scroller(pre).evaluate(node => { node.scrollTop = node.scrollHeight - node.clientHeight; });
  await placeCaretOnLine(page, pre, 'const other218 = 218;');
  const otherScroll = await scrollTopOf(pre);

  await page.locator('.saved-request-tab', { hasText: 'One' }).getByRole('tab').click();
  await expect(page.getByLabel('Request URL')).toHaveValue('https://example.test/one');
  await expect(activeLine(pre)).toHaveText('const pre112 = 112; // here');
  await expect.poll(async () => Math.abs(await scrollTopOf(pre) - preScroll)).toBeLessThan(2);

  await page.locator('.saved-request-tab', { hasText: 'Two' }).getByRole('tab').click();
  await expect(page.getByLabel('Request URL')).toHaveValue('https://example.test/two');
  await expect(activeLine(pre)).toHaveText('const other218 = 218;');
  await expect.poll(async () => Math.abs(await scrollTopOf(pre) - otherScroll)).toBeLessThan(2);

  const row = collectionRow(page, collection.name);
  await row.getByLabel('Collection menu').click();
  await row.locator('.collection-menu').getByRole('button', { name: 'Settings' }).click();
  const settingsTab = (name: string) => page.locator('.collection-tabs').getByRole('tab', { name: new RegExp(`^${name}`) });
  const settingsEditor = page.locator('.collection-script-section');
  await settingsTab('Script').click();
  await scroller(settingsEditor).evaluate(node => { node.scrollTop = node.scrollHeight - node.clientHeight; });
  await placeCaretOnLine(page, settingsEditor, 'const collectionPre200 = 200;');
  const settingsScroll = await scrollTopOf(settingsEditor);
  await settingsTab('Tests').click();
  await expect(settingsEditor.locator('.cm-line').first()).toHaveText('const collectionTest1 = 1;');
  await settingsTab('Script').click();
  await expect(settingsEditor.locator('.cm-editor')).toHaveClass(/cm-focused/);
  await expect(activeLine(settingsEditor)).toHaveText('const collectionPre200 = 200;');
  await expect.poll(async () => Math.abs(await scrollTopOf(settingsEditor) - settingsScroll)).toBeLessThan(2);
});

test('script tabs reached from the keyboard keep focus on the tab list', async ({ page }) => {
  await start(page, [request('one', 'One', { preRequestScriptJs: longScript('pre'), testScriptJs: longScript('test') })]);
  await chooseRequestSection(page, 'Scripts');
  const pre = page.getByTestId('pre-request-script-editor');
  await placeCaretOnLine(page, pre, 'const pre3 = 3;');
  await scriptTab(page, 'Tests').click();
  await scriptTab(page, 'Tests').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(pre).toBeVisible();
  await expect(scriptTab(page, 'Pre-request')).toBeFocused();
  await expect(pre.locator('.cm-editor')).not.toHaveClass(/cm-focused/);
  await expect(activeLine(pre)).toHaveText('const pre3 = 3;');
});

test('snippets go where the caret is, or to the end when the caret was never placed', async ({ page }) => {
  await start(page, [request('one', 'One', { preRequestScriptJs: 'first();\nsecond();' })]);
  await chooseRequestSection(page, 'Scripts');
  const pre = page.getByTestId('pre-request-script-editor');
  const lines = pre.locator('.cm-line');
  const snippet = page.getByRole('button', { name: 'Insert snippet: Set global variable' });
  const inserted = 'pm.globals.set("key", "value")';

  await snippet.click();
  await expect(lines).toHaveText(['first();', 'second();', inserted, '']);

  await lines.nth(0).click();
  await page.keyboard.press('Home');
  await snippet.click();
  await expect(lines).toHaveText([inserted, 'first();', 'second();', inserted, '']);
  await expect(activeLine(pre)).toHaveText(inserted);
  await expect(pre.locator('.cm-editor')).toHaveClass(/cm-focused/);

  await lines.nth(1).click();
  await page.keyboard.press('End');
  await snippet.click();
  await expect(lines).toHaveText([inserted, 'first();', inserted, 'second();', inserted, '']);
});

test('a missing bracket is marked on its line before the request is sent', async ({ page }) => {
  await start(page, [request('one', 'One')]);
  await chooseRequestSection(page, 'Scripts');
  await scriptTab(page, 'Tests').click();
  const editor = page.getByTestId('test-script-editor');
  await fillCodeEditor(page, 'test-script-editor', [
    'pm.test("ok", () => {',
    '  if (pm.response.code === 200) {',
    '    pm.expect(pm.response.json().id).to.eql({{id}});',
    '',
    '});',
  ].join('\n'));
  await expect(editor.locator('.cm-kurlo-issue-announcer')).toHaveText("Line 5: Unexpected ')': '{' from line 1 is not closed");
  await expect(editor.locator('.cm-lineNumbers .cm-kurlo-issue-line')).toHaveText('5');
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-script-syntax-issue.png') });

  await page.keyboard.press('ArrowUp');
  await page.keyboard.insertText('  }');
  await expect(editor.locator('.cm-kurlo-issue-announcer')).toHaveText('');
  await expect(editor.locator('.cm-lintRange')).toHaveCount(0);
});

test('the caret stays visible next to a highlighted bracket pair', async ({ page }) => {
  await start(page, [request('one', 'One')]);
  await chooseRequestSection(page, 'Scripts');
  const pre = page.getByTestId('pre-request-script-editor');
  await fillCodeEditor(page, 'pre-request-script-editor', 'foo');
  await page.keyboard.type('(');
  await expect(pre.locator('.cm-line').first()).toHaveText('foo()');
  const brackets = pre.locator('.cm-matchingBracket');
  await expect(brackets).toHaveCount(2);
  await expect(brackets.last()).toHaveCSS('outline-style', 'none');
  const caretX = async () => (await pre.locator('.cm-cursor-primary').boundingBox())!.x;
  const close = (await brackets.last().boundingBox())!;
  expect(Math.abs(await caretX() - close.x)).toBeLessThan(2);
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => Math.abs(await caretX() - (close.x + close.width))).toBeLessThan(2);
});

async function settleCompletions(page: Page) {
  await page.evaluate(() => new Promise<void>(resolve => {
    const tooltip = document.querySelector('.cm-tooltip-autocomplete');
    if (!tooltip) return resolve();
    let timer = setTimeout(done, 150);
    const observer = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(done, 150);
    });
    observer.observe(tooltip, { subtree: true, childList: true, attributes: true, characterData: true });
    function done() {
      observer.disconnect();
      resolve();
    }
  }));
}

test('setNextRequest completes request names and inserts the ID of a repeated name', async ({ page }) => {
  await start(page, [
    request('one', 'One'),
    request('login', 'Login', { folderPath: ['Auth'] }),
    request('orders-a', 'List orders', { folderPath: ['Shop'] }),
    request('orders-b', 'List orders', { folderPath: ['Shop Copy'] }),
  ]);
  await chooseRequestSection(page, 'Scripts');
  const pre = page.getByTestId('pre-request-script-editor');
  await fillCodeEditor(page, 'pre-request-script-editor', '');
  const options = page.getByRole('listbox').getByRole('option');

  await page.keyboard.type('pm.execution.setNextRequest("');
  await expect(options.locator('.cm-completionLabel')).toHaveText(['One', 'Login', 'List orders', 'List orders']);
  await expect(options.locator('.cm-completionDetail')).toHaveText(['request', 'Auth', 'Shop · ID', 'Shop Copy · ID']);
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-script-completion-next-request.png') });
  await page.keyboard.type('Log');
  await expect(options.locator('.cm-completionLabel')).toHaveText(['Login']);
  await settleCompletions(page);
  await page.keyboard.press('Enter');
  await expect(pre.locator('.cm-line').first()).toHaveText('pm.execution.setNextRequest("Login")');

  await page.keyboard.press('End');
  await page.keyboard.type(';\npostman.setNextRequest("orders');
  await expect(options.locator('.cm-completionDetail')).toHaveText(['Shop · ID', 'Shop Copy · ID']);
  await settleCompletions(page);
  await page.keyboard.press('ArrowDown');
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(pre.locator('.cm-line').nth(1)).toHaveText('postman.setNextRequest("orders-b")');
});

test('dot completion covers console, JSON, lodash and CryptoJS', async ({ page }) => {
  await start(page, [request('one', 'One')]);
  await chooseRequestSection(page, 'Scripts');
  const pre = page.getByTestId('pre-request-script-editor');
  await fillCodeEditor(page, 'pre-request-script-editor', '');
  const options = page.getByRole('listbox').getByRole('option');
  const hint = page.locator('.script-completion-hint');

  await page.keyboard.type('const role = _.gro');
  await expect(options).toHaveText(['groupBy']);
  await settleCompletions(page);
  await page.keyboard.press('Enter');
  await page.keyboard.type('(pm.request.body.json(), "type");\nconsole.');
  await expect(options).toHaveText(['debug', 'error', 'info', 'log', 'warn']);
  await page.keyboard.press('Escape');
  await page.keyboard.type('warn(JSON.str');
  await expect(options).toHaveText(['stringify']);
  await expect(hint).toContainText('JSON.stringify(value, replacer?, space?): string');
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-script-completion-globals.png') });
  await settleCompletions(page);
  await page.keyboard.press('Enter');
  await page.keyboard.type('(role));\nconst sig = CryptoJS.HmacSHA256("x", "k").');
  await expect(options).toHaveText(['toString']);
  await settleCompletions(page);
  await page.keyboard.press('Enter');
  await page.keyboard.type('(CryptoJS.enc.B');
  await expect(options).toHaveText(['Base64']);
  await settleCompletions(page);
  await page.keyboard.press('Enter');
  await expect(pre.locator('.cm-line')).toHaveText([
    'const role = _.groupBy(pm.request.body.json(), "type");',
    'console.warn(JSON.stringify(role));',
    'const sig = CryptoJS.HmacSHA256("x", "k").toString(CryptoJS.enc.Base64)',
  ]);
});

test('selecting a name or putting the caret on it highlights the other occurrences', async ({ page }) => {
  await start(page, [request('one', 'One')]);
  await chooseRequestSection(page, 'Scripts');
  const pre = page.getByTestId('pre-request-script-editor');
  await fillCodeEditor(page, 'pre-request-script-editor', [
    'function test(t1, t2) {',
    '  const r = t1 + t2;',
    '  const t10 = r;',
    '  return r;',
    '}',
  ].join('\n'));
  const line = (index: number) => pre.locator('.cm-line').nth(index);
  await line(1).getByText('t1', { exact: true }).dblclick();
  const matches = pre.locator('.cm-selectionMatch');
  await expect(matches).toHaveCount(1);
  await expect(line(0).locator('.cm-selectionMatch')).toHaveText('t1');
  await expect(line(2).locator('.cm-selectionMatch')).toHaveCount(0);
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-script-selection-matches.png') });

  await line(3).click();
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(pre.locator('.cm-selectionMatch-main')).toHaveText('r');
  await expect(matches).toHaveText(['r', 'r', 'r']);
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-script-word-matches.png') });

  await page.keyboard.press('End');
  await expect(pre.locator('.cm-selectionMatch-main')).toHaveCount(0);
  await expect(matches).toHaveCount(0);
});

test('Ctrl or Cmd click and F12 jump to where a name is declared', async ({ page }) => {
  await start(page, [request('one', 'One')]);
  await chooseRequestSection(page, 'Scripts');
  const pre = page.getByTestId('pre-request-script-editor');
  const filler = Array.from({ length: 120 }, (_, i) => `pm.environment.set("key${i}", ${i});`);
  await fillCodeEditor(page, 'pre-request-script-editor', [
    'test(1, 2);',
    'let a = 5;',
    ...filler,
    'function test(t1, t2) {',
    '  const r = t1 + t2;',
    '  return r;',
    '}',
    'console.log(a);',
  ].join('\n'));
  await page.keyboard.press('ControlOrMeta+Home');
  await scroller(pre).evaluate(node => { node.scrollTop = 0; });
  const call = pre.locator('.cm-line').first().getByText('test', { exact: true });
  const box = await call.boundingBox();
  if (!box) throw new Error('The call is not rendered');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(pre.getByTestId('definition-link')).toHaveCount(0);
  await page.keyboard.down('ControlOrMeta');
  await expect(pre.getByTestId('definition-link')).toHaveText('test');
  await expect(pre.getByTestId('definition-link')).toHaveCSS('cursor', 'pointer');
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-script-definition-link.png') });
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.up('ControlOrMeta');
  await expect(pre.getByTestId('definition-link')).toHaveCount(0);
  await expect(activeLine(pre)).toHaveText('function test(t1, t2) {');
  await expect.poll(() => scrollTopOf(pre)).toBeGreaterThan(1000);
  await page.keyboard.type('X');
  await expect(activeLine(pre)).toHaveText('function Xtest(t1, t2) {');
  await page.keyboard.press('Backspace');

  await placeCaretOnLine(page, pre, 'console.log(a);');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('F12');
  await expect(activeLine(pre)).toHaveText('let a = 5;');
  await expect.poll(() => scrollTopOf(pre)).toBeLessThan(200);
  const goBack = process.platform === 'darwin' ? 'Control+Minus' : 'Alt+ArrowLeft';
  await page.keyboard.press(goBack);
  await expect(activeLine(pre)).toHaveText('console.log(a);');
  await expect.poll(() => scrollTopOf(pre)).toBeGreaterThan(1000);

  const r = pre.locator('.cm-line', { hasText: 'return r;' });
  await r.scrollIntoViewIfNeeded();
  await r.getByText('r', { exact: true }).click({ modifiers: ['ControlOrMeta'] });
  await expect(activeLine(pre)).toHaveText('  const r = t1 + t2;');
  await page.keyboard.press(goBack);
  await expect(activeLine(pre)).toHaveText('  return r;');
  await page.keyboard.press(goBack);
  await expect(activeLine(pre)).toHaveText('test(1, 2);');
  await placeCaretOnLine(page, pre, '  return r;');

  const log = pre.locator('.cm-line', { hasText: 'console.log(a);' });
  await log.scrollIntoViewIfNeeded();
  await log.getByText('console').click({ modifiers: ['ControlOrMeta'] });
  await expect(activeLine(pre)).toHaveText('console.log(a);');
});

const oneLineScript = 'pm.test("ok",function(){const body=pm.response.json();if(body.ok){pm.expect(body.id).to.eql({{id}})}});';
const formattedScript = [
  'pm.test("ok", function () {',
  '  const body = pm.response.json();',
  '  if (body.ok) {',
  '    pm.expect(body.id).to.eql({{id}})',
  '  }',
  '});',
];

test('Beautify and Ctrl+B format scripts, and undo brings the original back', async ({ page }) => {
  await start(page, [request('one', 'One', { preRequestScriptJs: oneLineScript, testScriptJs: oneLineScript })]);
  await chooseRequestSection(page, 'Scripts');
  const pre = page.getByTestId('pre-request-script-editor');
  const head = page.locator('.script-section .script-head');
  await head.getByRole('button', { name: 'Beautify', exact: true }).click();
  await expect(pre.locator('.cm-line')).toHaveText(formattedScript);
  await expect(head.getByRole('button', { name: 'Beautified', exact: true })).toBeVisible();
  await expect(head.getByRole('button', { name: 'Beautify', exact: true })).toBeVisible();
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-script-beautified.png') });
  await pre.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(pre.locator('.cm-line')).toHaveText([oneLineScript]);

  await page.keyboard.press('Control+b');
  await expect(pre.locator('.cm-line')).toHaveText(formattedScript);
  await expect(head.getByRole('button', { name: 'Beautified', exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.store.requests[0].preRequestScriptJs)).toBe(oneLineScript);
  await page.keyboard.press('Control+s');
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.store.requests[0].preRequestScriptJs)).toBe(formattedScript.join('\n'));

  await scriptTab(page, 'Tests').click();
  const tests = page.getByTestId('test-script-editor');
  await expect(tests.locator('.cm-line')).toHaveText([oneLineScript]);
  await page.keyboard.press('Control+b');
  await expect(tests.locator('.cm-line')).toHaveText(formattedScript);

  const row = collectionRow(page, collection.name);
  await row.getByLabel('Collection menu').click();
  await row.locator('.collection-menu').getByRole('button', { name: 'Settings' }).click();
  await page.locator('.collection-tabs').getByRole('tab', { name: /^Script/ }).click();
  const settingsEditor = page.locator('.collection-script-section');
  await settingsEditor.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(oneLineScript);
  await settingsEditor.getByRole('button', { name: 'Beautify', exact: true }).click();
  await expect(settingsEditor.locator('.cm-line')).toHaveText(formattedScript);
  await expect(settingsEditor.getByRole('button', { name: 'Beautified', exact: true })).toBeVisible();
  await expect(settingsEditor.getByRole('button', { name: 'Beautify', exact: true })).toBeVisible();
  await settingsEditor.getByRole('button', { name: 'Beautify', exact: true }).click();
  await expect(settingsEditor.getByRole('button', { name: 'Beautified', exact: true })).toHaveCount(0);
});

test('Ctrl+B formats the JSON body too, from the editor or with nothing focused', async ({ page }) => {
  await start(page, [request('one', 'One', { bodyType: 'json', rawBodyType: 'json', bodyContent: '{"a":1,"b":[1,2]}' })]);
  await chooseRequestSection(page, 'Body');
  const body = page.locator('.request-editor-tabs-shell ~ * .cm-editor, .tab-content .cm-editor').first();
  await expect(body.locator('.cm-line')).toHaveText(['{"a":1,"b":[1,2]}']);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Control+b');
  await expect(body.locator('.cm-line')).toHaveText(['{', '  "a": 1,', '  "b": [', '    1,', '    2', '  ]', '}']);
  await body.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('{"c":true}');
  await page.keyboard.press('Control+b');
  await expect(body.locator('.cm-line')).toHaveText(['{', '  "c": true', '}']);
});

test('the code font and its size apply to code editors and survive a restart', async ({ page }) => {
  await start(page, [request('one', 'One', { preRequestScriptJs: 'const a = 1;' })], true);
  await chooseRequestSection(page, 'Scripts');
  const content = page.getByTestId('pre-request-script-editor').locator('.cm-editor');
  const fontOf = () => content.evaluate(node => ({ family: getComputedStyle(node).fontFamily.replace(/"/g, ''), size: getComputedStyle(node).fontSize }));
  expect((await fontOf()).size).toBe('12px');
  const urlSize = await page.getByLabel('Request URL').evaluate(node => getComputedStyle(node).fontSize);

  await page.getByLabel('Settings', { exact: true }).click();
  await page.getByRole('tab', { name: 'Appearance', exact: true }).click();
  const size = page.getByRole('group', { name: 'Code font size' });
  await page.getByLabel('Code font', { exact: true }).fill('Courier New, Menlo');
  for (let i = 0; i < 4; i += 1) await size.getByRole('button', { name: 'Larger code font' }).click();
  await expect(page.getByTestId('code-font-size')).toHaveText('16 px');
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-settings-code-font.png') });
  await page.keyboard.press('Escape');

  await expect.poll(fontOf).toMatchObject({ size: '16px' });
  expect((await fontOf()).family).toMatch(/^Courier New, Menlo, Geist Mono Variable,/);
  expect(await page.getByLabel('Request URL').evaluate(node => getComputedStyle(node).fontSize)).toBe(urlSize);
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-script-code-font.png') });

  await page.reload();
  await chooseRequestSection(page, 'Scripts');
  await expect.poll(fontOf).toMatchObject({ size: '16px' });
  expect((await fontOf()).family.startsWith('Courier New,')).toBe(true);

  await page.getByLabel('Settings', { exact: true }).click();
  await page.getByRole('tab', { name: 'Appearance', exact: true }).click();
  await page.getByRole('button', { name: 'Reset code font size' }).click();
  await page.getByLabel('Code font', { exact: true }).fill('');
  await page.keyboard.press('Escape');
  await expect.poll(fontOf).toMatchObject({ size: '12px' });
  expect((await fontOf()).family.startsWith('Geist Mono Variable,')).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem('kurlo.codeFont.v1'))).toBeNull();
});

test('every message editor flashes Beautified after formatting', async ({ page }) => {
  await start(page, [
    request('one', 'One', { requestType: 'kafka', method: 'KAFKA', url: 'localhost:9092', bodyContent: '{"a":1}' }),
    request('mqtt', 'Mqtt', { requestType: 'mqtt', method: 'MQTT', url: 'mqtt://broker.example.test:1883', bodyContent: '{"b":2}', mqtt: { topic: 'devices/one', qos: 0, retain: false, format: 'json', will: { enabled: true, topic: 'devices/one/status', payload: '{"c":3}', format: 'json', qos: 0, retain: false } } }),
    request('graph', 'Graph', { requestType: 'graphql', method: 'POST', url: 'https://example.test/graphql' }),
  ]);
  const kafka = page.locator('.kafka-producer .message-tools');
  await kafka.getByRole('button', { name: 'Beautify', exact: true }).click();
  await expect(page.getByTestId('kafka-message-editor').locator('.cm-line')).toHaveText(['{', '  "a": 1', '}']);
  await expect(kafka.getByRole('button', { name: 'Beautified', exact: true })).toBeVisible();
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-kafka-beautified.png') });

  await page.locator('.saved-request-tab', { hasText: 'Mqtt' }).getByRole('tab').click();
  const mqtt = page.getByTestId('mqtt-message-editor');
  await mqtt.locator('.cm-content').click();
  await page.keyboard.press('Control+b');
  await expect(mqtt.locator('.cm-line')).toHaveText(['{', '  "b": 2', '}']);
  await expect(page.locator('.request-editor').getByRole('button', { name: 'Beautified', exact: true })).toBeVisible();
  await chooseRequestSection(page, 'Last Will');
  const will = page.getByTestId('mqtt-will-editor');
  await expect(will.locator('.cm-line')).toHaveText(['{"c":3}']);
  await page.locator('.request-editor').getByRole('button', { name: 'Beautify', exact: true }).click();
  await expect(will.locator('.cm-line')).toHaveText(['{', '  "c": 3', '}']);
  await expect(page.locator('.request-editor').getByRole('button', { name: 'Beautified', exact: true })).toBeVisible();

  await page.locator('.saved-request-tab', { hasText: 'Graph' }).getByRole('tab').click();
  const graph = page.getByTestId('graphql-query-editor');
  await fillCodeEditor(page, 'graphql-query-editor', 'query{user{id name}}');
  await expect(graph.locator('.cm-line')).toHaveText(['query{user{id name}}']);
  await page.locator('.request-editor').getByRole('button', { name: 'Beautify', exact: true }).click();
  await expect(graph.locator('.cm-line').first()).toHaveText('query {');
  await expect(page.locator('.request-editor').getByRole('button', { name: 'Beautified', exact: true })).toBeVisible();
});

test('undo in one request never brings back the script or body of another', async ({ page }) => {
  await start(page, [
    request('one', 'One', { preRequestScriptJs: 'console.log(1)', testScriptJs: 'pm.test("one", () => {})', bodyType: 'json', rawBodyType: 'json', bodyContent: '{"from":"one"}' }),
    request('two', 'Two', { preRequestScriptJs: 'console.log(2)', testScriptJs: 'pm.test("two", () => {})', bodyType: 'json', rawBodyType: 'json', bodyContent: '{"from":"two"}' }),
  ]);
  const openTab = async (name: string) => {
    await page.locator('.saved-request-tab', { hasText: name }).getByRole('tab').click();
    await expect(page.getByLabel('Request URL')).toHaveValue(`https://example.test/${name.toLowerCase()}`);
  };
  const editAndUndoElsewhere = async (editor: Locator, oneText: string, twoText: string) => {
    const content = editor.locator('.cm-content');
    await content.click();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.type(' // edited');
    await expect(content).toHaveText(`${oneText} // edited`);
    await openTab('Two');
    await expect(content).toHaveText(twoText);
    await content.click();
    await page.keyboard.press('ControlOrMeta+z');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(content).toHaveText(twoText);
    await openTab('One');
    await expect(content).toHaveText(`${oneText} // edited`);
    await content.click();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(content).toHaveText(`${oneText} // edited`);
  };

  const showInBoth = async (section: string, scriptName?: string) => {
    for (const name of ['Two', 'One']) {
      await openTab(name);
      await chooseRequestSection(page, section);
      if (scriptName) await scriptTab(page, scriptName).click();
    }
  };

  await showInBoth('Scripts', 'Pre-request');
  await editAndUndoElsewhere(page.getByTestId('pre-request-script-editor'), 'console.log(1)', 'console.log(2)');
  await showInBoth('Scripts', 'Tests');
  await editAndUndoElsewhere(page.getByTestId('test-script-editor'), 'pm.test("one", () => {})', 'pm.test("two", () => {})');
  await showInBoth('Body');
  await editAndUndoElsewhere(page.getByTestId('request-body-editor'), '{"from":"one"}', '{"from":"two"}');

  await expect.poll(() => page.evaluate(() => window.__kurloE2E.store.requests.find(item => item.id === 'two')?.preRequestScriptJs ?? 'console.log(2)')).toBe('console.log(2)');
});

test('undo still reverts typing in the same script', async ({ page }) => {
  await start(page, [request('one', 'One', { preRequestScriptJs: 'console.log(1)' })]);
  await chooseRequestSection(page, 'Scripts');
  const content = page.getByTestId('pre-request-script-editor').locator('.cm-content');
  await content.click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(' // edited');
  await expect(content).toHaveText('console.log(1) // edited');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(content).toHaveText('console.log(1)');
});

test('the wheel scrolls script and body completion lists', async ({ page }) => {
  await installKurloBridge(page, '', 'browser/e2e', false, {
    activeEnvironmentId: 'env-dev',
    environments: [{ id: 'env-dev', workspaceId: 'workspace-e2e', name: 'Dev', values: Array.from({ length: 30 }, (_, index) => ({ key: `var${index}`, value: `v${index}`, enabled: true })) }],
    collections: [collection],
    requests: [request('one', 'One', { testScriptJs: 'const a = 1;', method: 'POST', bodyType: 'json', rawBodyType: 'json', bodyContent: '{}' })],
    activeId: 'one', openIds: ['one'],
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const list = page.locator('.cm-tooltip-autocomplete > ul');
  const wheelOverList = async () => {
    await expect(list).toBeVisible();
    expect(await list.evaluate(node => node.scrollHeight > node.clientHeight)).toBe(true);
    const box = (await list.boundingBox())!;
    await page.mouse.move(box.x + 40, box.y + 40);
    await page.mouse.wheel(0, 120);
    await expect.poll(() => list.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
  };

  await chooseRequestSection(page, 'Scripts');
  await scriptTab(page, 'Tests').click();
  await page.getByTestId('test-script-editor').locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type('\npm.');
  await wheelOverList();
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-script-completion-wheel.png') });
  await page.keyboard.press('Escape');

  await chooseRequestSection(page, 'Body');
  await page.getByTestId('request-body-editor').locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type('{{var');
  await wheelOverList();
});

test('line numbers cover the code when a long script is scrolled sideways', async ({ page }) => {
  const long = `pm.test("long", () => { const value = ${'"abcdefghij" + '.repeat(30)}"end"; });`;
  await start(page, [request('one', 'One', { testScriptJs: `${long}\n${long}\n${long}` })]);
  await chooseRequestSection(page, 'Scripts');
  await scriptTab(page, 'Tests').click();
  const editor = page.getByTestId('test-script-editor').locator('.cm-editor');
  await scroller(editor).evaluate(node => { node.scrollLeft = 300; });
  const gutters = editor.locator('.cm-gutters');
  await expect.poll(() => gutters.evaluate(node => getComputedStyle(node).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  const colors = await gutters.evaluate(node => {
    let surface = node.closest('.cm-editor')!.parentElement;
    while (surface && getComputedStyle(surface).backgroundColor === 'rgba(0, 0, 0, 0)') surface = surface.parentElement;
    return { gutter: getComputedStyle(node).backgroundColor, surface: surface ? getComputedStyle(surface).backgroundColor : '' };
  });
  expect(colors.gutter).toBe(colors.surface);
  expect(colors.gutter).toMatch(/^rgb\(/);
  await page.screenshot({ path: join(tmpdir(), 'kurlo-script-gutter-scrolled.png'), animations: 'disabled' });
});
