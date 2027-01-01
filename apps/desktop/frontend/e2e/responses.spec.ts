import type { E2EWindow } from './support/bridge';
import { reviewShot } from './support/reviewShot';
import { expectResizeHandle, expectUnobstructed, zoomToMaximum } from './support/layout';
import { chooseRequestSection, chooseRequestType, chooseResponseAction, collectionRow, fillCodeEditor, fillPrompt } from './support/actions';

import { installKurloBridge } from './support/bridge';

import { DOCS_VIEWPORT, docsScreenshotDir } from './support/config';

import { captureDocsScreenshot } from './support/screenshots';

import { expect, test, type Page } from '@playwright/test';

import { readFile } from 'node:fs/promises';

import { tmpdir } from 'node:os';

import { join } from 'node:path';

test.describe("Kurlo desktop browser E2E", () => {
  test('renders an ordinary JSON response without virtualization', async ({ page }) => {
    const ordinaryResponsePath = process.env.KURLO_E2E_ORDINARY_RESPONSE_PATH;
    const responseBody = ordinaryResponsePath
      ? await readFile(ordinaryResponsePath, 'utf8')
      : JSON.stringify({
        resources: Array.from({ length: 60 }, (_, index) => ({
          id: `resource-${index}`,
          title: `exampleEditForAutotest-${index}`,
          path: `widget-kind/resource-${index}.json`,
        })),
      }, null, 2);
    const formattedResponseBody = JSON.stringify(JSON.parse(responseBody), null, 2);
    expect(formattedResponseBody.split('\n').length).toBeGreaterThan(250);

    await installKurloBridge(page, responseBody);
    await page.goto('/');
    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'HTTP Request');
    await page.getByLabel('Request URL').fill('https://api.kurlo.test/large-response');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('200 OK')).toBeVisible();

    const viewer = page.getByRole('textbox', { name: 'Response body', exact: true });
    await expect(viewer).not.toHaveAttribute('data-virtualized', 'true');
    await expect(viewer.locator('.response-line')).toHaveCount(formattedResponseBody.split('\n').length);
    await viewer.evaluate((element) => {
      for (const top of [400, 1_200, 2_400, 4_000, 1_600]) {
        element.scrollTop = top;
        element.dispatchEvent(new Event('scroll'));
      }
    });
    await expect(viewer.locator('.response-line-no')).toHaveCount(formattedResponseBody.split('\n').length);
  });

  test('virtualizes a large JSON response while scrolling', async ({ page }) => {
    if (docsScreenshotDir) await page.setViewportSize(DOCS_VIEWPORT);
    const realResponsePath = process.env.KURLO_E2E_REAL_RESPONSE_PATH;
    const realResponseBody = realResponsePath ? await readFile(realResponsePath, 'utf8') : '';
    await installKurloBridge(page, realResponseBody);
    await page.goto('/');

    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'HTTP Request');
    await expect(page.getByLabel('Request URL')).toBeVisible();
    await page.getByLabel('Request URL').fill('https://api.kurlo.test/large-response');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('200 OK')).toBeVisible();

    const viewer = page.getByRole('textbox', { name: 'Response body', exact: true });
    await expect(viewer).toHaveAttribute('data-virtualized', 'true');
    const renderedLines = viewer.locator('.response-line');
    await expect(renderedLines).not.toHaveCount(0);
    expect(await renderedLines.count()).toBeLessThan(200);
    const gutter = viewer.locator('.response-gutter');
    expect(await gutter.evaluate(element => getComputedStyle(element).position)).toBe('sticky');
    await captureDocsScreenshot(page, 'response-viewer-large-body');

    await viewer.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
      element.dispatchEvent(new Event('scroll'));
    });
    await expect.poll(async () => Number(
      await renderedLines.first().getAttribute('data-line-number'),
    )).toBeGreaterThan(1_000);
    expect(await renderedLines.count()).toBeLessThan(200);
    const firstGutterNumber = gutter.locator('.response-line-no').first();
    expect(await firstGutterNumber.getAttribute('data-line-number')).toBe(await renderedLines.first().getAttribute('data-line-number'));
    const gutterLeft = await firstGutterNumber.evaluate(
      element => Math.round(element.getBoundingClientRect().left),
    );
    await viewer.evaluate((element) => {
      element.scrollLeft = 240;
      element.dispatchEvent(new Event('scroll'));
    });
    await expect.poll(async () => firstGutterNumber.evaluate(
      element => Math.round(element.getBoundingClientRect().left),
    )).toBe(gutterLeft);


    await page.getByLabel('Search response').click();
    const realCategoryName = realResponseBody
      ? (JSON.parse(realResponseBody) as { Categories?: Array<{ Name?: unknown }> }).Categories?.[0]?.Name
      : undefined;
    const uniqueQuery = realResponseBody ? JSON.stringify(realCategoryName) : 'Product 10-3"';
    await page.getByLabel('Search response body').fill(uniqueQuery);
    await expect(page.locator('.response-search-count')).toHaveText('1/1');
    await expect(viewer.locator('.rsp-search-current')).toContainText(uniqueQuery);
    await expect.poll(async () => Number(
      await renderedLines.first().getAttribute('data-line-number'),
    )).toBeLessThan(1_000);
    expect(await renderedLines.count()).toBeLessThan(200);
  });

  test('filters a JSON response with JSONPath and jq-style paths', async ({ page }) => {
    const body = JSON.stringify({
      items: [
        { id: 'ord-1', total: 12, status: 'paid' },
        { id: 'ord-2', total: 48, status: 'open' },
        { id: 'ord-3', total: 99, status: 'paid' },
      ],
      meta: { page: 1 },
    });
    await installKurloBridge(page, body);
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('Clipboard is not available')) } }));
    await page.goto('/');
    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'HTTP Request');
    await page.getByLabel('Request URL').fill('https://api.kurlo.test/large-response');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('200 OK')).toBeVisible();

    const viewer = page.getByRole('textbox', { name: 'Response body', exact: true });
    const filterButton = page.getByRole('button', { name: 'Filter response', exact: true });
    await filterButton.click();
    const filter = page.getByLabel('Filter response with JSONPath');
    await expect(filter).toBeFocused();

    await filter.fill("$.items[?(@.status == 'paid')].id");
    await expect(page.locator('.response-filter-status')).toHaveText('2 matches');
    await expect(viewer).toContainText('"ord-1"');
    await expect(viewer).toContainText('"ord-3"');
    await expect(viewer).not.toContainText('ord-2');
    await captureDocsScreenshot(page, 'response-viewer-filter');

    await page.getByRole('button', { name: 'Search response', exact: true }).click();
    await page.getByLabel('Search response body').fill('ord-');
    await expect(page.locator('.response-search-count')).toHaveText('1/2');
    await page.getByRole('button', { name: 'Search response', exact: true }).click();

    await filter.fill('.meta.page');
    await expect(page.locator('.response-filter-status')).toHaveText('1 match');
    await expect(viewer.locator('.response-line')).toHaveCount(1);
    await expect(viewer).toHaveText(/1$/);

    await filter.fill('$.items[0');
    await expect(page.locator('.response-filter-status')).toHaveText('Missing "]" (at character 10)');
    await expect(filter).toHaveAttribute('aria-invalid', 'true');
    const dangerColor = await page.evaluate(() => {
      const probe = document.createElement('span');
      probe.style.color = 'var(--danger)';
      document.body.append(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    });
    await expect.poll(() => page.locator('.response-filter-field').evaluate(element => getComputedStyle(element).borderTopColor)).toBe(dangerColor);
    await expect(viewer).toContainText('ord-2');

    await filter.fill('$.items[?(@.total > 500)]');
    await expect(page.getByText('Nothing matches this filter')).toBeVisible();

    await filter.fill('$.items[-1].id');
    await page.getByRole('button', { name: 'Copy response', exact: true }).click();
    await expect.poll(() => page.evaluate(() => window.__kurloE2E.calls.filter(call => call.startsWith('clipboard:')))).toEqual([`clipboard:${'"ord-3"'.length}`]);

    await filter.press('Escape');
    await expect(filter).toHaveCount(0);
    await expect(viewer).toContainText('ord-2');
    await expect(filterButton).toHaveAttribute('aria-pressed', 'false');
  });

  test('keeps a large response painted while its scrollbar is dragged', async ({ page }) => {
    const photos = JSON.stringify(Array.from({ length: 5_000 }, (_, index) => ({
      albumId: Math.floor(index / 50) + 1,
      id: index + 1,
      title: `photo ${index + 1}`,
      url: `https://via.placeholder.com/600/${index}`,
      thumbnailUrl: `https://via.placeholder.com/150/${index}`,
    })), null, 2);
    await installKurloBridge(page, photos);
    await page.goto('/');
    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'HTTP Request');
    await page.getByLabel('Request URL').fill('https://api.kurlo.test/large-response');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('200 OK')).toBeVisible();

    const viewer = page.getByRole('textbox', { name: 'Response body', exact: true });
    await expect(viewer).toHaveAttribute('data-virtualized', 'true');
    const thumb = page.locator('.response-vscroll-thumb');
    await expect(thumb).toBeVisible();
    expect(await viewer.evaluate(element => (element as HTMLElement).offsetWidth - element.clientWidth)).toBe(0);

    const drag = await page.evaluate(() => {
      const scroller = document.querySelector<HTMLElement>('.response-body-viewer.virtualized')!;
      const handle = document.querySelector<HTMLElement>('.response-vscroll-thumb')!;
      const viewerRect = scroller.getBoundingClientRect();
      const handleRect = handle.getBoundingClientRect();
      const x = handleRect.left + handleRect.width / 2;
      let y = handleRect.top + 4;
      const pointer = { bubbles: true, pointerId: 7, isPrimary: true, clientX: x };
      handle.dispatchEvent(new PointerEvent('pointerdown', { ...pointer, button: 0, clientY: y }));
      let blankSteps = 0;
      const steps = 40;
      for (let step = 0; step < steps; step += 1) {
        y += (viewerRect.height - handleRect.height) / steps;
        handle.dispatchEvent(new PointerEvent('pointermove', { ...pointer, clientY: y }));
        const probe = viewerRect.top + viewerRect.height / 2;
        const covered = Array.from(scroller.querySelectorAll<HTMLElement>('.response-virtual-code .response-line')).some((row) => {
          const rect = row.getBoundingClientRect();
          return rect.top <= probe && rect.bottom > probe;
        });
        if (!covered) blankSteps += 1;
      }
      handle.dispatchEvent(new PointerEvent('pointerup', { ...pointer, clientY: y }));
      return { blankSteps, top: scroller.scrollTop, max: scroller.scrollHeight - scroller.clientHeight };
    });
    expect(drag.blankSteps).toBe(0);
    expect(drag.top).toBeGreaterThan(drag.max * 0.9);

    const owned = await page.evaluate(() => {
      const scroller = document.querySelector<HTMLElement>('.response-body-viewer.virtualized')!;
      const viewerRect = scroller.getBoundingClientRect();
      const coveredAt = (selector: string, y: number) => Array.from(scroller.querySelectorAll<HTMLElement>(selector)).some((row) => {
        const rect = row.getBoundingClientRect();
        return rect.top <= y && rect.bottom > y;
      });
      const painted = () => {
        const probes = [viewerRect.top + viewerRect.height / 2, viewerRect.bottom - 30];
        return probes.every(y => coveredAt('.response-virtual-code .response-line', y) && coveredAt('.response-gutter .response-line-no', y));
      };
      let blank = 0;
      let slowest = 0;
      const timed = (fire: () => void) => {
        const started = performance.now();
        fire();
        slowest = Math.max(slowest, performance.now() - started);
        if (!painted()) blank += 1;
      };
      scroller.scrollTop = 0;
      scroller.dispatchEvent(new Event('scroll'));
      for (let step = 0; step < 30; step += 1) {
        timed(() => scroller.dispatchEvent(new WheelEvent('wheel', { deltaY: 3_000, bubbles: true, cancelable: true })));
      }
      const afterWheel = scroller.scrollTop;
      const key = (init: KeyboardEventInit) => timed(() => scroller.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })));
      key({ key: 'Home' });
      const afterHome = scroller.scrollTop;
      key({ key: 'End' });
      const afterEnd = scroller.scrollTop;
      key({ key: 'ArrowUp', metaKey: true });
      key({ key: 'ArrowDown', metaKey: true });
      const afterCommandDown = scroller.scrollTop;
      key({ key: 'PageUp' });
      const afterPageUp = scroller.scrollTop;
      return { blank, slowest, afterWheel, afterHome, afterEnd, afterCommandDown, afterPageUp, max: scroller.scrollHeight - scroller.clientHeight, page: scroller.clientHeight };
    });
    expect(owned.blank).toBe(0);
    expect(owned.afterWheel).toBe(90_000);
    expect(owned.afterHome).toBe(0);
    expect(owned.afterEnd).toBe(owned.max);
    expect(owned.afterCommandDown).toBe(owned.max);
    expect(owned.max - owned.afterPageUp).toBeGreaterThan(owned.page / 2);
    console.log(`slowest synchronous scroll render: ${owned.slowest.toFixed(1)} ms`);

    await viewer.evaluate((element) => {
      element.scrollTop = 0;
      element.dispatchEvent(new Event('scroll'));
    });
    await expect.poll(async () => (await thumb.boundingBox())?.y ?? 0).toBeLessThan((await viewer.boundingBox())!.y + 4);
    const start = (await thumb.boundingBox())!;
    const viewerBox = (await viewer.boundingBox())!;
    await page.mouse.move(start.x + start.width / 2, start.y + 4);
    await page.mouse.down();
    await page.mouse.move(start.x + start.width / 2, viewerBox.y + viewerBox.height + 40, { steps: 12 });
    await page.mouse.up();
    await expect.poll(async () => Number(
      await viewer.locator('.response-virtual-code .response-line').last().getAttribute('data-line-number'),
    )).toBe(photos.split('\n').length);

    await page.mouse.move(start.x + start.width / 2, viewerBox.y + 10);
    await page.mouse.wheel(0, -600);
    await expect.poll(async () => viewer.evaluate(element => element.scrollHeight - element.clientHeight - element.scrollTop)).toBeGreaterThanOrEqual(300);
  });

  test('keeps sidebar arrow shortcuts out of the response body and dialogs', async ({ page }) => {
    const photos = JSON.stringify(Array.from({ length: 5_000 }, (_, index) => ({ id: index + 1, title: `photo ${index + 1}` })), null, 2);
    await installKurloBridge(page, photos);
    await page.goto('/');
    await page.getByLabel('New collection').click();
    await fillPrompt(page, 'New collection', 'Orders API');
    for (const name of ['First', 'Second']) {
      await collectionRow(page, 'Orders API').getByLabel('Collection menu').click();
      await collectionRow(page, 'Orders API').locator('.collection-menu').getByRole('button', { name: 'Add request' }).click();
      await chooseRequestType(page, 'HTTP Request');
      await page.getByLabel('Request name').fill(name);
      await page.getByLabel('Request name').press('Enter');
      await page.getByLabel('Request URL').fill('https://api.kurlo.test/large-response');
      await page.getByRole('button', { name: 'Save', exact: true }).click();
    }
    await page.locator('.collection-request').filter({ hasText: 'First' }).click();
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('200 OK')).toBeVisible();
    const activeTab = page.locator('.saved-request-tab.active');
    await expect(activeTab).toContainText('First');

    const viewer = page.getByRole('textbox', { name: 'Response body', exact: true });
    await expect(viewer).toHaveAttribute('data-virtualized', 'true');
    await viewer.click();
    await page.keyboard.press('ArrowDown');
    await expect.poll(async () => viewer.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowLeft');
    await expect(activeTab).toContainText('First');
    await expect(viewer).toBeVisible();

    await page.getByLabel('Settings', { exact: true }).click();
    const settingsTheme = page.getByRole('tab', { name: 'Appearance', exact: true });
    await settingsTheme.click();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('tab', { name: 'Proxy', exact: true })).toHaveAttribute('aria-selected', 'true');
    await page.getByLabel('Close settings').click();
    await expect(activeTab).toContainText('First');
  });

  test('pins the line numbers while a wide virtualized response scrolls', async ({ page }) => {
    const wideBody = JSON.stringify(Array.from({ length: 1_500 }, (_, index) => ({
      id: index,
      payload: `row-${index}-`.padEnd(2_000, 'x'),
    })), null, 2);
    await installKurloBridge(page, wideBody);
    await page.goto('/');
    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'HTTP Request');
    await page.getByLabel('Request URL').fill('https://api.kurlo.test/large-response');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('200 OK')).toBeVisible();

    const viewer = page.getByRole('textbox', { name: 'Response body', exact: true });
    await expect(viewer).toHaveAttribute('data-virtualized', 'true');
    const gutter = viewer.locator('.response-gutter');
    const gutterLeft = await gutter.evaluate(element => Math.round(element.getBoundingClientRect().left));

    await viewer.evaluate((element) => {
      element.scrollTop = 20_000;
      element.scrollLeft = 900;
      element.dispatchEvent(new Event('scroll'));
    });
    expect(await viewer.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
    await expect.poll(async () => Number(
      await viewer.locator('.response-line').first().getAttribute('data-line-number'),
    )).toBeGreaterThan(500);

    expect(await gutter.evaluate(element => Math.round(element.getBoundingClientRect().left))).toBe(gutterLeft);
    const alignment = await viewer.evaluate((element) => {
      const numbers = Array.from(element.querySelectorAll<HTMLElement>('.response-gutter .response-line-no'));
      const rows = Array.from(element.querySelectorAll<HTMLElement>('.response-virtual-code .response-line'));
      const viewerRect = element.getBoundingClientRect();
      const probeY = viewerRect.top + viewerRect.height / 2;
      const number = numbers.find(node => {
        const rect = node.getBoundingClientRect();
        return rect.top <= probeY && rect.bottom > probeY;
      });
      const row = rows.find(node => node.dataset.lineNumber === number?.dataset.lineNumber);
      const hit = document.elementFromPoint(viewerRect.left + 20, probeY);
      return {
        sameCount: numbers.length === rows.length,
        offset: number && row ? Math.abs(number.getBoundingClientRect().top - row.getBoundingClientRect().top) : -1,
        gutterOnTop: Boolean(hit?.closest('.response-gutter')),
      };
    });
    expect(alignment.sameCount).toBe(true);
    expect(alignment.offset).toBeGreaterThanOrEqual(0);
    expect(alignment.offset).toBeLessThan(1);
    expect(alignment.gutterOnTop).toBe(true);
  });

  test('keeps wrapped response lines inside the viewer gutter', async ({ page }) => {
    const nestedPackage = JSON.stringify({
      name: '@kurlo/factory',
      title: 'Release validation package for a frontend factory workspace',
      scripts: {
        'lint:fix': './node_modules/.bin/lint-fix',
        validate: './node_modules/.bin/configurator validate',
      },
      version: '16.7.0-rc.16',
      description: 'Contains schema definitions for frontend release validation',
      dependencies: {
        '@kurlo/factory': '>=16.7.0-rc.0 <17.0.0',
        '@kurlo-uiremote/chat': '~16.5.0',
        '@kurlo-uiremote/calendar': '~16.6.1',
      },
    }, null, 2);
    const responseBody = JSON.stringify({ content: nestedPackage }, null, 2);
    await installKurloBridge(page, responseBody);
    await page.goto('/');

    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'HTTP Request');
    await page.getByLabel('Request URL').fill('https://api.kurlo.test/large-response');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('200 OK')).toBeVisible();

    const viewer = page.getByRole('textbox', { name: 'Response body', exact: true });
    await expect(viewer).not.toHaveAttribute('data-virtualized', 'true');
    const wrappedLine = viewer.locator('.response-line[data-line-number="2"]');
    await expect(wrappedLine).toBeVisible();
    await wrappedLine.hover();

    const metrics = await wrappedLine.evaluate((line) => {
      const viewerNode = line.closest('.response-body-viewer') as HTMLElement;
      const gutterNode = line.querySelector('.response-line-no') as HTMLElement;
      const lineRect = line.getBoundingClientRect();
      const gutterRect = gutterNode.getBoundingClientRect();
      return {
        clientWidth: viewerNode.clientWidth,
        gutterHeight: gutterRect.height,
        lineHeight: lineRect.height,
        scrollWidth: viewerNode.scrollWidth,
      };
    });

    expect(metrics.lineHeight).toBeGreaterThan(40);
    expect(Math.abs(metrics.gutterHeight - metrics.lineHeight)).toBeLessThan(1);
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
  });

  test('keeps a response selection inside the body when a warning sits above it', async ({ page }) => {
    await installKurloBridge(page, '', 'browser/e2e', false);
    await page.goto('/');
    await page.evaluate(() => {
      (window as E2EWindow).go.api.App.SendRequest = async () => {
        const body = '{"type":"parseQuery","text":"hello"}\n{"type":"error","message":"free tier"}\n';
        return {
          statusCode: 200, status: '200 OK', headers: [{ key: 'content-type', value: 'application/x-ndjson' }], body, duration: 12, size: body.length,
          warnings: ['Replaced by the Auth tab: Authorization. The value in the Headers tab was not sent.'],
          preRequestResult: { tests: [], logs: [] }, testResult: { tests: [], logs: [] },
        };
      };
    });
    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'HTTP Request');
    await page.getByLabel('Request URL').fill('https://api.kurlo.test/chat');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('200 OK')).toBeVisible();
    const warning = page.locator('.response-warning');
    const viewer = page.getByRole('textbox', { name: 'Response body', exact: true });
    await expect(warning).toBeVisible();
    const selected = () => page.evaluate(() => window.getSelection()?.toString() ?? '');

    await warning.click();
    await page.keyboard.press('ControlOrMeta+a');
    expect(await selected()).toContain('free tier');
    expect(await selected()).not.toContain('Replaced by the Auth tab');

    await page.locator('.response-status-bar').getByText('200 OK').click();
    await page.keyboard.press('ControlOrMeta+a');
    expect(await selected()).not.toContain('Replaced by the Auth tab');

    const lastLine = viewer.locator('.response-line[data-line-number="2"] .response-line-code');
    const lineBox = (await lastLine.boundingBox())!;
    const warningBox = (await warning.boundingBox())!;
    await page.mouse.move(lineBox.x + lineBox.width - 4, lineBox.y + lineBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(warningBox.x + 20, warningBox.y + warningBox.height / 2, { steps: 8 });
    await page.mouse.up();
    expect(await selected()).toContain('parseQuery');
    expect(await selected()).not.toContain('Replaced by the Auth tab');
    await reviewShot(page, { path: join(tmpdir(), 'kurlo-response-selection-warning.png'), animations: 'disabled' });
  });

  test('switches the response beside the request from the status bar', async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 780 });
    await installKurloBridge(page);
    await page.goto('/');
    await page.getByLabel('New unsaved request').click();
    await expect(page.locator('.request-split')).not.toHaveClass(/split-right/);
    await page.getByRole('button', { name: 'Show the response beside the request' }).click();
    await expect(page.locator('.request-split')).toHaveClass(/split-right/);
    const handle = page.getByRole('button', { name: 'Resize panels' });
    await expectResizeHandle(handle, 'vertical');
    const divider = await handle.boundingBox();
    const editor = await page.locator('.request-editor').boundingBox();
    const response = await page.locator('.request-split > :last-child').boundingBox();
    expect(divider!.width).toBeLessThanOrEqual(1.5);
    expect(Math.abs(editor!.x + editor!.width - divider!.x)).toBeLessThan(1);
    expect(Math.abs(response!.x - (divider!.x + divider!.width))).toBeLessThan(1);
    const before = editor!.width;
    await page.mouse.move(divider!.x + 3, divider!.y + 200);
    await page.mouse.down();
    await page.mouse.move(divider!.x + 83, divider!.y + 200, { steps: 6 });
    await page.mouse.up();
    expect((await page.locator('.request-editor').boundingBox())!.width).toBeGreaterThan(before + 40);
    await page.getByRole('button', { name: 'Show the response below the request' }).click();
    await expect(page.locator('.request-split')).not.toHaveClass(/split-right/);
  });
});

