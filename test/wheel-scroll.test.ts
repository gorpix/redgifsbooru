import { describe, expect, it } from 'vitest';
import { wheelToSideways } from '../src/ui/wheelScroll';

const down = (deltaY: number, extra = {}) => ({ deltaX: 0, deltaY, deltaMode: 0, ...extra });

describe('wheelToSideways', () => {
  it('scrolls right on wheel down and left on wheel up', () => {
    expect(wheelToSideways(down(100), 0, 500, 300)).toBe(100);
    expect(wheelToSideways(down(-100), 200, 500, 300)).toBe(100);
  });
  it('clamps to the ends', () => {
    expect(wheelToSideways(down(100), 450, 500, 300)).toBe(500);
    expect(wheelToSideways(down(-100), 50, 500, 300)).toBe(0);
  });
  it('lets the page scroll once the strip is at that end', () => {
    expect(wheelToSideways(down(100), 500, 500, 300)).toBeNull();
    expect(wheelToSideways(down(100), 499.5, 500, 300)).toBeNull();
    expect(wheelToSideways(down(-100), 0, 500, 300)).toBeNull();
    expect(wheelToSideways(down(100), 0, 0, 300)).toBeNull();
  });
  it('converts line and page deltas', () => {
    expect(wheelToSideways(down(3, { deltaMode: 1 }), 0, 500, 300)).toBe(120);
    expect(wheelToSideways(down(1, { deltaMode: 2 }), 0, 500, 300)).toBe(300);
  });
  it('leaves sideways swipes and modified wheels alone', () => {
    expect(wheelToSideways({ deltaX: 50, deltaY: 20, deltaMode: 0 }, 0, 500, 300)).toBeNull();
    expect(wheelToSideways(down(100, { shiftKey: true }), 0, 500, 300)).toBeNull();
    expect(wheelToSideways(down(100, { ctrlKey: true }), 0, 500, 300)).toBeNull();
    expect(wheelToSideways(down(0), 0, 500, 300)).toBeNull();
  });
});
