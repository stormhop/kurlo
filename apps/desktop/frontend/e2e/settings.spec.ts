import { collectionRow } from './support/actions';
import { reviewShot } from './support/reviewShot';

import { installKurloBridge } from './support/bridge';

import { aboutScreenshotDir } from './support/config';

import { captureDocsScreenshot, waitForTransientToasts } from './support/screenshots';

import { expect, test, type Page } from '@playwright/test';

import { tmpdir } from 'node:os';

import { join } from 'node:path';

test.describe("Kurlo desktop browser E2E", () => {
  test('chooses a built-in app icon independently of the theme and restores Classic', async ({ page }) => {
    await installKurloBridge(page);
    await page.addInitScript(() => {
      const app = window.go!.api!.App!;
      app.AppIcon = async () => sessionStorage.getItem('test.appIcon') ?? 'classic';
      app.SetAppIcon = async (id) => {
        if (id === 'graphite' && sessionStorage.getItem('failIcon')) throw new Error('Write failed');
        sessionStorage.setItem('test.appIcon', id);
        return '';
      };
    });
    const open = async () => {
      await page.goto('/');
      await page.getByLabel('Settings', { exact: true }).click();
      await page.getByRole('tab', { name: 'Appearance' }).click();
    };
    await open();
    const group = page.getByRole('radiogroup', { name: 'App icon' });
    const option = (name: string) => group.getByRole('radio', { name, exact: true });
    await expect(group.getByRole('radio')).toHaveCount(6);
    await expect(option('Classic')).toBeChecked();
    await option('Classic').press('ArrowRight');
    await expect(option('Luna')).toBeChecked();
    for (const name of ['Sakura', 'Tide', 'Ember', 'Graphite']) {
      await option(name).check();
      await expect.poll(() => page.evaluate(() => sessionStorage.getItem('test.appIcon'))).toBe(name.toLowerCase());
    }
    await page.getByRole('group', { name: 'Theme mode' }).getByText('Dark').click();
    await expect(option('Graphite')).toBeChecked();
    await open();
    await expect(option('Graphite')).toBeChecked();
    await option('Classic').check();
    await page.evaluate(() => sessionStorage.setItem('failIcon', '1'));
    await option('Graphite').click();
    await expect(page.getByText('Could not save the app icon. Try again.')).toBeVisible();
    await expect(option('Classic')).toBeChecked();
    await open();
    await expect(option('Classic')).toBeChecked();
  });

  test('shows what is new after an update and skips the changelog otherwise', async ({ page }) => {
    const changelogRequests: string[] = [];
    page.on('request', request => {
      const url = decodeURIComponent(request.url());
      if (url.includes('kurlo-changelog') && !url.includes('kurlo-changelog-meta')) changelogRequests.push(url);
    });
    await installKurloBridge(page);
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('kurlo-e2e-updated')) {
        sessionStorage.setItem('kurlo-e2e-updated', '1');
        localStorage.setItem('kurlo:last-seen-version', '2.0.2');
      } else {
        localStorage.setItem('kurlo:last-seen-version', '2.0.3');
      }
      const app = (window as any).go.api.App;
      app.AppInfo = async () => ({ name: 'Kurlo', version: '2.0.3', runtime: 'browser/e2e', goVersion: 'e2e' });
    });
    await page.goto('/');

    const whatsNew = page.getByRole('dialog', { name: /What's new in Kurlo/ });
    await expect(whatsNew).toBeVisible();
    await expect(whatsNew).toContainText('2.0.3');
    expect(changelogRequests.length).toBeGreaterThan(0);

    changelogRequests.length = 0;
    await page.goto('/');
    await expect(page.getByPlaceholder('Enter request URL or paste cURL…')).toBeVisible();
    await page.waitForTimeout(500);
    await expect(whatsNew).toHaveCount(0);
    expect(changelogRequests).toEqual([]);
  });

  test('introduces Agent mode once after an update to 3.0 and marks the Agent button until it is opened', async ({ page }) => {
    await installKurloBridge(page);
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('kurlo-e2e-agent-mode')) {
        sessionStorage.setItem('kurlo-e2e-agent-mode', '1');
        localStorage.setItem('kurlo:last-seen-version', '2.6.1');
        localStorage.removeItem('kurlo:agent-seen');
      } else {
        localStorage.setItem('kurlo:last-seen-version', '3.0.0');
      }
      const app = (window as any).go.api.App;
      app.AppInfo = async () => ({ name: 'Kurlo', version: '3.0.0', runtime: 'browser/e2e', goVersion: 'e2e' });
    });
    await page.goto('/');

    const spotlight = page.getByRole('dialog', { name: 'Meet Agent mode' });
    await expect(spotlight).toBeVisible();
    await expect(spotlight).toContainText('New in Kurlo 3.0.0');
    for (const agent of ['Kurlo agent', 'Claude Code', 'Codex']) await expect(spotlight.getByRole('listitem').filter({ hasText: agent })).toBeVisible();
    await expect(page.getByRole('dialog', { name: /What's new in Kurlo/ })).toHaveCount(0);
    const newDot = page.getByRole('button', { name: 'Agent', exact: true }).locator('.activity-rail-dot-new');
    await expect(newDot).toBeVisible();
    await captureDocsScreenshot(page, 'agent-spotlight');

    await spotlight.getByRole('button', { name: 'Try Agent mode' }).click();
    await expect(spotlight).toHaveCount(0);
    await expect(page.getByRole('tab', { name: 'Agent', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(newDot).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('kurlo:agent-seen'))).toBe('1');
    expect(await page.evaluate(() => localStorage.getItem('kurlo:last-seen-version'))).toBe('3.0.0');

    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Agent', exact: true })).toBeVisible();
    await page.waitForTimeout(500);
    await expect(spotlight).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: /What's new in Kurlo/ })).toHaveCount(0);
  });

  test('opens the full release notes in the system browser', async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');

    const palette = page.getByRole('dialog', { name: 'Search requests, chats and commands' });
    await page.locator('.status-search-btn').click();
    await palette.getByRole('combobox', { name: 'Search requests, chats and commands' }).fill("> what's new");
    await palette.getByRole('combobox', { name: 'Search requests, chats and commands' }).press('Enter');
    const whatsNew = page.getByRole('dialog', { name: /What's new in Kurlo/ });
    await expect(whatsNew).toBeVisible();
    await whatsNew.getByRole('link', { name: 'Full release notes' }).click();
    await expect.poll(() => page.evaluate(() => window.__kurloE2E.calls.filter(call => call.startsWith('open:')))).toEqual([
      expect.stringMatching(/^open:https:\/\/github\.com\/stormhop\/kurlo\/releases\/tag\/v\d/),
    ]);
    await expect(page).toHaveURL(/127\.0\.0\.1/);
  });

  test('quits without writing the workspace when nothing changed since it was opened', async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Collections' })).toBeVisible();

    await page.evaluate(() => {
      window.__kurloE2E.calls.length = 0;
      window.__kurloE2E.emit('kurlo:before-quit', null);
    });

    await expect.poll(() => page.evaluate(() => window.__kurloE2E.calls)).toContain('ConfirmQuit');
    const calls = await page.evaluate(() => [...window.__kurloE2E.calls]);
    expect(calls.filter(call => call.startsWith('SaveRequestStore'))).toEqual([]);
  });

  test('offers to quit without saving when the last save fails', async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Collections' })).toBeVisible();

    await page.evaluate(() => {
      (window.__kurloE2E as unknown as { failSaves: boolean }).failSaves = true;
    });
    await collectionRow(page, 'Requests').getByLabel('Collapse collection').click();
    await page.evaluate(() => {
      window.__kurloE2E.calls.length = 0;
      window.__kurloE2E.emit('kurlo:before-quit', null);
    });

    const dialog = page.getByRole('dialog', { name: 'Quit without saving?' });
    await expect(dialog).toBeVisible();
    const callsWhileAsking = await page.evaluate(() => [...window.__kurloE2E.calls]);
    expect(callsWhileAsking[0]).toBe('AckQuit');
    expect(callsWhileAsking).not.toContain('ConfirmQuit');
    await dialog.getByRole('button', { name: 'Quit without saving' }).click();

    await expect.poll(() => page.evaluate(() => window.__kurloE2E.calls)).toContain('ConfirmQuit');
    const calls = await page.evaluate(() => window.__kurloE2E.calls);
    expect(calls).not.toContain('CancelQuit');
  });

  test('stays open when quitting without saving is declined', async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Collections' })).toBeVisible();

    await page.evaluate(() => {
      (window.__kurloE2E as unknown as { failSaves: boolean }).failSaves = true;
    });
    await collectionRow(page, 'Requests').getByLabel('Collapse collection').click();
    await page.evaluate(() => {
      window.__kurloE2E.calls.length = 0;
      window.__kurloE2E.emit('kurlo:before-quit', null);
    });

    const dialog = page.getByRole('dialog', { name: 'Quit without saving?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();

    await expect.poll(() => page.evaluate(() => window.__kurloE2E.calls)).toContain('CancelQuit');
    const calls = await page.evaluate(() => window.__kurloE2E.calls);
    expect(calls).not.toContain('ConfirmQuit');
  });
});

