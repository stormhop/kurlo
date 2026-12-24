import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SidebarSections } from '../lib/sidebarSections.svelte';
import { matchParts } from '../lib/matchParts';

describe('sidebar sections', () => {
  const stored = new Map<string, string>();

  beforeEach(() => {
    stored.clear();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
      removeItem: (key: string) => stored.delete(key),
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('starts open and remembers each collapsed section', () => {
    const sections = new SidebarSections();
    expect(sections.isCollapsed('collections')).toBe(false);
    expect(sections.isCollapsed('specs')).toBe(false);
    sections.setCollapsed('specs', true);
    expect(new SidebarSections().isCollapsed('specs')).toBe(true);
    expect(new SidebarSections().isCollapsed('collections')).toBe(false);
    sections.show('specs');
    expect(sections.target).toBe('specs');
    expect(stored.size).toBe(0);
  });

  it('opens every section when the saved value is broken', () => {
    stored.set('kurlo.sidebar.collapsedSections.v1', '{');
    expect(new SidebarSections().collapsed).toEqual([]);
    stored.set('kurlo.sidebar.collapsedSections.v1', '["other","specs"]');
    expect(new SidebarSections().collapsed).toEqual(['specs']);
  });
});

describe('matchParts', () => {
  it('marks every match and keeps the original letters', () => {
    expect(matchParts('Order orders', ' ORDER ')).toEqual([{ text: 'Order', match: true }, { text: ' ', match: false }, { text: 'order', match: true }, { text: 's', match: false }]);
  });

  it('returns the whole text without a query or a match', () => {
    expect(matchParts('Billing', '')).toEqual([{ text: 'Billing', match: false }]);
    expect(matchParts('Billing', 'x')).toEqual([{ text: 'Billing', match: false }]);
    expect(matchParts('', 'x')).toEqual([{ text: '', match: false }]);
  });
});
