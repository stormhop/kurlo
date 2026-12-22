import { SvelteSet } from 'svelte/reactivity';

const STORAGE_KEY = 'kurlo.apiSpecs.sidebar.v1';

function readCollapsed(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as { sources?: unknown };
    return Array.isArray(parsed.sources) ? parsed.sources.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

class SpecsTreeState {
  collapsed = new SvelteSet<string>(readCollapsed());

  set(sourceIds: string[], collapsed: boolean) {
    for (const id of sourceIds) {
      if (collapsed) this.collapsed.add(id);
      else this.collapsed.delete(id);
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ sources: [...this.collapsed] }));
    } catch {
      return;
    }
  }
}

export const specsTree = new SpecsTreeState();