test.describe('Binary responses', () => {
  test('keeps a binary body out of the window and saves it from Go', async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');

    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'HTTP Request');
    await page.getByLabel('Request URL').fill('https://api.kurlo.test/binary-response');
    await page.getByRole('button', { name: 'Send', exact: true }).click();

    await expect(page.getByText('This response is binary')).toBeVisible();
    await expect(page.getByText('Response body is empty')).toHaveCount(0);
    await expect(page.getByText('application/zip, 100.00 MB.', { exact: false })).toBeVisible();
    await page.locator('.response-binary-actions').getByRole('button', { name: 'Save to file' }).click();
    await expect.poll(() => page.evaluate(() => (window.__kurloE2E.calls as string[]).filter(call => call.startsWith('SaveResponseBody:')))).toHaveLength(1);
    const calls = await page.evaluate(() => window.__kurloE2E.calls as string[]);
    expect(calls.some(call => call === 'SaveFileDialog')).toBe(false);
  });
});

test.describe('Huge responses', () => {
  test('pages a 100 MB text response without freezing the window', async ({ page }) => {
    test.setTimeout(120_000);
    const pageErrors: string[] = [];
    page.on('pageerror', error => pageErrors.push(String(error)));
    await installKurloBridge(page);
    await page.goto('/');

    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'HTTP Request');
    await page.getByLabel('Request URL').fill('https://api.kurlo.test/huge-response');
    const started = Date.now();
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('200 OK')).toBeVisible({ timeout: 60_000 });
    const viewer = page.getByRole('textbox', { name: 'Response body', exact: true });
    await expect(viewer.locator('.response-line').first()).toBeVisible({ timeout: 60_000 });
    const shownMs = Date.now() - started;

    await expect(page.getByText('Large response preview')).toBeVisible();
    expect(await viewer.locator('.response-line').count()).toBeLessThan(200);

    const pageStarted = Date.now();
    await page.getByLabel('Next response page').click();
    await expect(page.locator('.response-page-count')).toHaveText(/^2\//);
    await expect(viewer.locator('.response-line').first()).toBeVisible();
    const nextPageMs = Date.now() - pageStarted;

    const probe = await page.evaluate(() => {
      const started = performance.now();
      return new Promise<number>(resolve => setTimeout(() => resolve(performance.now() - started), 0));
    });

    console.log(`huge response: shown ${shownMs}ms, next page ${nextPageMs}ms, event loop delay ${Math.round(probe)}ms`);
    expect(pageErrors).toEqual([]);
    expect(shownMs).toBeLessThan(15_000);
    expect(nextPageMs).toBeLessThan(2_000);
  });
});

