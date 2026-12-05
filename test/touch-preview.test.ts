import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PREVIEW_DELAY_MS } from '../src/ui/hoverPreview';
import { createTouchPreview, HOLD_SLOP_PX } from '../src/ui/touchPreview';

function setup() {
  const under: { v: string | null } = { v: null };
  const started: string[] = [];
  const stopped: string[] = [];
  const ctl = createTouchPreview<string>({
    thumbAt: () => under.v,
    start: (t) => { started.push(t); return () => { stopped.push(t); }; },
  });
  return { ctl, under, started, stopped };
}

describe('touch preview controller', () => {
  beforeEach(() => { vi.useFakeTimers(); });

  it('a quick tap starts nothing and does not suppress the click', () => {
    const { ctl, started } = setup();
    ctl.touchStart(1, 10, 10, 'a');
    vi.advanceTimersByTime(PREVIEW_DELAY_MS - 1);
    expect(ctl.touchEnd()).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(started).toEqual([]);
    expect(ctl.click()).toBe(false);
  });

  it('a hold plays the preview; release stops it and swallows exactly one click', () => {
    const { ctl, started, stopped } = setup();
    ctl.touchStart(1, 10, 10, 'a');
    ctl.touchMove(1, 12, 11); // small jitter is fine
    vi.advanceTimersByTime(PREVIEW_DELAY_MS);
    expect(started).toEqual(['a']);
    expect(ctl.contextMenu()).toBe(true);
    expect(ctl.touchEnd()).toBe(true);
    expect(stopped).toEqual(['a']);
    expect(ctl.contextMenu()).toBe(false);
    expect(ctl.click()).toBe(true);
    expect(ctl.click()).toBe(false);
  });

  it('the click guard expires', () => {
    const { ctl } = setup();
    ctl.touchStart(1, 0, 0, 'a');
    vi.advanceTimersByTime(PREVIEW_DELAY_MS);
    ctl.touchEnd();
    vi.advanceTimersByTime(1000);
    expect(ctl.click()).toBe(false);
  });

  it('moving past the slop before the delay is a scroll: nothing plays, nothing is blocked', () => {
    const { ctl, started } = setup();
    ctl.touchStart(1, 0, 0, 'a');
    expect(ctl.touchMove(1, 0, HOLD_SLOP_PX + 1)).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(started).toEqual([]);
    expect(ctl.phase()).toBe('idle');
    expect(ctl.touchEnd()).toBe(false);
  });

  it('in preview mode moves are cancelled and the preview glides between thumbs', () => {
    const { ctl, under, started, stopped } = setup();
    ctl.touchStart(1, 0, 0, 'a');
    vi.advanceTimersByTime(PREVIEW_DELAY_MS);
    under.v = 'a';
    expect(ctl.touchMove(1, 50, 50)).toBe(true);
    expect(started).toEqual(['a']);
    under.v = 'b';
    ctl.touchMove(1, 60, 50);
    expect(stopped).toEqual(['a']);
    expect(started).toEqual(['a', 'b']);
    under.v = null; // between thumbs
    ctl.touchMove(1, 70, 50);
    expect(stopped).toEqual(['a', 'b']);
    under.v = 'b';
    ctl.touchMove(1, 80, 50);
    expect(started).toEqual(['a', 'b', 'b']);
    ctl.touchEnd();
    expect(stopped).toEqual(['a', 'b', 'b']);
  });

  it('a second finger cancels, before and during the preview', () => {
    const { ctl, started, stopped } = setup();
    ctl.touchStart(2, 0, 0, 'a');
    vi.advanceTimersByTime(1000);
    expect(started).toEqual([]);
    ctl.touchStart(1, 0, 0, 'a');
    vi.advanceTimersByTime(PREVIEW_DELAY_MS);
    expect(ctl.touchMove(2, 0, 0)).toBe(false);
    expect(stopped).toEqual(['a']);
    expect(ctl.touchEnd()).toBe(false);
  });

  it('ignores touches that did not start on a thumbnail, and touchcancel stops without suppressing', () => {
    const { ctl, started, stopped } = setup();
    ctl.touchStart(1, 0, 0, null);
    vi.advanceTimersByTime(1000);
    expect(started).toEqual([]);
    ctl.touchStart(1, 0, 0, 'a');
    vi.advanceTimersByTime(PREVIEW_DELAY_MS);
    ctl.touchCancel();
    expect(stopped).toEqual(['a']);
    expect(ctl.click()).toBe(false);
  });

  it('a thumb without a video still enters preview mode (scroll blocked) but plays nothing', () => {
    const ctl = createTouchPreview<string>({ thumbAt: () => 'img', start: () => null });
    ctl.touchStart(1, 0, 0, 'img');
    vi.advanceTimersByTime(PREVIEW_DELAY_MS);
    expect(ctl.phase()).toBe('preview');
    expect(ctl.touchMove(1, 5, 5)).toBe(true);
  });
});