test.describe('Interface size', () => {
  const rootFontSize = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).fontSize);
  const sidebarWidth = (page: Page) => page.locator('aside.sidebar').evaluate(el => Math.round(el.getBoundingClientRect().width));

  test('zooms the whole interface from the keyboard and the View menu', async ({ page }) => {
    await installKurloBridge(page, '', 'browser/e2e');
    await page.goto('/');
    await expect(page.getByPlaceholder('Enter request URL or paste cURL…')).toBeVisible();
    expect(await rootFontSize(page)).toBe('16px');
    const baseSidebar = await sidebarWidth(page);
    const sendHeight = await page.getByRole('button', { name: /^Send( |$)/ }).first().evaluate(el => el.getBoundingClientRect().height);

    await page.keyboard.press('Control+=');
    await page.keyboard.press('Control+=');
    await expect.poll(() => rootFontSize(page)).toBe('20px');
    expect(await page.evaluate(() => localStorage.getItem('kurlo.uiScale.v1'))).toBe('1.25');
    await expect.poll(() => sidebarWidth(page)).toBe(Math.round(baseSidebar * 1.25));
    await expect.poll(() => page.getByRole('button', { name: /^Send( |$)/ }).first().evaluate(el => el.getBoundingClientRect().height)).toBeCloseTo(sendHeight * 1.25, 0);

    await page.keyboard.press('Control+-');
    await expect.poll(() => rootFontSize(page)).toBe('17.6px');

    await page.evaluate(() => window.__kurloE2E.emit('kurlo:zoom', 'out'));
    await page.evaluate(() => window.__kurloE2E.emit('kurlo:zoom', 'out'));
    await expect.poll(() => rootFontSize(page)).toBe('14.4px');
    expect(await page.evaluate(() => localStorage.getItem('kurlo.uiScale.v1'))).toBe('0.9');
    await page.evaluate(() => window.__kurloE2E.emit('kurlo:zoom', 'in'));
    await expect.poll(() => rootFontSize(page)).toBe('16px');
    await page.evaluate(() => window.__kurloE2E.emit('kurlo:zoom', 'in'));
    await expect.poll(() => rootFontSize(page)).toBe('17.6px');
    await page.evaluate(() => window.__kurloE2E.emit('kurlo:zoom', 'reset'));
    await expect.poll(() => rootFontSize(page)).toBe('16px');

    await page.keyboard.press('Control+=');
    await page.keyboard.press('Control+0');
    await expect.poll(() => rootFontSize(page)).toBe('16px');
    expect(await page.evaluate(() => localStorage.getItem('kurlo.uiScale.v1'))).toBeNull();
  });

  test('zooms from Appearance settings', async ({ page }, testInfo) => {
    await installKurloBridge(page, '', 'browser/e2e');
    await page.goto('/');
    await expect(page.getByPlaceholder('Enter request URL or paste cURL…')).toBeVisible();
    await page.getByLabel('Settings', { exact: true }).click();
    await page.getByRole('tab', { name: 'Appearance', exact: true }).click();
    const zoom = page.getByRole('group', { name: 'Zoom' });
    const reset = page.locator('.zoom-row').getByRole('button', { name: 'Reset' });
    await expect(zoom.locator('output')).toHaveText('100%');
    await expect(reset).toBeDisabled();

    await zoom.getByRole('button', { name: 'Zoom in' }).click();
    await expect(zoom.locator('output')).toHaveText('110%');
    await expect.poll(() => rootFontSize(page)).toBe('17.6px');
    expect(await page.evaluate(() => localStorage.getItem('kurlo.uiScale.v1'))).toBe('1.1');
    await reviewShot(page, { path: join(tmpdir(), `kurlo-settings-zoom-${testInfo.project.name}.png`), animations: 'disabled' });

    await page.keyboard.press('Control+=');
    await expect(zoom.locator('output')).toHaveText('125%');

    for (let i = 0; i < 6; i++) {
      const out = zoom.getByRole('button', { name: 'Zoom out' });
      if (await out.isDisabled()) break;
      await out.click();
    }
    await expect(zoom.locator('output')).toHaveText('80%');
    await expect(zoom.getByRole('button', { name: 'Zoom out' })).toBeDisabled();

    await reset.click();
    await expect(zoom.locator('output')).toHaveText('100%');
    await expect.poll(() => rootFontSize(page)).toBe('16px');
    expect(await page.evaluate(() => localStorage.getItem('kurlo.uiScale.v1'))).toBeNull();
  });

  test('starts at the saved size', async ({ page }) => {
    await installKurloBridge(page);
    await page.addInitScript(() => localStorage.setItem('kurlo.uiScale.v1', '1.25'));
    await page.goto('/');
    await expect(page.getByPlaceholder('Enter request URL or paste cURL…')).toBeVisible();
    expect(await rootFontSize(page)).toBe('20px');
    await expect.poll(() => sidebarWidth(page)).toBe(350);
  });
});

