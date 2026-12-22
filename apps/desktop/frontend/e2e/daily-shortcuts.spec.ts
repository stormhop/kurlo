import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { installKurloBridge, type E2EWindow } from './support/bridge';
import { fillPrompt } from './support/actions';
import { reviewShot } from './support/reviewShot';
import { expect, test } from '@playwright/test';

const shot = (name: string) => ({ path: join(tmpdir(), `kurlo-${name}.png`), animations: 'disabled' as const });

test('selects folders and failed requests in the collection runner', async ({ page }) => {
  const request = (id: string, folderPath: string[]) => ({ id, collectionId: 'col-pick', collection: 'Shop', folderPath, name: id, requestType: 'http', method: 'GET', url: `https://api.kurlo.test/${id}`, auth: { type: 'none' }, testScriptJs: 'pm.test("ok", () => {})' });
  await installKurloBridge(page, '', 'browser/e2e', false, {
    collections: [{ id: 'col-pick', workspaceId: 'workspace-e2e', name: 'Shop' }],
    requests: [request('ping', []), request('list', ['Orders']), request('refund', ['Orders', 'Admin']), request('cancel', ['Orders', 'Admin']), request('users', ['Users'])],
  });
  await page.goto('/');
  await page.evaluate(() => {
    const app = (window as E2EWindow).go.api.App;
    const send = app.SendRequest;
    app.SendRequest = async sent => {
      const response = await send(sent) as { testResult: { tests: Array<{ name: string; passed: boolean; error?: string }> } };
      if (JSON.stringify(sent).includes('/refund')) response.testResult.tests = [{ name: 'refund works', passed: false, error: 'expected 1 to equal 2' }];
      return response;
    };
  });
  await page.getByRole('button', { name: 'Collection runner', exact: true }).click();
  const runner = page.getByRole('region', { name: 'Collection runner' });
  await runner.locator('.runner-select .app-select-trigger').click();
  await runner.getByRole('option', { name: 'Shop' }).click();
  const orders = runner.getByRole('checkbox', { name: 'Select folder Orders', exact: true });
  const admin = runner.getByRole('checkbox', { name: 'Select folder Orders / Admin' });
  await expect(orders).toBeChecked();
  await admin.uncheck();
  await expect(orders).toHaveJSProperty('indeterminate', true);
  await expect(runner.getByRole('button', { name: 'Run 3 requests' })).toBeVisible();
  await reviewShot(page, shot('runner-folders'));
  await orders.click();
  await expect(admin).toBeChecked();
  await runner.getByRole('button', { name: 'Run 5 requests' }).click();
  await runner.getByRole('button', { name: 'Select failed' }).click();
  await expect(runner.getByRole('button', { name: 'Run 1 request' })).toBeVisible();
  await expect(runner.getByRole('checkbox', { name: 'Select refund' })).toBeChecked();
  await reviewShot(page, shot('runner-select-failed'));
});

test('asks before changing requests in an environment that wants it', async ({ page }) => {
  await installKurloBridge(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Environments', exact: true }).click();
  await page.getByLabel('New environment', { exact: true }).click();
  await fillPrompt(page, 'New environment', 'Production');
  const workspace = page.locator('.environment-workspace');
  await page.getByRole('button', { name: 'More environment actions', exact: true }).click();
  await workspace.getByRole('menuitemcheckbox', { name: 'Ask before sending changes' }).click();
  await expect(workspace.locator('.env-confirms')).toHaveText('Asks before sending');
  await reviewShot(page, shot('env-confirm-send'));
  await page.getByLabel('New unsaved request').click();
  await page.getByLabel('Request URL').fill('https://api.kurlo.test/orders');
  await page.getByLabel('Method and protocol').click();
  await page.getByRole('option', { name: 'DELETE', exact: true }).click();
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: /^Send in / });
  await expect(dialog).toContainText('This DELETE request goes to api.kurlo.test and can change data.');
  await reviewShot(page, shot('confirm-send'));
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(await page.evaluate(() => window.__kurloE2E.sentRequests.length)).toBe(0);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Send' }).click();
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.sentRequests.length)).toBe(1);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.sentRequests.length)).toBe(2);
});

