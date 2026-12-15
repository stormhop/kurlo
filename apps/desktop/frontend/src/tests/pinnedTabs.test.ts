import { afterEach, describe, expect, it, vi } from 'vitest';
import { pinnedTabLayout, moveOpenTab, orderOpenTabIds, readPinnedTabIds, writePinnedTabIds } from '../lib/pinnedTabs';

describe('pinned request tabs', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('caps the pin group at 45 percent and leaves room for overflow at any zoom', () => {
    for (const width of [0, 4, 9, 15, 20, 32, 45, 70, 120]) {
      for (const count of [0, 1, 2, 5, 120]) {
        const layout = pinnedTabLayout(width, count);
        expect(layout.visible).toBeLessThanOrEqual(count);
        expect(layout.width).toBeLessThanOrEqual(7.5);
        if (layout.visible) {
          expect(layout.width).toBeGreaterThanOrEqual(6.5);
          expect(layout.width * layout.visible + (layout.visible < count ? 2.5 : 0)).toBeLessThanOrEqual(width * 0.45);
        }
      }
    }
  });

  it('orders pins first and restores pinned ids missing from saved open tabs', () => {
    expect(orderOpenTabIds(['b', 'c'], ['a', 'b', 'a'])).toEqual(['a', 'b', 'c']);
  });

  it('keeps reordering within pinned and unpinned groups', () => {
    expect(moveOpenTab(['a', 'b', 'c', 'd'], ['a', 'b'], 'b', 'a', 'before')).toEqual(['b', 'a', 'c', 'd']);
    expect(moveOpenTab(['a', 'b', 'c', 'd'], ['a', 'b'], 'd', 'c', 'before')).toEqual(['a', 'b', 'd', 'c']);
    expect(moveOpenTab(['a', 'b', 'c'], ['a'], 'a', 'b', 'after')).toEqual(['a', 'b', 'c']);
  });

  it('stores unique ids per physical root and recovers from malformed or unavailable storage', () => {
    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    });
    expect(writePinnedTabIds('/store', ['a', 'a', 'b'])).toBe(true);
    expect(readPinnedTabIds('/store')).toEqual(['a', 'b']);
    expect(readPinnedTabIds('/other')).toEqual([]);
    const key = [...values.keys()][0];
    values.set(key, '{');
    expect(readPinnedTabIds('/store')).toEqual([]);
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
      removeItem: () => { throw new Error('blocked'); },
    });
    expect(readPinnedTabIds('/store')).toEqual([]);
    expect(writePinnedTabIds('/store', ['a'])).toBe(false);
  });
});
