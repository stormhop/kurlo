import { describe, expect, it } from 'vitest';
import { centeredScrollOffset, nearestScrollOffset } from '../lib/scrollWithin';

describe('scrolling a match into its own viewer', () => {
  it('keeps the position when the match is already visible', () => {
    expect(centeredScrollOffset(100, 200, 150, 20)).toBe(100);
    expect(nearestScrollOffset(100, 200, 150, 20)).toBe(100);
  });

  it('centres a match that is out of view', () => {
    expect(centeredScrollOffset(0, 200, 1000, 20)).toBe(910);
    expect(centeredScrollOffset(500, 200, 10, 20)).toBe(0);
  });

  it('moves the least distance sideways', () => {
    expect(nearestScrollOffset(0, 300, 500, 40)).toBe(240);
    expect(nearestScrollOffset(400, 300, 100, 40)).toBe(100);
  });
});
