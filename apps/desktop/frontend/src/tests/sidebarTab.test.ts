import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readSidebarTab, writeSidebarTab } from '../lib/sidebarTab';

describe('sidebar tab', () => {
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

  it('starts on Collections and reopens the tab used last', () => {
    expect(readSidebarTab()).toBe('collections');
    writeSidebarTab('specs');
    expect(readSidebarTab()).toBe('specs');
    writeSidebarTab('collections');
    expect(readSidebarTab()).toBe('collections');
    expect(stored.size).toBe(0);
  });
});
