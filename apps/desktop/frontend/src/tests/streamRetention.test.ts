import { describe, expect, it } from 'vitest';
import { appendRetained, droppedCount, droppedSummary, mergeRetained, receivedTotal } from '../lib/streamRetention';

describe('stream retention', () => {
  it('keeps the latest items and counts everything that arrived', () => {
    let log = { items: [] as number[], received: 0 };
    for (let start = 0; start < 5000; start += 250) {
      const batch = Array.from({ length: 250 }, (_, index) => start + index);
      log = appendRetained(log.items, log.received, batch, batch.length, 3000);
    }
    expect(log.items).toHaveLength(3000);
    expect(log.items[0]).toBe(2000);
    expect(log.received).toBe(5000);
    expect(droppedCount(log.items, log.received)).toBe(2000);
  });

  it('counts items dropped before they reached the log', () => {
    const log = appendRetained([1, 2], 2, [3, 4], 10, 3000);
    expect(log.items).toEqual([1, 2, 3, 4]);
    expect(log.received).toBe(12);
  });

  it('treats sessions without a counter as holding only what they keep', () => {
    expect(receivedTotal([1, 2, 3])).toBe(3);
    expect(receivedTotal([1, 2, 3], 2)).toBe(3);
    expect(droppedCount([1, 2, 3])).toBe(0);
  });

  it('adds both totals when cleared items are restored', () => {
    const restored = mergeRetained([1, 2, 3], 4000, [4, 5], 2, 4);
    expect(restored.items).toEqual([2, 3, 4, 5]);
    expect(restored.received).toBe(4002);
  });

  it('describes what was kept', () => {
    expect(droppedSummary(3000, 5000, 'event')).toBe('Showing the latest 3,000 of 5,000 events. Older ones are dropped to save memory.');
  });
});
