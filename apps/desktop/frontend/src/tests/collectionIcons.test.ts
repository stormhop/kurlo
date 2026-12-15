import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { collectionIconColors, collectionIconPaths, defaultAppearance, isCustomAppearance, type CollectionAppearance } from '../lib/collectionIconSet';
import { CollectionIcons } from '../lib/collectionIcons.svelte';

const ref = { workspaceId: 'ws', id: 'api' };
const card: CollectionAppearance = { icon: 'Card', color: 'green' };
const storage = new Map<string, string>();

function load(root = '/root', workspaceId = ref.workspaceId) {
  const icons = new CollectionIcons();
  icons.load(root, workspaceId);
  return icons;
}

beforeEach(() => {
  storage.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
});

afterEach(() => vi.unstubAllGlobals());

describe('collection icons', () => {
  it('round-trips every built-in icon and color, including color-only and icon-only choices', () => {
    const icons = load();
    for (const icon of Object.keys(collectionIconPaths) as CollectionAppearance['icon'][]) {
      for (const color of Object.keys(collectionIconColors) as CollectionAppearance['color'][]) {
        icons.edit(ref);
        icons.draft!.value = { icon, color };
        expect(icons.save()).toBe(true);
        const reopened = load();
        expect(reopened.get(ref)).toEqual({ icon, color });
        expect(reopened.has(ref)).toBe(icon !== 'Folder' || color !== 'default');
      }
    }
  });

  it('keeps unsaved previews in memory and scopes saved preferences to root, workspace and stable id', () => {
    const icons = load();
    icons.edit(ref);
    icons.draft!.value = card;
    expect(icons.get(ref)).toEqual(card);
    expect(load().has(ref)).toBe(false);
    expect(icons.save()).toBe(true);
    expect(load('/other').has(ref)).toBe(false);
    const other = { ...ref, workspaceId: 'another' };
    expect(icons.has(other)).toBe(false);
    icons.edit(ref);
    icons.draft!.value = defaultAppearance;
    icons.load('/root', other.workspaceId);
    expect(icons.draft).toBeNull();
    expect(icons.save()).toBe(false);
    expect(icons.has(other)).toBe(false);
    icons.load('/root', ref.workspaceId);
    expect(icons.get(ref)).toEqual(card);
  });

  it('resets one collection without disturbing others and removes the last stored preference', () => {
    const other = { ...ref, id: '__proto__' };
    for (const item of [ref, other]) {
      const icons = load();
      icons.edit(item);
      icons.draft!.value = card;
      icons.save();
    }
    for (const item of [ref, other]) {
      const icons = load();
      expect(icons.get(item)).toEqual(card);
      icons.edit(item);
      icons.draft!.value = defaultAppearance;
      icons.save();
      expect(load().has(item)).toBe(false);
    }
    expect(storage.size).toBe(0);
  });

  it('ignores malformed data, inherited keys and arbitrary SVG or CSS', () => {
    for (const value of [null, {}, false, { icon: 'constructor', color: 'red' }, { icon: 'Key', color: '__proto__' }, { icon: '<svg>', color: 'default' }, { icon: 'Lock', color: 'url(file)' }]) {
      expect(isCustomAppearance(value)).toBe(false);
    }
    const icons = load();
    icons.edit(ref);
    icons.draft!.value = card;
    icons.save();
    const [key] = storage.keys();
    for (const raw of ['{', 'null', '[]', '1', '{"api":{"icon":"Unknown","color":"red"}}']) {
      storage.set(key, raw);
      expect(load().get(ref)).toEqual(defaultAppearance);
    }
    storage.set(key, JSON.stringify({ bad: {}, api: card }));
    expect(load().get(ref)).toEqual(card);
  });
});
