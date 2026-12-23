import { afterEach, describe, expect, it, vi } from 'vitest';
import { newEntityId, newRequestId } from '../lib/utils';

afterEach(() => vi.unstubAllGlobals());

describe('new ids', () => {
  it('stay unique and avoid Math.random without randomUUID', () => {
    const random = vi.spyOn(Math, 'random');
    const { crypto } = globalThis;
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
    const ids = Array.from({ length: 1000 }, () => newRequestId());
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids[0]).toMatch(/^req-\d+-[0-9a-f]{24}$/);
    expect(newEntityId('profile')).toMatch(/^profile-req-/);
    expect(random).not.toHaveBeenCalled();
    random.mockRestore();
  });
});
