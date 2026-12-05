// Touch version of the hover preview: hold a finger still on a thumbnail to play it, then glide to others.
import { claimPreview, PREVIEW_DELAY_MS, releasePreview } from './hoverPreview';

/** A finger that moves farther than this before the delay is scrolling, not holding. */
export const HOLD_SLOP_PX = 10;
/** How long the click that follows a preview is swallowed. */
const CLICK_GUARD_MS = 500;

/** How each thumbnail link starts its preview; `start` shows the video and returns the function that removes it. */
const starters = new WeakMap<Element, () => () => void>();

/** Lets the touch controller start this thumbnail's preview. Returns the unregister function. */
export function registerTouchPreview(el: Element, start: () => () => void): () => void {
  starters.set(el, start);
  return () => { if (starters.get(el) === start) starters.delete(el); };
}

interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

const realTimers: Timers = { set: (fn, ms) => setTimeout(fn, ms), clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) };

export interface TouchPreviewDeps<T> {
  /** The thumbnail under the finger, or null. */
  thumbAt(x: number, y: number): T | null;
  /** Starts a thumbnail's preview (none when it has no video); returns the stop function. */
  start(thumb: T): (() => void) | null;
  timers?: Timers;
  delay?: number;
}

type Phase = 'idle' | 'pending' | 'preview';

/** Pure state machine; the DOM wiring lives in `installTouchPreview`. Handlers return true when the event must be cancelled. */
export function createTouchPreview<T>(deps: TouchPreviewDeps<T>) {
  const timers = deps.timers ?? realTimers;
  const delay = deps.delay ?? PREVIEW_DELAY_MS;
  let phase: Phase = 'idle';
  let origin = { x: 0, y: 0 };
  let timer: unknown = null;
  let active: T | null = null;
  let stop: (() => void) | null = null;
  let guard = false;
  let guardTimer: unknown = null;

  const stopPlaying = () => { stop?.(); stop = null; active = null; };
  const show = (thumb: T | null) => {
    if (thumb === active) return;
    stopPlaying();
    active = thumb;
    const remove = thumb ? deps.start(thumb) : null;
    if (remove) {
      const stopFn = () => { remove(); releasePreview(stopFn); };
      stop = stopFn;
      claimPreview(stopFn);
    }
  };
  const reset = () => {
    if (timer !== null) { timers.clear(timer); timer = null; }
    stopPlaying();
    phase = 'idle';
  };

  return {
    phase: () => phase,
    /** `thumb` is the thumbnail the touch started on (null for anything else, e.g. the heart button). */
    touchStart(touches: number, x: number, y: number, thumb: T | null): void {
      reset();
      if (touches !== 1 || !thumb) return;
      phase = 'pending';
      origin = { x, y };
      timer = timers.set(() => {
        timer = null;
        phase = 'preview';
        show(thumb);
      }, delay);
    },
    touchMove(touches: number, x: number, y: number): boolean {
      if (phase === 'pending') {
        if (touches !== 1 || Math.hypot(x - origin.x, y - origin.y) > HOLD_SLOP_PX) reset();
        return false;
      }
      if (phase !== 'preview') return false;
      if (touches !== 1) { reset(); return false; }
      show(deps.thumbAt(x, y));
      return true;
    },
    /** True when the touch ended a preview: the click that follows must not open the post. */
    touchEnd(): boolean {
      const wasPreview = phase === 'preview';
      reset();
      if (wasPreview) {
        guard = true;
        if (guardTimer !== null) timers.clear(guardTimer);
        guardTimer = timers.set(() => { guard = false; guardTimer = null; }, CLICK_GUARD_MS);
      }
      return wasPreview;
    },
    touchCancel(): void { reset(); },
    /** True when a long-press context menu must be suppressed. */
    contextMenu(): boolean { return phase !== 'idle'; },
    /** True when this click is the one after a preview and must be swallowed (once). */
    click(): boolean {
      if (!guard) return false;
      guard = false;
      if (guardTimer !== null) { timers.clear(guardTimer); guardTimer = null; }
      return true;
    },
  };
}

const THUMB_LINK = '.thumb > a';

function thumbOf(target: EventTarget | null): Element | null {
  const el = target as Element | null;
  if (!el?.closest || el.closest('button')) return null;
  return el.closest(THUMB_LINK);
}

/** Installs the document-level touch listeners; returns the uninstall function. */
export function installTouchPreview(doc: Document = document): () => void {
  const ctl = createTouchPreview<Element>({
    thumbAt: (x, y) => doc.elementFromPoint(x, y)?.closest(THUMB_LINK) ?? null,
    start: (el) => {
      const start = starters.get(el);
      return start ? start() : null;
    },
  });
  const onStart = (e: TouchEvent) => {
    const t = e.touches[0];
    ctl.touchStart(e.touches.length, t?.clientX ?? 0, t?.clientY ?? 0, thumbOf(e.target));
  };
  const onMove = (e: TouchEvent) => {
    const t = e.touches[0];
    if (t && ctl.touchMove(e.touches.length, t.clientX, t.clientY) && e.cancelable) e.preventDefault();
  };
  const onEnd = (e: TouchEvent) => {
    if (ctl.touchEnd() && e.cancelable) e.preventDefault();
  };
  const onCancel = () => ctl.touchCancel();
  const onContext = (e: Event) => { if (ctl.contextMenu()) e.preventDefault(); };
  const onClick = (e: Event) => {
    if (!ctl.click()) return;
    e.preventDefault();
    e.stopPropagation();
  };
  const passive = { passive: true } as const;
  const active = { passive: false } as const;
  doc.addEventListener('touchstart', onStart, passive);
  doc.addEventListener('touchmove', onMove, active);
  doc.addEventListener('touchend', onEnd, active);
  doc.addEventListener('touchcancel', onCancel, passive);
  doc.addEventListener('contextmenu', onContext, true);
  doc.addEventListener('click', onClick, true);
  return () => {
    doc.removeEventListener('touchstart', onStart);
    doc.removeEventListener('touchmove', onMove);
    doc.removeEventListener('touchend', onEnd);
    doc.removeEventListener('touchcancel', onCancel);
    doc.removeEventListener('contextmenu', onContext, true);
    doc.removeEventListener('click', onClick, true);
    ctl.touchCancel();
  };
}
