import { describe, expect, it } from 'vitest';
import { codePanelMaxWidth, codePanelNeedsSidebarSpace } from '../lib/stores/features/uiShell';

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