test.describe('Script results', () => {
  test('shows a failing pre-request test and opens the scripts panel', async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');

    await page.getByLabel('New unsaved request').click();
    await chooseRequestType(page, 'HTTP Request');
    await page.getByLabel('Request URL').fill('https://api.kurlo.test/pre-request-test');
    await chooseRequestSection(page, 'Scripts');
    await fillCodeEditor(
      page,
      'pre-request-script-editor',
      'const preRequestMarker = "failing"\npm.test("pre-request token", () => pm.expect(preRequestMarker).to.equal("passing"))',
    );
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('200 OK')).toBeVisible();

    const panel = page.locator('.test-results-panel');
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('Pre-request');
    await expect(panel.locator('.test-row.fail')).toContainText('pre-request token');
    await expect(panel).toContainText('0/1 passed');
    await expect(panel).toContainText('expected "failing" to equal "passing"');
    await reviewShot(page, { path: join(tmpdir(), 'kurlo-pre-request-tests.png'), animations: 'disabled' });
  });
});

test('surfaces script errors, console levels and pm.sendRequest calls', async ({ page }) => {
  await installKurloBridge(page, '', 'browser/e2e', false);
  await page.goto('/');
  await page.evaluate(() => {
    (window as E2EWindow).go.api.App.SendRequest = async () => ({
      statusCode: 200, status: '200 OK', headers: [], body: '{}', duration: 12, size: 2,
      preRequestResult: {
        tests: [],
        logs: ['token fetched', '[request] pm.sendRequest POST https://auth.kurlo.test/token → 415 Unsupported Media Type · 4 ms', '[warn] retrying', '[error] login failed'],
        error: 'TypeError: Cannot read properties of undefined (reading \'access_token\')',
      },
      testResult: { tests: [], logs: [] },
    });
  });
  await page.getByLabel('New unsaved request').click();
  await page.getByLabel('Request URL').fill('https://api.kurlo.test/me');
  await page.getByRole('button', { name: 'Send', exact: true }).click();

  const banner = page.locator('.response-warning[data-kind="danger"]');
  await expect(banner).toContainText('Pre-request script failed: TypeError');
  const scriptsTab = page.locator('.tab-script');
  await expect(scriptsTab.locator('.badge')).toHaveText('2');
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-script-error-banner.png'), animations: 'disabled' });

  await banner.getByRole('button', { name: 'Open Scripts' }).click();
  await expect(scriptsTab).toHaveAttribute('aria-selected', 'true');
  const rows = page.locator('.script-log-row');
  await expect(rows).toHaveCount(4);
  expect(await rows.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-level')))).toEqual(['log', 'request', 'warn', 'error']);
  await expect(rows.nth(3)).toContainText('login failed');
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-script-console.png'), animations: 'disabled' });
});

test('keeps the script output visible when a failing pre-request script stops the send', async ({ page }) => {
  await installKurloBridge(page, '', 'browser/e2e', false);
  await page.goto('/');
  await page.evaluate(() => {
    (window as E2EWindow).go.api.App.SendRequest = async () => ({
      statusCode: 0, status: '', headers: [], body: '', duration: 0, size: 0, timings: {}, connection: {},
      error: 'pre-request script failed: ReferenceError: undefinedFn is not defined',
      preRequestResult: {
        tests: [],
        logs: ['старт', '[warn] предупреждение', '[error] ошибка в логике', '[warn] pm.sendRequest POST https://httpbin.org/status/415 → 415 Unsupported Media Type · 310 ms', '[error] pm.sendRequest GET https://127.0.0.1:1 failed: connection refused'],
        error: 'ReferenceError: undefinedFn is not defined',
      },
      testResult: { tests: [], logs: [] },
    });
  });
  await page.getByLabel('New unsaved request').click();
  await page.getByLabel('Request URL').fill('https://httpbin.org/get');
  await page.getByRole('button', { name: 'Send', exact: true }).click();

  await expect(page.getByText('Could not send request')).toBeVisible();
  const output = page.getByLabel('Script output');
  await expect(output).toContainText('ReferenceError: undefinedFn is not defined');
  const rows = output.locator('.script-log-row');
  expect(await rows.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-level')))).toEqual(['log', 'warn', 'error', 'warn', 'error']);
  await expect(rows.nth(3)).toContainText('415 Unsupported Media Type');
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-script-output-on-send-error.png'), animations: 'disabled' });
  await rows.nth(4).scrollIntoViewIfNeeded();
  await expect(rows.nth(4)).toBeInViewport();
  await expect(page.locator('.response-placeholder.error')).toHaveCSS('overflow-y', 'auto');
});

test('collapses long script log lines and reports dropped ones', async ({ page }) => {
  await installKurloBridge(page, '', 'browser/e2e', false);
  await page.goto('/');
  await page.evaluate(() => {
    const big = JSON.stringify(Array.from({ length: 3000 }, (_, id) => ({ id, name: `item-${id}`, tags: ['a', 'b', 'c'] })));
    const pretty = JSON.stringify({ user: { id: 42, roles: ['admin', 'dev'], profile: { city: 'Riga', zip: '1010', phone: '+371' } }, ok: true }, null, 2);
    (window as E2EWindow).go.api.App.SendRequest = async () => ({
      statusCode: 200, status: '200 OK', headers: [], body: '{}', duration: 12, size: 2,
      preRequestResult: {
        tests: [],
        logs: ['short line', `большой JSON: ${big}`, pretty, '[warn] 50 more log lines were not shown: a script keeps its first 200 log lines'],
      },
      testResult: { tests: [], logs: [] },
    });
  });
  await page.getByLabel('New unsaved request').click();
  await page.getByLabel('Request URL').fill('https://api.kurlo.test/me');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.locator('.tab-script').click();

  const rows = page.locator('.script-log-row');
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0).getByRole('button')).toHaveCount(0);
  const bigRow = rows.nth(1);
  const toggle = bigRow.getByRole('button', { name: /^Show all · / });
  await expect(toggle).toBeVisible();
  expect((await bigRow.locator('.log-msg').textContent())!.length).toBeLessThan(700);
  await expect(rows.nth(2).getByRole('button', { name: /^Show all/ })).toBeVisible();
  await expect(rows.nth(2).locator('.log-msg')).toContainText('"roles": [');
  await expect(rows.nth(3)).toHaveAttribute('data-level', 'warn');
  await expect(rows.nth(3)).toContainText('50 more log lines were not shown');
  await page.setViewportSize({ width: 1280, height: 1200 });
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-script-log-collapsed.png'), animations: 'disabled' });

  await toggle.click();
  expect((await bigRow.locator('.log-msg').textContent())!.length).toBeGreaterThan(100000);
  await expect(bigRow.getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true');
  await bigRow.getByRole('button', { name: 'Show less' }).click();
  expect((await bigRow.locator('.log-msg').textContent())!.length).toBeLessThan(700);
});

test('formats structured plain-text responses and lets the user choose the format', async ({ page }) => {
  await installKurloBridge(page);
  await page.goto('/');
  await page.evaluate(() => {
    const bodies: Record<string, { type: string; body: string }> = {
      json: { type: 'text/plain; charset=utf-8', body: '{"id":42,"roles":["admin","dev"]}' },
      xml: { type: '', body: '<order id="7"><item sku="A1"/></order>' },
      text: { type: 'text/plain', body: 'OK: 3 jobs queued' },
    };
    (window as E2EWindow).go.api.App.SendRequest = async (req: { url: string }) => {
      const picked = bodies[req.url.split('/').pop() ?? 'text'];
      return {
        statusCode: 200, status: '200 OK', headers: picked.type ? [{ key: 'Content-Type', value: picked.type }] : [], body: picked.body, duration: 4, size: picked.body.length,
        preRequestResult: { tests: [], logs: [] }, testResult: { tests: [], logs: [] },
      };
    };
  });
  await page.getByLabel('New unsaved request').click();
  await chooseRequestType(page, 'HTTP Request');
  const url = page.getByLabel('Request URL');
  const send = page.getByRole('button', { name: 'Send', exact: true });
  const viewer = page.getByRole('textbox', { name: 'Response body', exact: true });
  const format = page.getByRole('button', { name: /^Response format:/ });

  await url.fill('https://api.kurlo.test/json');
  await send.click();
  await expect(format).toHaveAccessibleName('Response format: Auto · JSON');
  await expect(viewer.locator('.response-line')).toHaveCount(7);
  await expect(viewer.locator('.jk').first()).toHaveText('"id":');
  await expect(page.getByRole('button', { name: 'Filter response' })).toBeVisible();

  await format.click();
  await page.getByRole('option', { name: 'Text', exact: true }).click();
  await expect(format).toHaveAccessibleName('Response format: Text');
  await expect(viewer.locator('.response-line')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Filter response' })).toHaveCount(0);

  await format.click();
  await page.getByRole('option', { name: 'Auto · JSON' }).click();
  await expect(viewer.locator('.response-line')).toHaveCount(7);

  await url.fill('https://api.kurlo.test/xml');
  await send.click();
  await expect(format).toHaveAccessibleName('Response format: Auto · XML');
  await expect(viewer.locator('.response-line')).toHaveCount(3);

  await url.fill('https://api.kurlo.test/text');
  await send.click();
  await expect(format).toHaveAccessibleName('Response format: Auto · Text');
  await format.click();
  await page.getByRole('option', { name: 'JSON', exact: true }).click();
  await expect(page.locator('.response-format-fallback')).toHaveText('This response is not valid JSON, so it is shown as text.');
  await expect(viewer).toContainText('OK: 3 jobs queued');
});

async function sendBody(page: Page, body: string) {
  await page.evaluate(text => {
    (window as E2EWindow).go.api.App.SendRequest = async () => ({
      statusCode: 200, status: '200 OK', headers: [{ key: 'Content-Type', value: 'application/json' }], body: text, duration: 4, size: text.length,
      preRequestResult: { tests: [], logs: [] }, testResult: { tests: [], logs: [] },
    });
  }, body);
  await page.getByLabel('New unsaved request').click();
  await chooseRequestType(page, 'HTTP Request');
  await page.getByLabel('Request URL').fill('https://api.kurlo.test/body');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText('200 OK')).toBeVisible();
  return page.getByRole('textbox', { name: 'Response body', exact: true });
}

test('folds a block that holds a search match while the search has text', async ({ page }) => {
  await installKurloBridge(page);
  await page.goto('/');
  const viewer = await sendBody(page, JSON.stringify({ id: 7, customer: { name: 'Ada', address: { city: 'London' } }, items: [{ sku: 'A1' }] }));
  await expect(viewer.locator('.response-line')).toHaveCount(14);

  await page.getByRole('button', { name: 'Search response', exact: true }).click();
  await page.getByLabel('Search response body').fill('London');
  await expect(viewer.locator('.rsp-search-current')).toHaveText('London');

  await viewer.getByRole('button', { name: 'Fold lines 3–8' }).click();
  await expect(viewer.getByRole('button', { name: 'Unfold lines 3–8' })).toBeVisible();
  await expect(viewer.locator('.response-line')).toHaveCount(9);

  await page.getByLabel('Search response body').press('Enter');
  await expect(viewer.locator('.rsp-search-current')).toHaveText('London');
  await expect(viewer.locator('.response-line')).toHaveCount(14);

  await page.getByRole('button', { name: 'Search response', exact: true }).click();
  await expect(page.getByLabel('Search response body')).toHaveCount(0);
  await viewer.getByRole('button', { name: 'Fold lines 3–8' }).click();
  await expect(viewer.locator('.response-line')).toHaveCount(9);
  await viewer.getByRole('button', { name: 'Fold lines 1–14' }).click();
  await expect(viewer.locator('.response-line')).toHaveCount(1);
});

test('opens the response search with Ctrl+F when the response has focus', async ({ page }) => {
  await installKurloBridge(page, '', 'browser/e2e', false);
  await page.goto('/');
  const viewer = await sendBody(page, JSON.stringify({ id: 7, name: 'Ada' }));
  await viewer.click();
  await page.keyboard.press('Control+f');
  const input = page.getByLabel('Search response body');
  await expect(input).toBeFocused();
  await input.fill('Ada');
  await viewer.click();
  await page.keyboard.press('Control+f');
  await expect(input).toBeFocused();
  expect(await input.evaluate(node => [(node as HTMLInputElement).selectionStart, (node as HTMLInputElement).selectionEnd])).toEqual([0, 3]);

  await page.getByLabel('Request URL').click();
  await page.keyboard.press('Escape');
  await page.locator('.request-editor').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+f');
  await expect(input).not.toBeFocused();
});

test('scrolls a long response with the middle mouse button', async ({ page }, testInfo) => {
  await installKurloBridge(page);
  await page.goto('/');
  const viewer = await sendBody(page, JSON.stringify({ items: Array.from({ length: 3000 }, (_, index) => ({ id: index, title: `row-${index}` })) }));
  const box = (await viewer.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 3;
  const top = () => viewer.evaluate(node => node.scrollTop);

  await page.mouse.move(x, y);
  await page.mouse.down({ button: 'middle' });
  await expect(page.locator('.middle-autoscroll-anchor')).toBeVisible();
  await page.mouse.move(x, y + 140, { steps: 4 });
  await expect.poll(top).toBeGreaterThan(1200);
  await reviewShot(page, { path: join(tmpdir(), `kurlo-middle-autoscroll-${testInfo.project.name}.png`) });
  await page.mouse.up({ button: 'middle' });
  await expect(page.locator('.middle-autoscroll-anchor')).toHaveCount(0);
  const stopped = await top();
  await page.waitForTimeout(200);
  expect(await top()).toBe(stopped);
  await expect.poll(async () => Number(await viewer.locator('.response-line').first().getAttribute('data-line-number'))).toBeGreaterThan(10);

  await page.mouse.move(x, y);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.up({ button: 'middle' });
  await expect(page.locator('.middle-autoscroll-anchor')).toBeVisible();
  await page.mouse.move(x, y - 140, { steps: 4 });
  await expect.poll(top).toBeLessThan(stopped - 200);
  await page.mouse.click(x, y - 140);
  await expect(page.locator('.middle-autoscroll-anchor')).toHaveCount(0);
  const after = await top();
  await page.waitForTimeout(200);
  expect(await top()).toBe(after);
});

test('folds JSON and XML response blocks', async ({ page }) => {
  await installKurloBridge(page);
  await page.goto('/');
  const order = JSON.stringify({ id: 7, customer: { name: 'Ada', address: { city: 'London' } }, items: [{ sku: 'A1' }, { sku: 'B2' }] });
  const big = JSON.stringify({ resources: Array.from({ length: 400 }, (_, index) => ({ id: index, title: `needle-${index}` })) });
  await page.evaluate(({ order, big }) => {
    const bodies: Record<string, { type: string; body: string }> = {
      order: { type: 'application/json', body: order },
      xml: { type: 'text/plain', body: '<order><customer><name>Ada</name></customer><total>19.90</total></order>' },
      big: { type: 'application/json', body: big },
    };
    (window as E2EWindow).go.api.App.SendRequest = async (req: { url: string }) => {
      const picked = bodies[req.url.split('/').pop() ?? 'order'];
      return {
        statusCode: 200, status: '200 OK', headers: [{ key: 'Content-Type', value: picked.type }], body: picked.body, duration: 4, size: picked.body.length,
        preRequestResult: { tests: [], logs: [] }, testResult: { tests: [], logs: [] },
      };
    };
  }, { order, big });
  await page.getByLabel('New unsaved request').click();
  await chooseRequestType(page, 'HTTP Request');
  const url = page.getByLabel('Request URL');
  const send = page.getByRole('button', { name: 'Send', exact: true });
  const viewer = page.getByRole('textbox', { name: 'Response body', exact: true });
  const lineNumbers = () => viewer.locator('.response-line').evaluateAll(rows => rows.map(row => Number((row as HTMLElement).dataset.lineNumber)));

  await url.fill('https://api.kurlo.test/order');
  await send.click();
  await expect(viewer.locator('.response-line')).toHaveCount(17);

  await viewer.getByRole('button', { name: 'Fold lines 3–8' }).click();
  expect(await lineNumbers()).toEqual([1, 2, 3, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
  await expect(viewer.locator('.response-line[data-line-number="3"]')).toContainText('"customer": {⋯},');
  await expect(viewer.getByRole('button', { name: 'Unfold lines 3–8' })).toHaveAttribute('aria-expanded', 'false');

  await viewer.locator('.rsp-fold-placeholder').click();
  await expect(viewer.locator('.response-line')).toHaveCount(17);

  await chooseResponseAction(page, 'Fold all');
  expect(await lineNumbers()).toEqual([1, 2, 3, 9, 17]);
  await expect(viewer.locator('.response-line[data-line-number="9"]')).toContainText('"items": [⋯ 2 items]');
  await chooseResponseAction(page, 'Unfold all');
  await expect(viewer.locator('.response-line')).toHaveCount(17);

  await url.fill('https://api.kurlo.test/xml');
  await send.click();
  await expect(viewer.locator('.response-line')).toHaveCount(6);
  await viewer.getByRole('button', { name: 'Fold lines 2–4' }).click();
  await expect(viewer.locator('.response-line[data-line-number="2"]')).toContainText('<customer>⋯</customer>');

  await url.fill('https://api.kurlo.test/big');
  await send.click();
  await expect(viewer).toHaveAttribute('data-virtualized', 'true');
  await chooseResponseAction(page, 'Fold all');
  expect(await lineNumbers()).toEqual([1, 2, 1604]);
  await expect(viewer.locator('.rsp-fold-placeholder')).toHaveText('⋯ 400 items');
  await page.getByRole('button', { name: 'Search response' }).click();
  await page.getByLabel('Search response body').fill('needle-250');
  await expect(viewer.locator('.rsp-search-current')).toHaveText('needle-250');
  await expect(viewer.locator('.response-line[data-line-number="1005"]')).toBeVisible();
});

test('folds the focused response with the sidebar shortcuts and from the command palette', async ({ page }) => {
  await installKurloBridge(page, '', 'browser/e2e', false);
  await page.goto('/');
  const viewer = await sendBody(page, JSON.stringify({ id: 7, customer: { name: 'Ada', address: { city: 'London' } }, items: [{ sku: 'A1' }] }));
  const lines = viewer.locator('.response-line');
  const collection = page.locator('.sidebar').getByRole('button', { name: 'Add request' });
  await expect(lines).toHaveCount(14);
  await expect(collection).toBeVisible();

  await viewer.click();
  await page.keyboard.press('Alt+ArrowLeft');
  await expect(lines).toHaveCount(5);
  await page.keyboard.press('Alt+ArrowLeft');
  await expect(lines).toHaveCount(5);
  await expect(collection).toBeVisible();
  await page.keyboard.press('Alt+ArrowRight');
  await expect(lines).toHaveCount(14);

  await page.locator('.request-editor').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Alt+ArrowLeft');
  await expect(collection).toHaveCount(0);
  await expect(lines).toHaveCount(14);

  const palette = page.getByRole('dialog', { name: 'Search requests, chats and commands' });
  for (const [command, count] of [['Fold all in response', 5], ['Unfold all in response', 14]] as const) {
    await page.keyboard.press('Control+k');
    await palette.getByRole('combobox').fill(`>${command}`);
    await expect(palette.getByRole('option').first()).toContainText(command);
    await palette.getByRole('combobox').press('Enter');
    await expect(lines).toHaveCount(count);
  }

  await sendBody(page, '7');
  await page.keyboard.press('Control+k');
  await palette.getByRole('combobox').fill('>response');
  await expect(palette.getByRole('option').first()).toBeVisible();
  await expect(palette.getByRole('option', { name: /fold all in response/i })).toHaveCount(0);
});

test('explains the status and size, lists cookies and wraps lines on request', async ({ page }) => {
  await installKurloBridge(page);
  await page.goto('/');
  const body = JSON.stringify({ token: 'x'.repeat(400), note: 'short' }, null, 2);
  await page.evaluate((body) => {
    (window as E2EWindow).go.api.App.SendRequest = async () => ({
      statusCode: 404, status: '404 Not Found',
      headers: [
        { key: 'Content-Encoding', value: 'gzip' },
        { key: 'Content-Type', value: 'application/json' },
        { key: 'Set-Cookie', value: 'session=abc123; Path=/; HttpOnly; Secure; SameSite=Lax' },
        { key: 'Set-Cookie', value: 'theme=dark; Domain=.kurlo.test; Expires=Wed, 01 Jan 2020 00:00:00 GMT' },
      ],
      body, duration: 9, size: body.length, headersSize: 210, encodedBodySize: 120,
      preRequestResult: { tests: [], logs: [] }, testResult: { tests: [], logs: [] },
    });
  }, body);
  await page.getByLabel('New unsaved request').click();
  await chooseRequestType(page, 'HTTP Request');
  await page.getByLabel('Request URL').fill('https://api.kurlo.test/missing');
  await page.getByRole('button', { name: 'Send', exact: true }).click();

  const status = page.locator('#response-status-info');
  await page.locator('.response-status-bar .status-badge').hover();
  await expect(status).toBeVisible();
  await expect(status).toContainText('Not Found');
  await expect(status).toContainText('hide a private resource');
  const statusBox = (await status.boundingBox())!;
  const panelBox = (await page.locator('.response-status-bar').boundingBox())!;
  expect(statusBox.y + statusBox.height).toBeGreaterThan(panelBox.y + panelBox.height);

  await page.locator('.response-status-bar .status-meta').hover();
  const size = page.locator('#response-size-info');
  await expect(size).toBeVisible();
  await expect(size.locator('.resp-size-row')).toHaveText(['Headers210 B', 'Body (gzip)120 B', `Body (uncompressed)${body.length} B`]);
  await expect(size.locator('.resp-size-head')).toHaveText('Response size330 B');

  await page.locator('.response-time-trigger').hover();
  await expect(page.locator('.response-time-popover')).toBeVisible();

  await page.mouse.move(5, 5);
  await page.getByRole('tab', { name: 'Cookies 2' }).click();
  const rows = page.locator('.response-cookies-table tbody tr');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('session');
  await expect(rows.nth(0)).toContainText('Host only');
  await expect(rows.nth(0)).toContainText('HttpOnly');
  await expect(rows.nth(0)).toContainText('SameSite=Lax');
  await expect(rows.nth(1)).toContainText('kurlo.test');
  await expect(rows.nth(1).locator('.cookie-expired')).toHaveText('Expired');

  await page.locator('.response-mini-tabs').getByRole('tab', { name: 'Body', exact: true }).click();
  const tokenLine = page.locator('.response-line[data-line-number="2"]');
  const wrapped = (await tokenLine.boundingBox())!.height;
  expect(wrapped).toBeGreaterThan(40);
  const actions = page.getByRole('button', { name: 'More response actions' });
  const wrap = page.getByRole('menuitemcheckbox', { name: 'Wrap lines' });
  await actions.click();
  await expect(wrap).toHaveAttribute('aria-checked', 'true');
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-response-more.png'), animations: 'disabled' });
  await page.keyboard.press('End');
  await expect(wrap).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(wrap).toHaveCount(0);
  await expect(actions).toBeFocused();
  await actions.click();
  await expect(wrap).toHaveAttribute('aria-checked', 'false');
  await page.keyboard.press('Escape');
  expect((await tokenLine.boundingBox())!.height).toBeLessThan(30);
  expect(await page.evaluate(() => localStorage.getItem('kurlo.responseWrap.v1'))).toBe('false');
});

async function sendMockedResponse(page: Page, body: string, scripts: { tests?: Array<{ name: string; passed: boolean; error?: string }>; logs?: string[] } = {}) {
  await installKurloBridge(page);
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('Clipboard is not available')) } }));
  await page.goto('/');
  await page.evaluate(({ body, scripts }) => {
    (window as E2EWindow).go.api.App.SendRequest = async () => ({
      statusCode: 200, status: '200 OK',
      headers: [{ key: 'Content-Type', value: 'application/json' }],
      body, duration: 9, size: body.length,
      preRequestResult: { tests: [], logs: [] },
      testResult: { tests: scripts.tests ?? [], logs: scripts.logs ?? [] },
    });
  }, { body, scripts });
  await page.getByLabel('New unsaved request').click();
  await chooseRequestType(page, 'HTTP Request');
  await page.getByLabel('Request URL').fill('https://api.kurlo.test/people');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText('200 OK')).toBeVisible();
}