test.describe('Update release notes', () => {
  test('opens links in release notes in the browser', async ({ page }) => {
    await installKurloBridge(page);
    await page.addInitScript(() => {
      const app = (window as any).go.api.App;
      app.AppInfo = async () => ({ name: 'Kurlo', version: '2.2.6', runtime: 'darwin/e2e', goVersion: 'e2e', packaged: false });
      app.CheckForUpdate = async () => ({
        info: {
          version: '2.3.0',
          releaseNotes: 'Every change is listed at https://kurlo.dev/changelog/.\n\n### Added\n- **Agent mode.** See the [agent guide](https://kurlo.dev/docs/guides/agent/).',
          publishedAt: '2026-10-14T10:00:00Z',
          downloadUrl: '', assetName: '', sha256: '', signatureUrl: '', manualInstallUrl: '',
        },
        error: '',
      });
    });
    await page.goto('/');
    await page.getByLabel('Settings', { exact: true }).click();
    await page.getByRole('tab', { name: 'About', exact: true }).click();
    const notes = page.locator('#settings-panel-about .release-notes');
    await expect(notes.getByRole('link', { name: 'https://kurlo.dev/changelog/' })).toHaveAttribute('href', 'https://kurlo.dev/changelog/');
    await expect(notes).toContainText('listed at https://kurlo.dev/changelog/.');
    await notes.getByRole('link', { name: 'agent guide' }).click();
    await notes.getByRole('link', { name: 'https://kurlo.dev/changelog/' }).click();
    await expect.poll(() => page.evaluate(() => window.__kurloE2E.calls.filter(call => call.startsWith('open:')))).toEqual(['open:https://kurlo.dev/docs/guides/agent/', 'open:https://kurlo.dev/changelog/']);
  });

  test('About truncates long release notes at a complete line and opens the full website changelog', async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 900 });
    await installKurloBridge(page);
    await page.addInitScript(() => {
      const app = (window as any).go.api.App;
      const item = (n: number) => `- **Change ${n}.** ${'A long sentence about what changed and why it matters to you. '.repeat(6)}`;
      app.AppInfo = async () => ({ name: 'Kurlo', version: '2.2.6', runtime: 'darwin/e2e', goVersion: 'e2e', packaged: false });
      app.CheckForUpdate = async () => ({
        info: {
          version: '2.3.0',
          releaseNotes: ['### Added',
            '- **OpenAPI sync.** Keep a collection in step with its spec. Review new, changed and removed endpoints before applying updates, while keeping your edits, scripts and tests.',
            '- **Request variables.** Set variables before sending a request, or take values from the response to use in later requests.',
            '- **JWT Bearer auth.** Sign a fresh token on every send with your own claims, secret or private key.',
            '- **Assertions.** Check a response without code and see the results alongside your tests.',
            ...Array.from({ length: 8 }, (_, i) => item(i)), '### Fixed', item(9)].join('\n'),
          publishedAt: '2026-10-14T10:00:00Z',
          downloadUrl: 'https://github.com/stormhop/kurlo/releases/download/v2.3.0/kurlo-darwin-universal.app.zip',
          assetName: 'kurlo-darwin-universal.app.zip',
          sha256: 'abc123',
          signatureUrl: '',
          manualInstallUrl: '',
        },
        error: '',
      });
    });
    await page.goto('/');

    await page.getByLabel('Settings', { exact: true }).click();
    await page.getByRole('tab', { name: 'About', exact: true }).click();
    const about = page.locator('#settings-panel-about');
    await expect(about).toContainText('Kurlo 2.3.0 is available');
    await expect(about).toContainText('Change 9');

    const row = about.locator('.about-update-row');
    const box = await row.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThan(40);
    const list = await about.locator('.about-list').boundingBox();
    expect(list?.height ?? 0).toBeGreaterThan(box?.height ?? 0);
    await about.getByRole('button', { name: 'Install', exact: true }).click({ trial: true });

    const preview = about.locator('.updates-notes-preview');
    const link = about.getByRole('link', { name: 'Read the full changelog' });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', 'https://kurlo.dev/changelog/');
    const notes = preview.locator('.release-notes');
    const metrics = await notes.evaluate(element => ({
      height: element.clientHeight,
      contentHeight: element.scrollHeight,
      lineHeight: Number.parseFloat(getComputedStyle(element.querySelector('li')!).lineHeight),
      clamp: getComputedStyle(element).webkitLineClamp,
    }));
    const clippedLines = await notes.evaluate(element => {
      const bounds = element.getBoundingClientRect();
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const clipped: number[] = [];
      while (walker.nextNode()) {
        if (!walker.currentNode.textContent?.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(walker.currentNode);
        for (const rect of range.getClientRects()) {
          if (rect.top < bounds.bottom - 1 && rect.bottom > bounds.bottom + 1) clipped.push(rect.height);
        }
      }
      return clipped;
    });
    expect(clippedLines).toEqual([]);
    expect(metrics.clamp).toBe('10');
    expect(metrics.height).toBeLessThanOrEqual(Math.ceil(metrics.lineHeight * 10));
    expect(metrics.contentHeight).toBeGreaterThan(metrics.height);
    await preview.scrollIntoViewIfNeeded();
    await preview.hover();
    await page.mouse.wheel(0, metrics.contentHeight);
    expect(await notes.evaluate(element => element.scrollTop)).toBe(0);
    expect(await preview.evaluate(element => element.scrollTop)).toBe(0);
    expect(await about.evaluate(element => element.scrollHeight - element.clientHeight)).toBeLessThan(160);
    await link.click();
    await expect.poll(() => page.evaluate(() => window.__kurloE2E.calls)).toContain('open:https://kurlo.dev/changelog/');

    if (aboutScreenshotDir) {
      await waitForTransientToasts(page);
      await link.scrollIntoViewIfNeeded();
      await about.locator('.updates-notes').screenshot({ path: join(aboutScreenshotDir, 'about-changelog-preview.png'), animations: 'disabled' });
      await page.locator('.settings-modal').screenshot({ path: join(aboutScreenshotDir, 'about-long-changelog.png'), animations: 'disabled' });
      await page.screenshot({ path: join(aboutScreenshotDir, 'about-full-screen.png'), animations: 'disabled' });
    }

    await page.getByRole('tab', { name: 'Appearance', exact: true }).click();
    await page.getByRole('tab', { name: 'About', exact: true }).click();
    await expect(link).toBeVisible();
    await page.setViewportSize({ width: 900, height: 650 });
    await link.scrollIntoViewIfNeeded();
    await expect(link).toBeInViewport();
    await page.emulateMedia({ colorScheme: 'dark' });
    if (aboutScreenshotDir) {
      await page.locator('.settings-modal').screenshot({ path: join(aboutScreenshotDir, 'about-long-changelog-small-dark.png'), animations: 'disabled' });
    }
  });

  test('About shows short release notes in full without a changelog link', async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 900 });
    await installKurloBridge(page);
    await page.addInitScript(() => {
      const app = (window as any).go.api.App;
      app.AppInfo = async () => ({ name: 'Kurlo', version: '2.2.6', runtime: 'darwin/e2e', goVersion: 'e2e', packaged: false });
      app.CheckForUpdate = async () => ({
        info: { version: '2.3.0', releaseNotes: '### Fixed\n- Updates install cleanly.', publishedAt: '2026-10-14T10:00:00Z' },
        error: '',
      });
    });
    await page.goto('/');
    await page.getByLabel('Settings', { exact: true }).click();
    await page.getByRole('tab', { name: 'About', exact: true }).click();
    const about = page.locator('#settings-panel-about');
    await expect(about.locator('.updates-notes-preview')).toHaveText('Fixed Updates install cleanly.');
    await expect(about.getByRole('link', { name: 'Read the full changelog' })).toHaveCount(0);
    expect(await about.locator('.updates-notes-preview').evaluate(element => element.scrollHeight === element.clientHeight)).toBe(true);
    if (aboutScreenshotDir) {
      await waitForTransientToasts(page);
      await page.locator('.settings-modal').screenshot({ path: join(aboutScreenshotDir, 'about-short-changelog.png'), animations: 'disabled' });
    }
  });

  test('About shows the bird perched on the wire in the night scene', async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');

    await page.getByLabel('Settings', { exact: true }).click();
    await page.getByRole('tab', { name: 'About', exact: true }).click();
    const scene = page.locator('#settings-panel-about .about-night');
    await expect(scene).toBeVisible();
    await expect.poll(() => scene.locator('img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);

    const sceneBox = await scene.boundingBox();
    const birdBox = await scene.locator('.about-night-bird').boundingBox();
    expect(birdBox && sceneBox && birdBox.x > sceneBox.x && birdBox.x + birdBox.width < sceneBox.x + sceneBox.width).toBe(true);
    expect(birdBox && sceneBox && birdBox.y > sceneBox.y && birdBox.y + birdBox.height < sceneBox.y + sceneBox.height).toBe(true);
    await expect(page.locator('#settings-panel-about')).toContainText('Kurlo');
  });
});

