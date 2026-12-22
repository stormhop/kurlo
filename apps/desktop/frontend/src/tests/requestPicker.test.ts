import { describe, expect, it } from 'vitest';
import { REQUEST_TYPES } from '../lib/constants';
import { PROTOCOL_GROUPS, nextOptionIndex } from '../lib/requestPicker';

describe('request picker', () => {
  it('lists every protocol exactly once', () => {
    expect(PROTOCOL_GROUPS.flatMap(group => group.types).sort()).toEqual(REQUEST_TYPES.filter(type => type !== 'http').sort());
  });

  it('moves by position and stays put at the edges', () => {
    const at = (left: number, top: number, width: number) => ({ left, top, width, height: 28 });
    const boxes = [at(0, 0, 60), at(64, 0, 60), at(128, 0, 60), at(0, 60, 92), at(0, 88, 92), at(96, 60, 92)];
    expect(nextOptionIndex(boxes, 0, 'ArrowRight')).toBe(1);
    expect(nextOptionIndex(boxes, 2, 'ArrowRight')).toBe(2);
    expect(nextOptionIndex(boxes, 2, 'ArrowDown')).toBe(5);
    expect(nextOptionIndex(boxes, 3, 'ArrowDown')).toBe(4);
    expect(nextOptionIndex(boxes, 4, 'ArrowRight')).toBe(4);
    expect(nextOptionIndex(boxes, 3, 'ArrowUp')).toBe(0);
    expect(nextOptionIndex(boxes, 0, 'ArrowUp')).toBe(0);
    expect(nextOptionIndex(boxes, 5, 'Home')).toBe(0);
    expect(nextOptionIndex(boxes, 0, 'End')).toBe(5);
    expect(nextOptionIndex([], -1, 'ArrowDown')).toBe(-1);
  });
});