test('keeps the response below the editor when zooming, resizing and opening Performance', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 820 });
  await sendMockedResponse(page, '{"order":42}');
  const editor = page.locator('.request-editor');
  const divider = page.getByRole('button', { name: 'Resize panels' });
  const toggle = page.getByRole('button', { name: 'Toggle performance dock' });
  const height = () => editor.evaluate(element => element.clientHeight);
  const checkResponse = async () => {
    await expectUnobstructed(page.locator('.response-area .status-badge'));
    await expectUnobstructed(page.locator('.response-line-code').first());
  };
  await divider.press('ArrowDown');
  const preferred = await height();
  await toggle.click();
  await expect(page.getByRole('region', { name: 'Performance dock' })).toBeVisible();
  await checkResponse();
  await toggle.click();
  await expect.poll(height).toBe(preferred);
  await page.setViewportSize({ width: 1120, height: 680 });
  await zoomToMaximum(page);
  await checkResponse();
  const limited = await height();
  await divider.press('ArrowUp');
  await expect.poll(height).toBeLessThan(limited);
  const box = (await divider.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, 650, { steps: 4 });
  await page.mouse.up();
  await expect.poll(height).toBe(limited);
  await checkResponse();
  await page.getByRole('button', { name: 'Search response', exact: true }).click();
  await page.getByLabel('Search response body').fill('order');
  const match = page.locator('.rsp-search-current');
  await expectUnobstructed(match);
  await page.getByRole('button', { name: 'Filter response' }).click();
  await expectUnobstructed(match);
  await page.getByRole('button', { name: 'Close filter' }).click();
  await toggle.click();
  await expect(page.getByRole('region', { name: 'Performance dock' })).toBeVisible();
  await expect.poll(() => page.locator('.request-pane').evaluate(pane => pane.scrollHeight > pane.clientHeight)).toBe(true);
  await page.locator('.request-composer').hover({ position: { x: 12, y: 12 } });
  await page.mouse.wheel(0, 900);
  await expectUnobstructed(match);
  await toggle.click();
  await expectUnobstructed(match);
});

