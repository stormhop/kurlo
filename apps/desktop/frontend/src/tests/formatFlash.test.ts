import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FORMAT_FLASH_MS, FormatFlash } from '../lib/formatFlash.svelte';

describe('Beautified flash', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('shows for a moment and restarts when formatting again', () => {
    const flash = new FormatFlash();
    expect(flash.active).toBe(false);
    flash.show();
    expect(flash.active).toBe(true);
    vi.advanceTimersByTime(FORMAT_FLASH_MS - 100);
    flash.show();
    vi.advanceTimersByTime(FORMAT_FLASH_MS - 100);
    expect(flash.active).toBe(true);
    vi.advanceTimersByTime(100);
    expect(flash.active).toBe(false);
  });

  it('stops its timer when disposed', () => {
    const flash = new FormatFlash();
    flash.show();
    flash.dispose();
    vi.advanceTimersByTime(FORMAT_FLASH_MS * 2);
    expect(flash.active).toBe(true);
  });
});
