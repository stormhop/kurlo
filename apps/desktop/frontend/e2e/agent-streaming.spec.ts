import { expect, test } from '@playwright/test';
import { agentStore, connection, installAgentBridge } from './support/agent';
import { installKurloBridge, type E2EWindow } from './support/bridge';

test('shows live Markdown between rapid agent updates and matches the prompt typography', async ({ page }) => {
  await page.clock.install();
  await installKurloBridge(page, '', 'browser/e2e', false, agentStore);
  await installAgentBridge(page, [connection]);
  await page.addInitScript(() => {
    const app = (window as E2EWindow).go.api.App;
    app.SendAgentMessage = async input => {
      const sessionId = 'live-reply';
      const turnId = input.turnId;
      let text = '';
      const addText = (part: string) => {
        text += part;
        window.__kurloE2E.emit('ai:deltas', { sessionId, turnId, deltas: [{ sessionId, step: 0, index: 0, type: 'text', text: part }] });
      };
      window.addEventListener('append-text', event => addText((event as CustomEvent<string>).detail));
      addText('First');
      await new Promise<void>(resolve => { window.addEventListener('finish-reply', () => resolve(), { once: true }); });
      const messages = [
        { role: 'user', blocks: [{ type: 'text', text: input.text }] },
        { role: 'assistant', blocks: [{ type: 'text', text }] },
      ];
      return {
        chat: { id: sessionId, title: 'Streaming', workspaceId: input.workspaceId, messages, createdAt: Date.now(), updatedAt: Date.now() },
        messages, text, steps: [], warnings: [],
      };
    };
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Agent', exact: true }).click();
  const input = page.getByRole('textbox', { name: 'Message the agent' });
  await input.fill('Show me a list');
  await input.press('Enter');
  const prompt = page.locator('.agent-user');
  const reply = page.locator('.agent-text .md');
  await expect(reply).toHaveText('First');
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 5_000)));
  const append = (part: string) => page.evaluate(text => window.dispatchEvent(new CustomEvent('append-text', { detail: text })), part);
  await append(' paragraph');
  await append('\n\n- **Check** the request');
  await page.clock.runFor(32);
  await expect(reply.locator('strong')).toHaveText('Check', { timeout: 1000 });
  const typography = (node: Element) => {
    const style = getComputedStyle(node);
    return [style.fontFamily, style.fontSize, style.lineHeight, style.fontWeight];
  };
  const expected = await prompt.evaluate(typography);
  expect(await reply.locator('p').first().evaluate(typography)).toEqual(expected);
  expect(await reply.locator('li').evaluate(typography)).toEqual(expected);
  await append('\n- Last');
  await append(' `pm.test`');
  await page.evaluate(() => window.dispatchEvent(new Event('finish-reply')));
  await expect(reply.locator('code')).toHaveText('pm.test');
  await expect(reply.locator('li')).toHaveCount(2);
  expect(await reply.locator('li').last().evaluate(typography)).toEqual(expected);
  await page.clock.resume();
});