test('keeps a visible match in view when the response shrinks without undoing manual scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 820 });
  await sendMockedResponse(page, JSON.stringify({ order: 42, items: Array.from({ length: 150 }, (_, i) => i) }));
  const toggle = page.getByRole('button', { name: 'Toggle performance dock' });
  const viewer = page.getByRole('textbox', { name: 'Response body', exact: true });
  const search = page.getByLabel('Search response body');
  await page.getByRole('button', { name: 'Search response', exact: true }).click();
  await search.fill('order');
  await toggle.click();
  await expect(page.getByRole('region', { name: 'Performance dock' })).toBeVisible();
  await expectUnobstructed(page.locator('.rsp-search-current'));
  await toggle.click();
  await search.press('Escape');
  await expect(search).toBeHidden();
  await viewer.evaluate(node => { node.scrollTop = 1000; });
  await toggle.click();
  await expect(page.getByRole('region', { name: 'Performance dock' })).toBeVisible();
  await expect.poll(() => viewer.evaluate(node => node.clientHeight)).toBeLessThan(100);
  expect(await viewer.evaluate(node => node.scrollTop)).toBe(1000);
});

test('keeps the first response match visible below the search field in both layouts', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 680 });
  await sendMockedResponse(page, '"Order processing complete"');
  await page.getByRole('button', { name: 'Show the response beside the request' }).click();
  await page.getByRole('button', { name: 'Search response', exact: true }).click();
  const search = page.getByLabel('Search response body');
  const match = page.locator('.rsp-search-current');
  await search.fill('processing');
  await expect(match).toHaveText('processing');
  await expectUnobstructed(match);
  await page.getByRole('button', { name: 'Show the response below the request' }).click();
  await expectUnobstructed(match);
  await search.press('Escape');
  await expect(search).toBeHidden();
  await expectUnobstructed(page.locator('.response-line-code').first());
});

