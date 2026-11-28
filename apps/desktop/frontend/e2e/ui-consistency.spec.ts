import { chooseRequestType } from './support/actions';
import { installKurloBridge } from './support/bridge';
import { expect, test, type Page } from '@playwright/test';

const TAB_ORDER = ['Docs', 'Body', 'Query', 'Message', 'Arguments', 'Prompt', 'Topics', 'Events', 'Schema', 'Service definition', 'Tools', 'Properties', 'Last Will', 'Params', 'Auth', 'Headers', 'Metadata', 'Vars', 'Scripts', 'Examples', 'File', 'Settings'];
const HTTP_ORDER = ['Docs', 'Params', 'Auth', 'Headers', 'Vars', 'Body', 'Scripts', 'Examples', 'File', 'Settings'];

const PROTOCOL_TABS: Array<{ protocol: string; order: string[]; tabs: string[]; kafkaConsume?: boolean }> = [
  { protocol: 'HTTP Request', order: HTTP_ORDER, tabs: ['Docs', 'Params', 'Auth', 'Headers', 'Vars', 'Body', 'Scripts', 'Examples', 'File', 'Settings'] },
  { protocol: 'SSE', order: HTTP_ORDER, tabs: ['Docs', 'Params', 'Auth', 'Headers', 'Vars', 'Body', 'File', 'Settings'] },
  { protocol: 'GraphQL Request', order: TAB_ORDER, tabs: ['Docs', 'Query', 'Schema', 'Auth', 'Headers', 'Vars', 'Scripts', 'Examples', 'File', 'Settings'] },
  { protocol: 'WebSocket Request', order: TAB_ORDER, tabs: ['Docs', 'Message', 'Params', 'Auth', 'Headers', 'Vars', 'File', 'Settings'] },
  { protocol: 'Socket.IO Request', order: TAB_ORDER, tabs: ['Docs', 'Message', 'Events', 'Params', 'Auth', 'Headers', 'Vars', 'File', 'Settings'] },
  { protocol: 'MQTT', order: TAB_ORDER, tabs: ['Docs', 'Message', 'Topics', 'Properties', 'Last Will', 'Auth', 'Vars', 'File', 'Settings'] },
  { protocol: 'gRPC Request', order: TAB_ORDER, tabs: ['Docs', 'Message', 'Service definition', 'Auth', 'Metadata', 'Vars', 'Scripts', 'File', 'Settings'] },
  { protocol: 'Kafka', order: TAB_ORDER, tabs: ['Docs', 'Message', 'Auth', 'Headers', 'Vars', 'Scripts', 'File', 'Settings'] },
  { protocol: 'Kafka', order: TAB_ORDER, kafkaConsume: true, tabs: ['Docs', 'Topics', 'Auth', 'Vars', 'Scripts', 'File', 'Settings'] },
  { protocol: 'MCP Request', order: TAB_ORDER, tabs: ['Docs', 'Arguments', 'Auth', 'Headers', 'Vars', 'Scripts', 'Examples', 'File', 'Settings'] },
  { protocol: 'AI Request', order: TAB_ORDER, tabs: ['Docs', 'Prompt', 'Tools', 'Auth', 'Headers', 'Vars', 'Scripts', 'File', 'Settings'] },
];

async function requestTabs(page: Page) {
  return (await page.locator('.request-editor-tabs-shell [role="tab"]').allInnerTexts()).map(text => text.trim().split('\n')[0].trim());
}

async function emptyStateTitles(page: Page) {
  return page.locator('.empty-state-title').evaluateAll(nodes => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--text)';
    document.body.append(probe);
    const text = getComputedStyle(probe).color;
    probe.remove();
    return nodes
      .filter(node => (node as HTMLElement).offsetParent !== null)
      .map(node => {
        const style = getComputedStyle(node);
        return `${style.fontSize} ${style.fontWeight} ${style.color === text ? 'text' : style.color}${/\.$/.test(node.textContent!.trim()) ? ' period' : ''}`;
      });
  });
}

async function emptyHeadings(page: Page) {
  return page.locator('h1').evaluateAll(nodes => nodes
    .filter(node => (node as HTMLElement).offsetParent !== null || getComputedStyle(node).position === 'fixed')
    .filter(node => !node.textContent!.trim() && !node.querySelector('input, [contenteditable="true"]'))
    .map(node => node.outerHTML.slice(0, 120)));
}

test.describe('UI consistency', () => {
  test('orders the request tabs of every protocol by one table', async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await installKurloBridge(page);
    await page.goto('/');
    for (const { protocol, order, tabs, kafkaConsume } of PROTOCOL_TABS) {
      await page.getByLabel('New unsaved request').click();
      await chooseRequestType(page, protocol);
      if (kafkaConsume) {
        await page.getByRole('button', { name: 'Kafka operation: Produce' }).click();
        await page.getByRole('option', { name: 'Consume', exact: true }).click();
      }
      const label = `${protocol}${kafkaConsume ? ' consume' : ''}`;
      expect(tabs.filter(tab => !order.includes(tab)), label).toEqual([]);
      expect(tabs, `${label} follows the shared order`).toEqual(order.filter(tab => tabs.includes(tab)));
      await expect.poll(() => requestTabs(page), { message: label }).toEqual(tabs);
    }
  });

  test('draws every empty state title alike and never leaves a heading empty', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 860 });
    await installKurloBridge(page);
    await page.goto('/');
    const seen: string[] = [];
    const check = async (screen: string, root: string, heading?: string | RegExp) => {
      const scope = page.locator(root);
      await expect(scope.locator('.empty-state-title').first()).toBeVisible();
      if (heading) await expect(scope.locator('h1')).toHaveText(heading);
      expect(new Set(await emptyStateTitles(page)), screen).toEqual(new Set(['13px 500 text']));
      expect(await emptyHeadings(page), screen).toEqual([]);
      seen.push(screen);
    };

    await page.getByLabel('New unsaved request').click();
    await check('idle response', '[data-testid="response-idle"]');
    await page.getByRole('button', { name: 'History', exact: true }).click();
    await check('history sidebar', '.history-empty');
    await page.getByRole('button', { name: 'Environments', exact: true }).click();
    await check('environments sidebar', '.sidebar');
    await page.getByRole('button', { name: 'Cookies', exact: true }).click();
    await check('cookies page', 'section.cookie-workspace', 'Cookies');
    await page.getByRole('button', { name: 'Mock server', exact: true }).click();
    await check('mock server page', 'section.mock-workspace', 'Mock server');
    await page.getByRole('button', { name: 'Collection runner', exact: true }).click();
    await check('collection runner page', 'section.collection-runner-workspace', /\S/);
    await page.getByRole('button', { name: 'Environments', exact: true }).click();
    await page.getByRole('button', { name: 'Secret providers', exact: true }).click();
    await check('secret providers page', 'section.secret-workspace', 'Secret providers');
    expect(seen).toHaveLength(7);
  });
});
