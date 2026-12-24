export type SidebarSection = 'collections' | 'specs';

const STORAGE_KEY = 'kurlo.sidebar.collapsedSections.v1';

function readCollapsed(): SidebarSection[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((item): item is SidebarSection => item === 'collections' || item === 'specs') : [];
  } catch {
    return [];
  }
}

export class SidebarSections {
  collapsed = $state.raw<SidebarSection[]>(readCollapsed());
  target = $state.raw<SidebarSection | null>(null);

  isCollapsed(section: SidebarSection) {
    return this.collapsed.includes(section);
  }

  setCollapsed(section: SidebarSection, collapsed: boolean) {
    if (this.isCollapsed(section) === collapsed) return;
    this.collapsed = collapsed ? [...this.collapsed, section] : this.collapsed.filter(item => item !== section);
    try {
      if (this.collapsed.length) localStorage.setItem(STORAGE_KEY, JSON.stringify(this.collapsed));
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      return;
    }
  }

  open(section: SidebarSection) {
    this.setCollapsed(section, false);
  }

  show(section: SidebarSection) {
    this.open(section);
    this.target = section;
  }
}

export const sidebarSections = new SidebarSections();