test('turns selected text into a variable and marks unset variables in the body', async ({ page }) => {
  await installKurloBridge(page);
  await page.goto('/');
  await page.getByLabel('New unsaved request').click();
  const url = page.getByLabel('Request URL');
  await url.fill('https://api.kurlo.test/users?name=Ada%20Lovelace');
  const select = () => url.evaluate((input: HTMLInputElement) => { input.focus(); input.setSelectionRange(input.value.indexOf('Ada'), input.value.length); });
  await select();
  await url.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Set as variable…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Set as variable' });
  await expect(dialog).toContainText('Ada Lovelace');
  await expect(dialog.getByRole('button', { name: 'Set variable' })).toBeDisabled();
  await dialog.getByLabel('Name').fill('bad name');
  await expect(dialog.getByRole('alert')).toBeVisible();
  await reviewShot(page, shot('set-variable'));
  await dialog.getByLabel('Name').fill('userName');
  await dialog.getByRole('radio', { name: 'Globals' }).check();
  await dialog.getByRole('button', { name: 'Set variable' }).click();
  await expect(url).toHaveValue('https://api.kurlo.test/users?name={{userName}}');
  await expect(page.locator('.url-input-wrap .var-token-err, .variable-input-wrap .var-token-err')).toHaveCount(0);

  await page.getByRole('tab', { name: /^Body/ }).click();
  await page.getByRole('button', { name: /^Raw|JSON/ }).or(page.getByRole('radio', { name: /^Raw|^JSON/ })).first().click();
  const editor = page.locator('.cm-wrap[data-variables] .cm-content').first();
  await editor.fill('{ "name": "{{userName}}", "id": "{{orderId}}", "plan": "gold" }');
  await expect(page.locator('.cm-variable-missing')).toHaveText(['{{orderId}}']);
  await reviewShot(page, shot('unset-in-body'));
  await editor.getByText('gold').dblclick();
  await editor.getByText('gold').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Set as variable…' }).click();
  await dialog.getByLabel('Name').fill('plan');
  await page.keyboard.press('Enter');
  await expect(editor).toContainText('"plan": "{{plan}}"');
  await expect(page.locator('.cm-variable-missing')).toHaveText(['{{orderId}}']);
});

test('saves a selected value to the environment, asks before replacing one and leaves the text on cancel', async ({ page }) => {
  await installKurloBridge(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Environments', exact: true }).click();
  await page.getByLabel('New environment', { exact: true }).click();
  await fillPrompt(page, 'New environment', 'Staging');
  await page.getByLabel('New unsaved request').click();
  const url = page.getByLabel('Request URL');
  const dialog = page.getByRole('dialog', { name: 'Set as variable' });
  const setAs = async (address: string, value: string, name: string, scope?: string) => {
    await url.fill(address);
    await url.evaluate((input: HTMLInputElement, text) => { input.focus(); input.setSelectionRange(input.value.indexOf(text), input.value.indexOf(text) + text.length); }, value);
    await url.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Set as variable…' }).click();
    await dialog.getByLabel('Name').fill(name);
    if (scope) await dialog.getByRole('radio', { name: scope }).check();
    await dialog.getByRole('button', { name: 'Set variable' }).click();
  };
  const save = async () => {
    await page.getByRole('button', { name: 'Environments', exact: true }).click();
    await page.getByRole('button', { name: /^Staging In use/ }).click();
    await page.locator('.environment-workspace').getByRole('button', { name: 'Save', exact: true }).click();
    await page.locator('.saved-request-tab').filter({ hasText: 'New Request 2' }).click();
  };
  const saved = () => page.evaluate(() => {
    const store = window.__kurloE2E.savedStores.at(-1) as unknown as { environments: { name: string; values: { key: string; value: string }[] }[] };
    return store.environments.find(environment => environment.name === 'Staging')?.values.filter(row => row.key).map(row => `${row.key}=${row.value}`);
  });

  await setAs('https://api.kurlo.test/orders/42', '42', 'orderId');
  await expect(url).toHaveValue('https://api.kurlo.test/orders/{{orderId}}');
  await expect(page.getByText('Save Staging to keep it')).toBeVisible();
  await save();
  await expect.poll(saved).toEqual(['orderId=42']);

  await setAs('https://api.kurlo.test/orders/77', '77', 'orderId');
  const replace = page.getByRole('dialog', { name: 'Replace the variable' });
  await replace.getByRole('button', { name: 'Cancel' }).click();
  await expect(url).toHaveValue('https://api.kurlo.test/orders/77');
  await expect.poll(saved).toEqual(['orderId=42']);

  await setAs('https://api.kurlo.test/orders/77', '77', 'orderId', 'Globals');
  const taken = page.getByRole('dialog', { name: 'Name already in use' });
  await expect(taken).toContainText('Staging');
  await taken.getByRole('button', { name: 'OK' }).click();
  await expect(url).toHaveValue('https://api.kurlo.test/orders/77');

  await setAs('https://api.kurlo.test/orders/77', '77', 'orderId');
  await replace.getByRole('button', { name: 'Replace' }).click();
  await expect(url).toHaveValue('https://api.kurlo.test/orders/{{orderId}}');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.sentRequests.at(-1)?.url)).toBe('https://api.kurlo.test/orders/77');
  await save();
  await expect.poll(saved).toEqual(['orderId=77']);
});
