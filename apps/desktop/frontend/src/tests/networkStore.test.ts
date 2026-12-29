import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NetworkSettings } from '../lib/wire';

const calls: { settings: NetworkSettings; finish: () => void; fail: () => void }[] = [];

vi.mock('../lib/backend', () => ({
  applyNetworkSettings: (settings: NetworkSettings) => new Promise((resolve, reject) => {
    calls.push({ settings, finish: () => resolve([]), fail: () => reject(new Error('failed')) });
  }),
  chooseCertificateFile: async () => '',
}));

import { networkStore } from '../lib/stores/network.svelte';

describe('network store', () => {
  beforeEach(() => { calls.length = 0; });

  it('applies one change at a time and finishes with the latest one', async () => {
    const off = networkStore.setSkipTLSVerification(true);
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    const on = networkStore.setSkipTLSVerification(false);
    const offAgain = networkStore.setSkipTLSVerification(true);
    const last = networkStore.setSkipTLSVerification(false);
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(calls.map(call => call.settings.skipTLSVerification)).toEqual([true]);

    calls[0].finish();
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    calls[1].finish();
    await Promise.all([off, on, offAgain, last]);
    expect(calls.map(call => call.settings.skipTLSVerification)).toEqual([true, false]);
  });

  it('keeps applying changes after a failed call', async () => {
    const failed = networkStore.setSkipTLSVerification(true);
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    calls[0].fail();
    await expect(failed).rejects.toThrow('failed');

    const next = networkStore.setSkipTLSVerification(false);
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1].settings.skipTLSVerification).toBe(false);
    calls[1].finish();
    await next;
  });
});
