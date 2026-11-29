import { describe, expect, it } from 'vitest';
import { canScrollBy } from '../lib/chainWheel';

describe('canScrollBy', () => {
  it('lets an element keep the wheel until it reaches its edge', () => {
    expect(canScrollBy(0, 500, 200, 40)).toBe(true);
    expect(canScrollBy(300, 500, 200, 40)).toBe(false);
    expect(canScrollBy(299.5, 500, 200, 40)).toBe(false);
    expect(canScrollBy(120, 500, 200, -40)).toBe(true);
    expect(canScrollBy(0, 500, 200, -40)).toBe(false);
  });

  it('never claims the wheel for content that fits', () => {
    expect(canScrollBy(0, 200, 200, 40)).toBe(false);
    expect(canScrollBy(0, 200, 200, -40)).toBe(false);
    expect(canScrollBy(0, 500, 200, 0)).toBe(false);
  });
});
