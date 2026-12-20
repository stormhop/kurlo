import { afterEach, describe, expect, it, vi } from 'vitest';
import { environmentColumnTemplate, readEnvironmentWidths, resizeEnvironmentColumns, writeEnvironmentWidths } from '../lib/environmentColumnWidths';

afterEach(() => { vi.unstubAllGlobals(); });

describe('environment column widths', () => {
  const initial = [200, 88, 260, 200];

  it('moves a separator into adjacent columns until their minimum widths are reached', () => {
    expect(resizeEnvironmentColumns(initial, 0, 40)).toEqual([240, 78, 230, 200]);
    expect(resizeEnvironmentColumns(initial, 1, -60)).toEqual([150, 78, 320, 200]);
    expect(resizeEnvironmentColumns(initial, 2, 60)).toEqual([200, 88, 320, 140]);
    expect(resizeEnvironmentColumns(initial, 2, -Infinity)).toEqual([104, 78, 120, 446]);
    expect(resizeEnvironmentColumns(initial, 0, Infinity)).toEqual([446, 78, 120, 104]);
    expect(initial).toEqual([200, 88, 260, 200]);
    for (let boundary = 0; boundary < 3; boundary++) {
      for (const delta of [-643, -81, -0.5, 0, 0.5, 45, 114, 1000]) {
        const resized = resizeEnvironmentColumns(initial, boundary, delta);
        expect(resized.reduce((a, b) => a + b)).toBe(748);
      }
    }
  });

  it('uses zoom-aware minimums and keeps only validated local workspace preferences', () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key),
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    });
    writeEnvironmentWidths('one', initial);
    expect(readEnvironmentWidths('one')).toEqual(initial);
    expect(environmentColumnTemplate(readEnvironmentWidths('one'))).toContain('minmax(6.5rem, 200fr)');
    expect(readEnvironmentWidths('two')).toBeNull();
    writeEnvironmentWidths('one', null);
    expect(storage.size).toBe(0);
    expect(environmentColumnTemplate(null)).toBeUndefined();
    for (const widths of [[300], [300, -1, 200, 250], [300, 90, 200, 99999999], [200, 100, NaN, 160]]) {
      writeEnvironmentWidths('one', widths);
      expect(readEnvironmentWidths('one')).toBeNull();
    }
    vi.stubGlobal('localStorage', undefined);
    expect(readEnvironmentWidths('one')).toBeNull();
    expect(() => writeEnvironmentWidths('one', initial)).not.toThrow();
  });
});