test.describe('Update mode', () => {
  test.beforeEach(async ({ page }) => {
    await installKurloBridge(page, '', 'darwin/e2e', false, null, { preserveStorage: true });
    await page.addInitScript(() => {
      const app = (window as any).go.api.App;
      app.AppInfo = async () => ({ name: 'Kurlo', version: '2.0.3', runtime: 'darwin/e2e', goVersion: 'e2e' });
      app.CheckForUpdate = async () => {
        window.__kurloE2E.calls.push('CheckForUpdate');
        return { info: { version: '2.1.0' }, error: '' };
      };
      app.ApplyUpdate = async () => {
        window.__kurloE2E.calls.push('ApplyUpdate');
        return '';
      };
    });
  });

  async function openAbout(page: Page) {
    await page.getByLabel('Settings', { exact: true }).click();
    await page.getByRole('tab', { name: 'About', exact: true }).click();
  }

  test('checks only on demand in Manual mode after a relaunch', async ({ page }) => {
    await page.goto('/');
    await openAbout(page);
    await page.getByRole('button', { name: 'Update mode: Notify me' }).click();
    if (aboutScreenshotDir) {
      await page.locator('#boot-screen').waitFor({ state: 'hidden' });
      await page.locator('.settings-modal').screenshot({ path: join(aboutScreenshotDir, 'update-modes.png'), animations: 'disabled' });
    }
    await page.getByRole('option', { name: 'Manual', exact: true }).click();

    await page.clock.install();
    await page.reload();
    await openAbout(page);
    await expect(page.getByRole('button', { name: 'Update mode: Manual' })).toBeVisible();
    await page.clock.fastForward(5000);
    expect(await page.evaluate(() => window.__kurloE2E.calls)).not.toContain('CheckForUpdate');
    await page.getByRole('button', { name: 'Check for updates' }).click();
    const about = page.locator('#settings-panel-about');
    await expect(about.getByRole('button', { name: 'Install', exact: true })).toBeVisible();
    const calls = await page.evaluate(() => window.__kurloE2E.calls);
    expect(calls.filter(call => call === 'CheckForUpdate')).toHaveLength(1);
    expect(calls).not.toContain('ApplyUpdate');
    await page.getByRole('button', { name: 'Update mode: Manual' }).click();
    await page.getByRole('option', { name: 'Install automatically' }).click();
    await expect(about.getByRole('button', { name: 'Restart now' })).toBeVisible();
  });

  test('honors the previous automatic install preference on launch', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('kurlo:auto-update-install', 'true'));
    await page.goto('/');
    await openAbout(page);
    await expect(page.getByRole('button', { name: 'Update mode: Install automatically' })).toBeVisible();
    await expect(page.locator('#settings-panel-about').getByRole('button', { name: 'Restart now' })).toBeVisible();
    expect(await page.evaluate(() => window.__kurloE2E.calls.filter(call => call === 'ApplyUpdate'))).toHaveLength(1);
  });
});

