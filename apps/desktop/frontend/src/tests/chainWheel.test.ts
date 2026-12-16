import { describe, expect, it } from 'vitest';
import { canScrollBy, wheelChainTarget, type WheelBox } from '../lib/chainWheel';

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

describe('wheelChainTarget', () => {
  const box = (overrides: Partial<WheelBox>): WheelBox => ({ overflow: 'visible', overscroll: 'none', position: 'static', scroll: 0, scrollSize: 100, clientSize: 100, ...overrides });
  const clippedRow = box({ overflow: 'auto', scrollSize: 26, clientSize: 26 });
  const list = box({ overflow: 'auto', scrollSize: 400, clientSize: 200 });

  it('hands the wheel to the list when a clipped row would swallow it', () => {
    expect(wheelChainTarget([box({}), clippedRow, list], 40)).toBe(2);
    expect(wheelChainTarget([box({ overflow: 'hidden' }), list], 40)).toBe(1);
  });

  it('leaves the wheel to the browser when nothing swallows it', () => {
    expect(wheelChainTarget([box({}), list], 40)).toBe(-1);
    expect(wheelChainTarget([box({ overflow: 'hidden', overscroll: 'auto' }), list], 40)).toBe(-1);
    expect(wheelChainTarget([box({ overflow: 'clip' }), list], 40)).toBe(-1);
  });

  it('never chains past a pane that reached its edge or out of a fixed popup', () => {
    expect(wheelChainTarget([clippedRow, box({ overflow: 'auto', scroll: 200, scrollSize: 400, clientSize: 200 }), list], 40)).toBe(-1);
    expect(wheelChainTarget([clippedRow, box({ position: 'fixed' }), list], 40)).toBe(-1);
  });

  it('scrolls back up as well', () => {
    expect(wheelChainTarget([clippedRow, box({ overflow: 'auto', scroll: 120, scrollSize: 400, clientSize: 200 })], -40)).toBe(1);
    expect(wheelChainTarget([clippedRow, list], -40)).toBe(-1);
  });
});
