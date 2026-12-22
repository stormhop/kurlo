import type { SidebarTab } from './types/models';

const SIDEBAR_TAB_KEY = 'kurlo.sidebar.tab.v1';

export function readSidebarTab(): SidebarTab {
  try {
    return localStorage.getItem(SIDEBAR_TAB_KEY) === 'specs' ? 'specs' : 'collections';
  } catch {
    return 'collections';
  }
}

export function writeSidebarTab(tab: SidebarTab) {
  try {
    if (tab === 'specs') localStorage.setItem(SIDEBAR_TAB_KEY, tab);
    else localStorage.removeItem(SIDEBAR_TAB_KEY);
  } catch {
    return;
  }
}