test.describe('Update policy', () => {
  async function openAbout(page: Page) {
    await page.getByLabel('Settings', { exact: true }).click();
    await page.getByRole('tab', { name: 'About', exact: true }).click();
  }

  test('skips startup checks and locks update controls when disabled by policy', async ({ page }) => {
    await installKurloBridge(page, '', 'darwin/e2e', false);
    await page.addInitScript(() => {
      const app = (window as any).go.api.App;
      app.AppInfo = async () => ({
        name: 'Kurlo',
        version: '3.3.3',
        runtime: 'darwin/e2e',
        goVersion: 'e2e',
        packaged: false,
        updatesDisabled: true,
        updatesDisabledSource: 'policy',
      });
      app.CheckForUpdate = async () => {
        window.__kurloE2E.calls.push('CheckForUpdate');
        return { info: { version: '3.4.0' }, error: '' };
      };
    });

    await page.clock.install();
    await page.goto('/');
    await openAbout(page);
    await page.clock.fastForward(5000);

    const about = page.locator('#settings-panel-about');
    await expect(about).toContainText('Updates disabled');
    await expect(about).toContainText('Managed by system policy.');
    await expect(about).toContainText('Locked while updates are disabled.');
    await expect(about.getByRole('button', { name: 'Check for updates' })).toHaveCount(0);
    await expect(about.getByRole('button', { name: 'Update mode: Off' })).toBeDisabled();
    if (aboutScreenshotDir) {
      await page.locator('#boot-screen').waitFor({ state: 'hidden' });
      await page.locator('.settings-modal').screenshot({ path: join(aboutScreenshotDir, 'update-policy-disabled.png'), animations: 'disabled' });
    }
    expect(await page.evaluate(() => window.__kurloE2E.calls)).not.toContain('CheckForUpdate');
  });

  test('shows the environment variable source when disabled by KURLO_DISABLE_UPDATES', async ({ page }) => {
    await installKurloBridge(page, '', 'linux/e2e', false);
    await page.addInitScript(() => {
      const app = (window as any).go.api.App;
      app.AppInfo = async () => ({
        name: 'Kurlo',
        version: '3.3.3',
        runtime: 'linux/e2e',
        goVersion: 'e2e',
        packaged: false,
        updatesDisabled: true,
        updatesDisabledSource: 'env',
      });
    });

    await page.goto('/');
    await openAbout(page);

    const about = page.locator('#settings-panel-about');
    await expect(about).toContainText('Updates disabled');
    await expect(about).toContainText('Turned off by an environment variable.');
    await expect(about).toContainText('Locked while updates are disabled.');
    await expect(about.getByRole('button', { name: 'Update mode: Off' })).toBeDisabled();
  });
});

test.describe('Windows app package updates', () => {
  test('offers the MSIX download instead of replacing a packaged install', async ({ page }) => {
    const msixUrl = 'https://github.com/stormhop/kurlo/releases/download/v2.1.0/kurlo-2.1.0-windows-amd64.msix';
    await installKurloBridge(page, '', 'windows/e2e', false);
    await page.addInitScript((msixUrl) => {
      const state = (window as any).__kurloE2E;
      const app = (window as any).go.api.App;
      localStorage.setItem('kurlo:auto-update-install', 'true');
      app.AppInfo = async () => ({ name: 'Kurlo', version: '2.0.2', runtime: 'windows/e2e', goVersion: 'e2e', packaged: true });
      app.CheckForUpdate = async () => ({
        info: {
          version: '2.1.0',
          releaseNotes: '### Fixed\n- Packaged installs update cleanly',
          publishedAt: '2026-10-01T10:00:00Z',
          downloadUrl: 'https://github.com/stormhop/kurlo/releases/download/v2.1.0/kurlo-windows-amd64.exe',
          assetName: 'kurlo-windows-amd64.exe',
          sha256: 'abc123',
          signatureUrl: '',
          manualInstallUrl: msixUrl,
        },
        error: '',
      });
      app.ApplyUpdate = async () => {
        state.calls.push('ApplyUpdate');
        return '';
      };
    }, msixUrl);
    await page.goto('/');

    const banner = page.locator('.update-notif');
    await expect(banner).toContainText('Kurlo 2.1.0 is available');
    await banner.getByRole('button', { name: 'Download' }).click();
    await expect.poll(() => page.evaluate(() => window.__kurloE2E.calls)).toContain(`open:${msixUrl}`);

    await page.getByLabel('Settings', { exact: true }).click();
    await page.getByRole('tab', { name: 'About', exact: true }).click();
    const about = page.locator('#settings-panel-about');
    await expect(about).toContainText('Kurlo 2.1.0 is available');
    await expect(about).toContainText('.msix');
    await expect(about).toContainText('Packaged installs update cleanly');
    await expect(about.getByRole('button', { name: 'Install', exact: true })).toHaveCount(0);
    await about.getByRole('button', { name: 'Download', exact: true }).click();
    await expect.poll(async () => (await page.evaluate(() => window.__kurloE2E.calls)).filter((call: string) => call === `open:${msixUrl}`).length).toBe(2);

    await about.getByRole('button', { name: 'Update mode: Notify me' }).click();
    await expect(about.getByRole('option', { name: 'Install automatically' })).toHaveCount(0);
    await about.getByRole('option', { name: 'Manual', exact: true }).click();
    await expect(about.getByRole('button', { name: 'Update mode: Manual' })).toBeVisible();

    const calls = await page.evaluate(() => window.__kurloE2E.calls);
    expect(calls).not.toContain('ApplyUpdate');
  });
});

