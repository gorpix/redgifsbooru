import { describe, expect, it } from 'vitest';
import { installWheelScroll, wheelToSideways } from '../src/ui/wheelScroll';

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

describe('installWheelScroll latch', () => {
  // Node test environment: minimal stand-ins for Element, the strip and the document.
  class FakeElement { constructor(public strip: object) {} closest() { return this.strip; } }
  const setup = () => {
    const saved = (globalThis as { Element?: unknown }).Element;
    (globalThis as { Element?: unknown }).Element = FakeElement;
    const strip = { scrollLeft: 0, scrollWidth: 500, clientWidth: 300 };
    let handler: (e: unknown) => void = () => undefined;
    const doc = { addEventListener: (_: string, h: (e: unknown) => void) => { handler = h; }, removeEventListener: () => undefined };
    let t = 0;
    const off = installWheelScroll(doc as unknown as Document, () => t);
    const wheel = (deltaY: number, overStrip = true, cancelable = true) => {
      const e = { deltaX: 0, deltaY, deltaMode: 0, cancelable, target: new FakeElement(overStrip ? strip : null as unknown as object), prevented: false, preventDefault() { this.prevented = true; } };
      handler(e);
      return e.prevented;
    };
    const restore = () => { off(); (globalThis as { Element?: unknown }).Element = saved; };
    return { strip, wheel, at: (ms: number) => { t = ms; }, restore };
  };

  it('absorbs the rest of a gesture at the end, then lets the next gesture scroll the page', () => {
    const { strip, wheel, at, restore } = setup();
    try {
      at(0); expect(wheel(150)).toBe(true); expect(strip.scrollLeft).toBe(150);
      at(50); expect(wheel(150)).toBe(true); expect(strip.scrollLeft).toBe(200);
      at(100); expect(wheel(150)).toBe(true); // at the end, same gesture: swallowed
      at(350); expect(wheel(150)).toBe(true); // momentum keeps the latch alive
      at(700); expect(wheel(150)).toBe(false); // after a 300ms+ pause: the page scrolls
    } finally { restore(); }
  });

  it('a page scroll reaching a strip hands the wheel to the strip', () => {
    const { strip, wheel, at, restore } = setup();
    try {
      at(0); expect(wheel(100, false)).toBe(false); // scrolling the page
      at(80); expect(wheel(100)).toBe(true); // pointer now over a strip: the strip takes it
      expect(strip.scrollLeft).toBe(100);
    } finally { restore(); }
  });

  it('leaves non-cancelable events (a gesture the browser locked to the page) alone', () => {
    const { strip, wheel, restore } = setup();
    try {
      expect(wheel(100, true, false)).toBe(false);
      expect(strip.scrollLeft).toBe(0);
    } finally { restore(); }
  });

  it('a gesture that starts at the end scrolls the page', () => {
    const { strip, wheel, at, restore } = setup();
    try {
      strip.scrollLeft = 200;
      at(0); expect(wheel(100)).toBe(false);
    } finally { restore(); }
  });
});
