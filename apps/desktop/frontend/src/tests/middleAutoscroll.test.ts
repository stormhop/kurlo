import { describe, expect, it } from 'vitest';
import { autoscrollStep } from '../lib/middleAutoscroll';

describe('middle-button autoscroll', () => {
  it('stays still near the anchor', () => {
    expect(autoscrollStep(0)).toBe(0);
    expect(autoscrollStep(8)).toBe(0);
    expect(autoscrollStep(-8)).toBe(0);
  });

  it('scrolls faster the further the pointer moves, in its direction', () => {
    expect(autoscrollStep(40)).toBeGreaterThan(0);
    expect(autoscrollStep(-40)).toBeLessThan(0);
    expect(autoscrollStep(160)).toBeGreaterThan(autoscrollStep(40));
    expect(autoscrollStep(-160)).toBe(-autoscrollStep(160));
  });

  it('caps the step for a far-away pointer', () => {
    expect(autoscrollStep(5000)).toBe(120);
  });
});