test.describe('GitHub star prompt', () => {
  test('shows once after the twentieth send and stays away when closed', async ({ page }) => {
    const shots = process.env.KURLO_STAR_SHOTS ?? '';
    await installKurloBridge(page);
    await page.addInitScript(() => localStorage.setItem('kurlo.starPrompt.v1', JSON.stringify({ sends: 19, done: false })));
    await page.goto('/');
    const prompt = page.getByRole('button', { name: 'Star on GitHub' });
    await expect(prompt).toHaveCount(0);
    await page.getByLabel('Request URL').fill('https://api.kurlo.test/users');
    await page.getByRole('button', { name: /^Send( |$)/ }).first().click();
    await expect(prompt).toBeVisible();
    if (shots) await page.locator('.status-bar').screenshot({ path: `${shots}/status-light.png` });
    await page.getByRole('button', { name: 'Hide the GitHub star prompt' }).click();
    await expect(prompt).toHaveCount(0);
    expect(JSON.parse(await page.evaluate(() => localStorage.getItem('kurlo.starPrompt.v1') ?? '{}'))).toEqual({ sends: 20, done: true });
    await page.getByRole('button', { name: /^Send( |$)/ }).first().click();
    await expect.poll(() => page.evaluate(() => window.__kurloE2E.sentRequests.length)).toBe(2);
    await page.waitForTimeout(300);
    await expect(prompt).toHaveCount(0);
  });

  test('opens the repository from the status bar and from Help & support', async ({ page }) => {
    const shots = process.env.KURLO_STAR_SHOTS ?? '';
    await installKurloBridge(page);
    await page.addInitScript(() => localStorage.setItem('kurlo.starPrompt.v1', JSON.stringify({ sends: 20, done: false })));
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Star on GitHub' })).toBeVisible();
    if (shots) await page.locator('.status-bar').screenshot({ path: `${shots}/status-dark.png` });
    await page.getByRole('button', { name: 'Star on GitHub' }).click();
    await expect(page.getByRole('button', { name: 'Star on GitHub' })).toHaveCount(0);
    expect(await page.evaluate(() => window.__kurloE2E.calls.filter(call => call === 'open:https://github.com/stormhop/kurlo'))).toHaveLength(1);
    await page.locator('.version-pill').click();
    await page.getByRole('tab', { name: 'Help & support' }).click();
    const card = page.getByRole('button', { name: /Star Kurlo on GitHub/ });
    await expect(card).toBeVisible();
    if (shots) await page.locator('#settings-panel-support').screenshot({ path: `${shots}/support-dark.png` });
    await card.click();
    expect(await page.evaluate(() => window.__kurloE2E.calls.filter(call => call === 'open:https://github.com/stormhop/kurlo'))).toHaveLength(2);
  });

  test('opens Boosty from Help & support', async ({ page }) => {
    const shots = process.env.KURLO_STAR_SHOTS ?? '';
    await installKurloBridge(page);
    await page.goto('/');
    await page.locator('.version-pill').click();
    await page.getByRole('tab', { name: 'Help & support' }).click();
    const card = page.getByRole('button', { name: /Subscribe on Boosty/ });
    await expect(card).toBeVisible();
    if (shots) await page.locator('#settings-panel-support').screenshot({ path: `${shots}/support-boosty.png` });
    await card.click();
    expect(await page.evaluate(() => window.__kurloE2E.calls.filter(call => call === 'open:https://boosty.to/kurlo'))).toHaveLength(1);
  });

  test('groups Help & support into help first and ways to support Kurlo after it', async ({ page }) => {
    const shots = process.env.KURLO_STAR_SHOTS ?? '';
    await installKurloBridge(page);
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    await page.locator('.version-pill').click();
    await page.getByRole('tab', { name: 'Help & support' }).click();
    const panel = page.locator('#settings-panel-support');
    await expect(panel.getByRole('heading', { name: 'Help & support' })).toBeVisible();
    await expect(panel.locator('.settings-group-label')).toHaveText(['Help', 'Support Kurlo']);
    const help = panel.getByRole('region', { name: 'Help' });
    const supportKurlo = panel.getByRole('region', { name: 'Support Kurlo' });
    await expect(help.getByRole('button')).toHaveText([/Report a bug/, /Ask a question/, 'Copy diagnostics', 'Open log folder']);
    await expect(supportKurlo.getByRole('button')).toHaveText([/Star Kurlo on GitHub/, /Subscribe on Boosty/, /One-time tip/]);
    await expect(panel).not.toContainText('github.com/stormhop');
    if (shots) await panel.screenshot({ path: `${shots}/support-groups.png` });

    await help.getByRole('button', { name: /Report a bug/ }).click();
    await help.getByRole('button', { name: /Ask a question/ }).click();
    const calls = await page.evaluate(() => window.__kurloE2E.calls.filter(call => call.startsWith('open:')));
    expect(calls).toEqual([
      'open:https://github.com/stormhop/kurlo/issues/new?template=bug_report.yml',
      'open:https://github.com/stormhop/kurlo/discussions',
    ]);

    await page.evaluate(() => {
      navigator.clipboard.writeText = async (text: string) => { window.__kurloE2E.clipboard = text; };
    });
    await help.getByRole('button', { name: 'Copy diagnostics' }).click();
    await expect(help.getByRole('button', { name: 'Copied' })).toBeVisible();
    expect(await page.evaluate(() => window.__kurloE2E.clipboard)).toContain('Kurlo');

    await help.getByRole('button', { name: 'Open log folder' }).click();
    await expect(help.locator('.support-link-meta.error')).toHaveText('The log folder is only available in the desktop app.');
  });

  test('opens the one-time tip page from Help & support', async ({ page }) => {
    await installKurloBridge(page);
    await page.goto('/');
    await page.locator('.version-pill').click();
    await page.getByRole('tab', { name: 'Help & support' }).click();
    const card = page.getByRole('button', { name: /One-time tip/ });
    await expect(card).toBeVisible();
    await card.click();
    expect(await page.evaluate(() => window.__kurloE2E.calls.filter(call => call === 'open:https://www.donationalerts.com/r/evgeny_storm'))).toHaveLength(1);
  });
});

