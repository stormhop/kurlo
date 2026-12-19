import { describe, expect, it } from 'vitest';
import { codePanelMaxWidth, codePanelNeedsSidebarSpace, shortcutBlockedByModal } from '../lib/stores/features/uiShell';

describe('code panel layout limits', () => {
  it('keeps at least half of the available workspace for the editor', () => {
    expect(codePanelMaxWidth(1440, 280)).toBe(548);
    expect(codePanelMaxWidth(1920, 280)).toBe(760);
  });

  it('falls back to the minimum panel width on a compact window', () => {
    expect(codePanelMaxWidth(1024, 280)).toBe(280);
  });

  it('reserves an editable request area before making space for the code panel', () => {
    expect(codePanelNeedsSidebarSpace(900, 280)).toBe(false);
    expect(codePanelNeedsSidebarSpace(1120 / 1.25, 280)).toBe(false);
    expect(codePanelNeedsSidebarSpace(1120 / 1.5, 280)).toBe(true);
    expect(codePanelNeedsSidebarSpace(1120 / 1.5, 0)).toBe(false);
    expect(codePanelNeedsSidebarSpace(1024, 460)).toBe(true);
  });

  it('uses the extra space when the sidebar is hidden', () => {
    expect(codePanelMaxWidth(1280, 0)).toBe(614);
  });
});

describe('shortcuts behind a modal dialog', () => {
  const editorInside = { closest: () => editorInside };
  const editorOutside = { closest: () => editorOutside };
  const modal = { contains: (node: unknown) => node === editorInside };
  const root = (open: boolean, active: unknown = null) => ({
    querySelectorAll: () => (open ? [modal] : []),
    activeElement: active,
  }) as never;

  it('runs every shortcut when no modal is open', () => {
    expect(shortcutBlockedByModal('request-url', root(false))).toBe(false);
    expect(shortcutBlockedByModal('send-request', root(false))).toBe(false);
  });

  it('blocks request shortcuts and keeps zoom while a modal is open', () => {
    for (const id of ['request-url', 'send-request', 'save-request', 'close-tab', 'new-request'] as const) {
      expect(shortcutBlockedByModal(id, root(true))).toBe(true);
    }
    expect(shortcutBlockedByModal('zoom-in', root(true))).toBe(false);
    expect(shortcutBlockedByModal('zoom-reset', root(true))).toBe(false);
  });

  it('formats only an editor inside the modal', () => {
    expect(shortcutBlockedByModal('beautify-code', root(true, editorInside))).toBe(false);
    expect(shortcutBlockedByModal('beautify-code', root(true, editorOutside))).toBe(true);
    expect(shortcutBlockedByModal('beautify-code', root(true))).toBe(true);
  });
});