test('response icon tooltips include local search keys', async ({ page }) => {
  await sendMockedResponse(page, '{"order":42}');
  const tip = page.locator('.icon-tooltip');
  const search = page.getByRole('button', { name: 'Search response', exact: true });
  await search.hover();
  await expect(tip.locator('.keycaps')).toHaveAttribute('aria-label', /F$/);
  await search.click();
  await page.getByLabel('Search response body').fill('order');
  await page.getByRole('button', { name: 'Match case', exact: true }).hover();
  await expect(tip.locator('.keycaps')).toHaveAttribute('aria-label', /C$/);
  await page.getByRole('button', { name: 'Previous match', exact: true }).hover();
  await expect(tip).toContainText('Previous match');
  await expect(tip.locator('kbd')).toHaveCount(2);
});

test('searches a long response by case, whole word and regex without moving the app', async ({ page }, testInfo) => {
  const people = Array.from({ length: 900 }, (_, index) => ({ id: index, name: index % 3 ? `Ivan ${index}` : `иван_${index}`, title: index === 777 ? 'IVAN the Great' : 'member' }));
  await page.addInitScript(() => {
    const original = Element.prototype.scrollIntoView;
    (window as unknown as { searchScrolls: number }).searchScrolls = 0;
    Element.prototype.scrollIntoView = function (this: Element, ...args: Parameters<Element['scrollIntoView']>) {
      if (this.classList.contains('rsp-search-hit')) (window as unknown as { searchScrolls: number }).searchScrolls += 1;
      return original.apply(this, args);
    };
  });
  await sendMockedResponse(page, JSON.stringify(people));
  const viewer = page.getByRole('textbox', { name: 'Response body', exact: true });
  const shellBox = await page.locator('.response-status-bar').boundingBox();

  await page.getByRole('button', { name: 'Search response', exact: true }).click();
  const search = page.getByLabel('Search response body');
  const count = page.locator('.response-search-count');
  await search.fill('Great');
  await expect(count).toHaveText('1/1');
  await expect(viewer.locator('.rsp-search-current')).toHaveText('Great');
  const shifted = await page.evaluate(() => {
    const viewerNode = document.querySelector('.response-body-viewer');
    const moved: string[] = [];
    for (let node = viewerNode?.parentElement; node; node = node.parentElement) {
      if (node.scrollTop || node.scrollLeft) moved.push(`${node.tagName}.${node.className}`);
    }
    if (document.scrollingElement?.scrollTop || document.scrollingElement?.scrollLeft) moved.push('document');
    return moved;
  });
  expect(shifted).toEqual([]);
  await search.press('Enter');
  expect(await page.evaluate(() => (window as unknown as { searchScrolls: number }).searchScrolls)).toBe(0);
  expect(await page.locator('.response-status-bar').boundingBox()).toEqual(shellBox);

  await search.fill('ivan');
  await expect(count).toHaveText('1/601');
  await page.getByRole('button', { name: 'Match case', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Match case', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(count).toHaveText('0/0');
  await search.fill('иван');
  await expect(count).toHaveText('1/300');
  await page.getByRole('button', { name: 'Match whole word', exact: true }).click();
  await expect(count).toHaveText('0/0');
  await page.getByRole('button', { name: 'Match whole word', exact: true }).click();
  await page.getByRole('button', { name: 'Match case', exact: true }).click();

  await search.fill('IVAN \\d+');
  await expect(count).toHaveText('0/0');
  await search.press('Alt+R');
  await expect(page.getByRole('button', { name: 'Use regular expression', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(count).toHaveText('1/600');
  await expect(viewer.locator('.rsp-search-current')).toHaveText('Ivan 1');
  await search.fill('Ivan (');
  await expect(page.locator('.response-search-box')).toHaveClass(/invalid/);
  await expect(count).toHaveText('0/0');
  await search.fill('"title": "[A-Z]{4} ');
  await expect(count).toHaveText('1/1');
  await reviewShot(page, { path: join(tmpdir(), `kurlo-response-search-options-${testInfo.project.name}.png`), animations: 'disabled' });
});

test('copies a JSON response with escaped Cyrillic as readable text', async ({ page }) => {
  const body = '{"name":"\\u0418\\u0432\\u0430\\u043d","quote":"\\u0022","path":"C:\\\\u0418"}';
  await sendMockedResponse(page, body);
  await page.getByRole('button', { name: 'Copy response', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.clipboard)).toBe('{"name":"Иван","quote":"\\u0022","path":"C:\\\\u0418"}');
});

test('filters, copies, selects and wheel-scrolls script output', async ({ page }, testInfo) => {
  const tests = Array.from({ length: 60 }, (_, index) => ({ name: `Item ${index} has a price`, passed: index !== 7, ...(index === 7 ? { error: 'expected 0 to be above 0' } : {}) }));
  await sendMockedResponse(page, '{"ok":true}', { tests, logs: ['price total: 1200', '[warn] cache is stale'] });
  await page.locator('.tab-script').click();
  const panel = page.locator('#response-panel-scripts');
  await expect(panel.locator('.test-row')).toHaveCount(60);

  const row = panel.locator('.test-row').first();
  const rowBox = (await row.boundingBox())!;
  expect(await page.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest('.test-row')), { x: rowBox.x + 40, y: rowBox.y + rowBox.height / 2 })).toBe(true);
  await page.mouse.move(rowBox.x + 40, rowBox.y + rowBox.height / 2);
  await page.mouse.wheel(0, 500);
  await expect.poll(() => panel.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  expect(await panel.locator('.test-name').first().evaluate(element => getComputedStyle(element).userSelect)).toBe('text');
  await panel.evaluate(element => { element.scrollTop = 0; });

  const filter = page.getByLabel('Filter tests and logs');
  await filter.fill('item 7 ');
  await expect(panel.locator('.test-row')).toHaveCount(1);
  await expect(panel.locator('.test-row')).toContainText('expected 0 to be above 0');
  await expect(panel.locator('.script-log-row')).toHaveCount(0);
  await reviewShot(page, { path: join(tmpdir(), `kurlo-script-output-filter-${testInfo.project.name}.png`), animations: 'disabled' });
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__kurloE2E.clipboard)).toBe('Tests\nFAIL Item 7 has a price — expected 0 to be above 0');

  await filter.fill('stale');
  await expect(panel.locator('.test-row')).toHaveCount(0);
  await expect(panel.locator('.script-log-row')).toHaveCount(1);
  await filter.fill('nothing like this');
  await expect(panel.getByText('Nothing matches')).toBeVisible();
  await filter.press('Escape');
  await expect(panel.locator('.test-row')).toHaveCount(60);
});

test('F3 and Ctrl+G step through response matches from the search field and the body', async ({ page }) => {
  await installKurloBridge(page);
  await page.goto('/');
  const viewer = await sendBody(page, JSON.stringify({ items: [{ city: 'London' }, { city: 'Paris' }, { city: 'London' }, { city: 'London' }] }));
  const search = page.getByLabel('Search response body');
  const count = page.locator('.response-search-count');

  await viewer.click();
  await page.keyboard.press('F3');
  await expect(search).toBeFocused();
  await search.fill('London');
  await expect(count).toHaveText('1/3');
  await search.press('F3');
  await expect(count).toHaveText('2/3');
  await search.press('Shift+F3');
  await expect(count).toHaveText('1/3');
  await search.press('Control+g');
  await expect(count).toHaveText('2/3');
  await search.press('Control+Shift+g');
  await expect(count).toHaveText('1/3');

  await viewer.click();
  await page.keyboard.press('F3');
  await expect(count).toHaveText('2/3');
  await page.keyboard.press('F3');
  await expect(count).toHaveText('3/3');
  await page.keyboard.press('F3');
  await expect(count).toHaveText('1/3');
  await page.keyboard.press('Shift+F3');
  await expect(count).toHaveText('3/3');
  await expect(viewer.locator('.rsp-search-current')).toHaveText('London');
});

test('the code font and its size apply to the response body, plain and virtualized', async ({ page }) => {
  await installKurloBridge(page);
  await page.addInitScript(() => localStorage.setItem('kurlo.codeFont.v1', JSON.stringify({ family: 'Courier New', size: 16 })));
  await page.goto('/');
  const viewer = await sendBody(page, JSON.stringify({ id: 7, name: 'Ada' }));
  const font = await viewer.evaluate(node => ({ family: getComputedStyle(node).fontFamily.replace(/"/g, ''), size: getComputedStyle(node).fontSize }));
  expect(font.family.startsWith('Courier New,')).toBe(true);
  expect(font.size).toBe('16px');
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-response-code-font.png') });

  const large = JSON.stringify({ rows: Array.from({ length: 6000 }, (_, index) => ({ id: index, name: `row-${index}` })) });
  await page.evaluate(text => {
    (window as E2EWindow).go.api.App.SendRequest = async () => ({
      statusCode: 200, status: '200 OK', headers: [{ key: 'Content-Type', value: 'application/json' }], body: text, duration: 4, size: text.length,
      preRequestResult: { tests: [], logs: [] }, testResult: { tests: [], logs: [] },
    });
  }, large);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(viewer).toHaveAttribute('data-virtualized', 'true');
  const lines = viewer.locator('.response-virtual-code .response-line');
  const heights = await lines.evaluateAll(nodes => nodes.slice(0, 20).map(node => node.getBoundingClientRect().height));
  for (const height of heights) expect(height).toBeCloseTo(16 * 5 / 3, 1);
  const numbers = viewer.locator('.response-gutter .response-line-no');
  const offsets = await viewer.evaluate(node => {
    const code = node.querySelectorAll('.response-virtual-code .response-line');
    const gutter = node.querySelectorAll('.response-gutter .response-line-no');
    return [10, 19].map(index => Math.abs(code[index].getBoundingClientRect().top - gutter[index].getBoundingClientRect().top));
  });
  expect(Math.max(...offsets)).toBeLessThan(1);
  await expect(numbers.first()).toBeVisible();
  await page.screenshot({ path: join(tmpdir(), 'kurlo-response-code-font-virtualized.png'), animations: 'disabled' });
});

test('preserves script results filter and scroll position across response tabs and requests', async ({ page }) => {
  const firstTests = [
    ...Array.from({ length: 50 }, (_, index) => ({ name: `Alpha check ${index}`, passed: true })),
    ...Array.from({ length: 10 }, (_, index) => ({ name: `Noise check ${index}`, passed: true })),
  ];
  const secondTests = [
    ...Array.from({ length: 50 }, (_, index) => ({ name: `Beta check ${index}`, passed: true })),
    ...Array.from({ length: 10 }, (_, index) => ({ name: `Other check ${index}`, passed: true })),
  ];

  await sendMockedResponse(page, '{"req":1}', { tests: firstTests, logs: [] });
  await page.locator('.tab-script').click();
  const panel = page.locator('#response-panel-scripts');
  const filter = page.getByLabel('Filter tests and logs');
  await expect(panel.locator('.test-row')).toHaveCount(60);

  await filter.fill('Alpha');
  await expect(panel.locator('.test-row')).toHaveCount(50);
  await panel.evaluate(element => {
    element.scrollTop = 260;
    element.dispatchEvent(new Event('scroll'));
  });
  const firstScrollTop = await panel.evaluate(element => element.scrollTop);
  expect(firstScrollTop).toBeGreaterThan(200);

  await page.locator('[aria-controls="response-panel-body"]').click();
  await expect(panel).toHaveCount(0);
  await page.locator('.tab-script').click();
  await expect(filter).toHaveValue('Alpha');
  await expect(panel.locator('.test-row')).toHaveCount(50);
  await expect.poll(() => panel.evaluate(element => element.scrollTop)).toBe(firstScrollTop);

  await page.getByLabel('New unsaved request').click();
  await chooseRequestType(page, 'HTTP Request');
  await page.getByLabel('Request URL').fill('https://api.kurlo.test/second-tests');
  await page.evaluate(tests => {
    (window as E2EWindow).go.api.App.SendRequest = async () => ({
      statusCode: 200,
      status: '200 OK',
      headers: [{ key: 'Content-Type', value: 'application/json' }],
      body: '{"req":2}',
      duration: 5,
      size: 9,
      preRequestResult: { tests: [], logs: [] },
      testResult: { tests, logs: [] },
    });
  }, secondTests);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText('200 OK')).toBeVisible();
  await page.locator('.tab-script').click();
  await expect(filter).toHaveValue('');
  await expect(panel.locator('.test-row')).toHaveCount(60);

  await filter.fill('Beta');
  await expect(panel.locator('.test-row')).toHaveCount(50);
  await panel.evaluate(element => {
    element.scrollTop = 140;
    element.dispatchEvent(new Event('scroll'));
  });
  const secondScrollTop = await panel.evaluate(element => element.scrollTop);
  expect(secondScrollTop).toBeGreaterThan(100);

  const requestTabs = page.locator('.saved-request-tabs .saved-request-tab:not(.overview-request-tab) [role="tab"]');
  await requestTabs.nth(1).click();
  await expect(filter).toHaveValue('Alpha');
  await expect(panel.locator('.test-row')).toHaveCount(50);
  await expect.poll(() => panel.evaluate(element => element.scrollTop)).toBe(firstScrollTop);

  await requestTabs.nth(2).click();
  await expect(filter).toHaveValue('Beta');
  await expect(panel.locator('.test-row')).toHaveCount(50);
  await expect.poll(() => panel.evaluate(element => element.scrollTop)).toBe(secondScrollTop);

  await requestTabs.nth(0).click();
  await expect(panel).toHaveCount(0);
  await requestTabs.nth(1).click();
  await expect(filter).toHaveValue('Alpha');
  await expect(panel.locator('.test-row')).toHaveCount(50);
  await expect.poll(() => panel.evaluate(element => element.scrollTop)).toBe(firstScrollTop);
});

test('preserves HTTP response body scroll across tabs and isolates search and filter across requests', async ({ page }) => {
  const firstBody = JSON.stringify({ items: Array.from({ length: 80 }, (_, index) => ({ id: index, label: `alpha-${index}` })) }, null, 2);
  const secondBody = JSON.stringify({ items: Array.from({ length: 40 }, (_, index) => ({ id: index, label: `beta-${index}` })) }, null, 2);

  await sendMockedResponse(page, firstBody);
  const viewer = page.getByRole('textbox', { name: 'Response body', exact: true });
  await viewer.evaluate(element => {
    element.scrollTop = 320;
    element.dispatchEvent(new Event('scroll'));
  });
  const savedScroll = await viewer.evaluate(element => element.scrollTop);
  expect(savedScroll).toBeGreaterThan(200);

  await page.locator('[aria-controls="response-panel-headers"]').click();
  await expect(viewer).toHaveCount(0);
  await page.locator('[aria-controls="response-panel-body"]').click();
  await expect.poll(() => viewer.evaluate(element => element.scrollTop)).toBe(savedScroll);

  await page.getByRole('button', { name: 'Filter response', exact: true }).click();
  const jsonFilter = page.getByLabel('Filter response with JSONPath');
  await jsonFilter.fill('$.items[0].label');
  await jsonFilter.press('Enter');
  await expect(viewer).toContainText('alpha-0');

  await page.getByLabel('New unsaved request').click();
  await chooseRequestType(page, 'HTTP Request');
  await page.getByLabel('Request URL').fill('https://api.kurlo.test/second-body');
  await page.evaluate(body => {
    (window as E2EWindow).go.api.App.SendRequest = async () => ({
      statusCode: 200,
      status: '200 OK',
      headers: [{ key: 'Content-Type', value: 'application/json' }],
      body,
      duration: 5,
      size: body.length,
      preRequestResult: { tests: [], logs: [] },
      testResult: { tests: [], logs: [] },
    });
  }, secondBody);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText('200 OK')).toBeVisible();
  await expect(jsonFilter).toHaveCount(0);
  await expect(viewer).toContainText('beta-0');

  const requestTabs = page.locator('.saved-request-tabs .saved-request-tab:not(.overview-request-tab) [role="tab"]');
  await requestTabs.nth(1).click();
  await expect(jsonFilter).toHaveValue('$.items[0].label');
  await expect(viewer).toContainText('alpha-0');
});

test('closes the response actions with a second click and by opening the format list', async ({ page }) => {
  await sendMockedResponse(page, JSON.stringify({ total: 1 }, null, 2));
  const actions = page.getByRole('button', { name: 'More response actions' });
  const menu = page.getByRole('menu', { name: 'More response actions' });
  const formats = page.getByRole('listbox', { name: 'Response format' });
  await actions.click();
  await expect(menu).toBeVisible();
  await actions.click();
  await expect(menu).toHaveCount(0);
  await actions.click();
  await expect(menu).toBeVisible();
  await page.locator('.response-format-select .app-select-trigger').click();
  await expect(menu).toHaveCount(0);
  await expect(formats).toBeVisible();
  await actions.click();
  await expect(formats).toHaveCount(0);
  await expect(menu).toBeVisible();
});

test('keeps the failed send on screen until the next response arrives', async ({ page }) => {
  await installKurloBridge(page);
  await page.goto('/');
  await page.evaluate(() => {
    const failed = {
      statusCode: 0, status: '', headers: [], body: '', duration: 0, size: 0,
      error: 'pre-request script failed: ReferenceError: foo is not defined',
      preRequestResult: { tests: [{ name: 'ok', passed: false, error: 'boom' }], logs: [], error: 'ReferenceError: foo is not defined' },
      testResult: { tests: [], logs: [] },
    };
    const ok = {
      statusCode: 200, status: '200 OK', headers: [{ key: 'Content-Type', value: 'application/json' }],
      body: '{"total":1}', duration: 9, size: 11,
      preRequestResult: { tests: [], logs: [] }, testResult: { tests: [], logs: [] },
    };
    let sends = 0;
    (window as E2EWindow).go.api.App.SendRequest = () => {
      sends += 1;
      if (sends === 1) return Promise.resolve(failed);
      return new Promise(resolve => window.addEventListener('kurlo-e2e-respond', () => resolve(ok), { once: true }));
    };
  });
  await page.getByLabel('New unsaved request').click();
  await chooseRequestType(page, 'HTTP Request');
  await page.getByLabel('Request URL').fill('https://api.kurlo.test/thumb');
  const send = page.locator('.send-split .btn-send');
  const card = page.locator('.request-error-card');
  await send.click();
  await expect(card).toContainText('foo is not defined');
  await send.click();
  await expect(page.locator('.response-area')).toHaveAttribute('aria-busy', 'true');
  await expect(card).toContainText('foo is not defined');
  await expect(page.locator('.response-status-bar')).toHaveCount(0);
  await reviewShot(page, { path: join(tmpdir(), 'kurlo-resend-after-failure.png'), animations: 'disabled' });
  await page.evaluate(() => window.dispatchEvent(new Event('kurlo-e2e-respond')));
  await expect(page.locator('.response-status-bar')).toContainText('200');
  await expect(card).toHaveCount(0);
});