test.describe('UI locale', () => {
  test.use({ locale: 'ru-RU' });

  test('shows English dates on a system in another language', async ({ page }) => {
    await installKurloBridge(page);
    await page.addInitScript(() => {
      localStorage.setItem('kurlo:last-seen-version', '2.0.2');
      const app = (window as any).go.api.App;
      app.AppInfo = async () => ({ name: 'Kurlo', version: '2.0.3', runtime: 'browser/e2e', goVersion: 'e2e' });
    });
    await page.goto('/');

    const whatsNew = page.getByRole('dialog', { name: /What's new in Kurlo/ });
    await expect(whatsNew).toBeVisible();
    await expect(whatsNew).not.toContainText(/октябр|сентябр|ноябр|г\./);
    await expect(whatsNew).toContainText(/(January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, \d{4}/);
  });
});

test('warms the settings and search dialogs after startup so the first open does not wait for them', async ({ page }) => {
  await installKurloBridge(page);
  await page.goto('/');
  await expect(page.locator('.collection-list')).toBeVisible();
  const loaded = () => page.evaluate(() => performance.getEntriesByType('resource').map(entry => entry.name).filter(name => /\/(SettingsModal|GlobalSearchModal)-[^/]*\.js$/.test(name)).length);
  expect(await loaded()).toBe(0);
  await expect.poll(loaded, { timeout: 6000 }).toBe(2);
  await page.getByLabel('Settings', { exact: true }).click();
  await expect(page.locator('.settings-nav-list')).toBeVisible();
});

test('warms the request editor tabs after startup so switching tabs never shows an empty panel', async ({ page }) => {
  await installKurloBridge(page);
  await page.goto('/');
  await expect(page.locator('.collection-list')).toBeVisible();
  const loaded = () => page.evaluate(() => performance.getEntriesByType('resource').map(entry => entry.name).filter(name => /\/(AuthTab|ScriptsTab|VarsTab|RequestSettingsTab)-[^/]*\.js$/.test(name)).length);
  await expect.poll(loaded, { timeout: 6000 }).toBe(4);
  await page.getByRole('tab', { name: 'Authorization' }).click();
  await expect(page.getByRole('button', { name: 'Auth type' })).toBeVisible({ timeout: 200 });
});

test('saves the default location from the field without a separate Save button', async ({ page }) => {
  await installKurloBridge(page);
  await page.goto('/');
  await page.getByLabel('Settings', { exact: true }).click();
  const field = page.locator('#settings-default-location');
  await expect(field).toHaveAttribute('placeholder', 'Choose a folder');
  await expect(field.locator('xpath=..').getByRole('button', { name: 'Save' })).toHaveCount(0);
  await expect(field.locator('xpath=..').getByRole('button', { name: 'Browse' })).toBeVisible();
});

test.describe('Restricted networks', () => {
  test('adds and removes CA certificates and sends the app proxy to the backend', async ({ page }) => {
    await installKurloBridge(page, '', 'darwin/e2e', false, null, { preserveStorage: true });
    await page.addInitScript(() => {
      const app = (window as any).go.api.App;
      const state = (window as any).__kurloE2E;
      const known: Record<string, { subject: string; expiresAt: string; expired?: boolean }> = {
        '/Library/Kurlo/managed-root.pem': { subject: 'Managed Root CA', expiresAt: '2030-05-01T00:00:00Z' },
        '/Users/e2e/certs/corp-root.pem': { subject: 'Corp Root CA', expiresAt: '2031-12-18T00:00:00Z' },
        '/Users/e2e/certs/old-issuing.cer': { subject: 'Old Issuing CA', expiresAt: '2026-01-01T00:00:00Z', expired: true },
      };
      const picks = ['/Users/e2e/certs/corp-root.pem', '/Users/e2e/certs/old-issuing.cer'];
      app.ApplyNetworkSettings = async (settings: any) => {
        state.calls.push(`ApplyNetworkSettings:${JSON.stringify(settings)}`);
        const describe = (path: string, source: string) => {
          const cert = known[path];
          return cert
            ? { path, source, certificates: [{ subject: cert.subject, issuer: cert.subject, expiresAt: cert.expiresAt, expired: !!cert.expired }] }
            : { path, source, certificates: [], error: `${path} not found` };
        };
        return [describe('/Library/Kurlo/managed-root.pem', 'policy'), ...settings.caCertificates.map((path: string) => describe(path, 'user'))];
      };
      app.ChooseCertificateFile = async () => {
        const index = Number(sessionStorage.getItem('e2e.certPick') ?? '0');
        sessionStorage.setItem('e2e.certPick', String(index + 1));
        return picks[index] ?? '';
      };
    });
    const lastNetworkSettings = async () => {
      const calls: string[] = await page.evaluate(() => (window as any).__kurloE2E.calls);
      const last = calls.filter(call => call.startsWith('ApplyNetworkSettings:')).pop();
      return last ? JSON.parse(last.slice('ApplyNetworkSettings:'.length)) : null;
    };

    await page.goto('/');
    await expect.poll(lastNetworkSettings).toEqual({ proxyMode: 'off', proxyUrl: '', proxyBypass: '', caCertificates: [], skipTLSVerification: false });

    await page.getByLabel('Settings', { exact: true }).click();
    await page.getByRole('tab', { name: 'Certificates', exact: true }).click();
    const panel = page.locator('#settings-panel-certificates');
    const verifySwitch = panel.getByRole('switch', { name: 'SSL/TLS certificate verification' });
    const verifyToggle = panel.getByTestId('tls-verification').locator('label.switch-control');
    await expect(verifySwitch).toBeChecked();

    await verifyToggle.click();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(verifySwitch).toBeChecked();
    await expect.poll(async () => (await lastNetworkSettings())?.skipTLSVerification).toBe(false);

    await verifyToggle.click();
    await page.getByRole('button', { name: 'Disable', exact: true }).click();
    await expect(verifySwitch).not.toBeChecked();
    await expect.poll(async () => (await lastNetworkSettings())?.skipTLSVerification).toBe(true);

    await page.reload();
    await expect.poll(async () => (await lastNetworkSettings())?.skipTLSVerification).toBe(true);
    await page.getByRole('tab', { name: 'Settings', exact: true }).click();
    await expect(page.getByText('Turned off in Settings → Certificates')).toBeVisible();
    await page.getByLabel('Settings', { exact: true }).click();
    await page.getByRole('tab', { name: 'Certificates', exact: true }).click();
    await expect(verifySwitch).not.toBeChecked();
    await verifyToggle.click();
    await expect(verifySwitch).toBeChecked();
    await expect.poll(async () => (await lastNetworkSettings())?.skipTLSVerification).toBe(false);

    await page.evaluate(() => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (key === 'kurlo.skipTLSVerification.v1') throw new Error('QuotaExceededError');
        setItem.call(this, key, value);
      };
    });
    await verifyToggle.click();
    await page.getByRole('button', { name: 'Disable', exact: true }).click();
    const notSaved = page.getByRole('dialog', { name: 'Setting not saved' });
    await expect(notSaved).toContainText('verification is off until you close Kurlo');
    await reviewShot(page, { path: join(tmpdir(), 'kurlo-certificates-not-saved.png'), animations: 'disabled' });
    await notSaved.getByRole('button', { name: 'OK', exact: true }).click();
    await expect(verifySwitch).not.toBeChecked();
    await verifyToggle.click();
    await expect(verifySwitch).toBeChecked();
    await expect.poll(async () => (await lastNetworkSettings())?.skipTLSVerification).toBe(false);

    const managed = panel.getByTestId('managed-certificates');
    await expect(managed).toContainText('managed-root.pem');
    await expect(managed).toContainText('Managed Root CA');
    await expect(managed).toContainText('System policy');
    await expect(managed.getByRole('button')).toHaveCount(0);
    const mine = panel.getByTestId('user-certificates');
    await expect(mine).toContainText('No certificates added');

    await mine.getByRole('button', { name: 'Add certificate' }).click();
    await expect(mine).toContainText('corp-root.pem');
    await expect(mine).toContainText('Corp Root CA · expires');
    await mine.getByRole('button', { name: 'Add certificate' }).click();
    await expect(mine.locator('.cert-problem')).toContainText('Old Issuing CA · expired');
    await expect.poll(async () => (await lastNetworkSettings())?.caCertificates).toEqual(['/Users/e2e/certs/corp-root.pem', '/Users/e2e/certs/old-issuing.cer']);
    await page.locator('#boot-screen').waitFor({ state: 'hidden' });
    await page.mouse.move(0, 0);
    await reviewShot(page.locator('.settings-modal'), { path: join(tmpdir(), 'kurlo-certificates-settings.png'), animations: 'disabled' });
    await captureDocsScreenshot(page, 'settings-certificates');

    await page.reload();
    await expect.poll(async () => (await lastNetworkSettings())?.caCertificates).toEqual(['/Users/e2e/certs/corp-root.pem', '/Users/e2e/certs/old-issuing.cer']);
    await page.getByLabel('Settings', { exact: true }).click();
    await page.getByRole('tab', { name: 'Certificates', exact: true }).click();
    await page.getByTestId('user-certificates').getByRole('button', { name: 'Remove old-issuing.cer' }).click();
    await expect(page.getByTestId('user-certificates')).not.toContainText('old-issuing.cer');
    await expect.poll(async () => (await lastNetworkSettings())?.caCertificates).toEqual(['/Users/e2e/certs/corp-root.pem']);

    await page.getByRole('tab', { name: 'Proxy', exact: true }).click();
    await expect(page.locator('#settings-panel-proxy')).toContainText('AI connections, secret managers and update checks');
    await page.getByRole('radio', { name: 'On', exact: true }).check();
    await page.locator('#proxy-hostname').fill('proxy.corp.test');
    await page.locator('#proxy-port').fill('3128');
    await page.locator('#proxy-bypass').fill('localhost, .internal');
    await expect.poll(lastNetworkSettings).toEqual({
      proxyMode: 'on',
      proxyUrl: 'http://proxy.corp.test:3128',
      proxyBypass: 'localhost, .internal',
      caCertificates: ['/Users/e2e/certs/corp-root.pem'],
      skipTLSVerification: false,
    });
  });

  test('shows the internal update mirror in About', async ({ page }) => {
    await installKurloBridge(page, '', 'linux/e2e', false);
    await page.addInitScript(() => {
      const app = (window as any).go.api.App;
      app.AppInfo = async () => ({
        name: 'Kurlo', version: '3.3.3', runtime: 'linux/e2e', goVersion: 'e2e', packaged: false,
        updateMirror: sessionStorage.getItem('e2e.mirror') ?? 'https://repo.corp.test/kurlo/latest.json',
        updateMirrorSource: 'policy',
        updateMirrorError: sessionStorage.getItem('e2e.mirrorError') ?? '',
      });
    });
    await page.goto('/');
    await page.getByLabel('Settings', { exact: true }).click();
    await page.getByRole('tab', { name: 'About', exact: true }).click();
    const row = page.getByTestId('update-source-row');
    await expect(row).toContainText('Update source');
    await expect(row).toContainText('repo.corp.test · Managed by system policy.');
    await expect(page.locator('#settings-panel-about').getByRole('button', { name: 'Check for updates' })).toBeVisible();
    await page.locator('#boot-screen').waitFor({ state: 'hidden' });
    await reviewShot(page.locator('.settings-modal'), { path: join(tmpdir(), 'kurlo-update-mirror.png'), animations: 'disabled' });

    await page.evaluate(() => {
      sessionStorage.setItem('e2e.mirror', 'http://repo.corp.test/kurlo/latest.json');
      sessionStorage.setItem('e2e.mirrorError', 'update mirror "http://repo.corp.test/kurlo/latest.json" must use https');
    });
    await page.reload();
    await page.getByLabel('Settings', { exact: true }).click();
    await page.getByRole('tab', { name: 'About', exact: true }).click();
    await expect(page.getByTestId('update-source-row').locator('.updates-error-text')).toContainText('must use https');
  });
});
