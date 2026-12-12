// Vertical mouse wheel over a creator frame's sideways-scrolling strip scrolls it right / left; once the
// strip is at that end, the wheel scrolls the page again (the event is left alone).

const STRIP = '.rgb-creator-row.scroll .rgb-creator-strip';
const LINE_PX = 40;

export interface WheelLike {
  deltaX: number;
  deltaY: number;
  /** 0 pixels, 1 lines, 2 pages. */
  deltaMode: number;
  shiftKey?: boolean;
  ctrlKey?: boolean;
}

/**
 * The strip's new scrollLeft for a wheel event, or null when the page should scroll instead: not a
 * mostly-vertical wheel (trackpad sideways swipes, shift / ctrl wheel keep their own behaviour), or the
 * strip is already at the end in that direction.
 */
export function wheelToSideways(e: WheelLike, scrollLeft: number, maxScroll: number, pageWidth: number): number | null {
  if (e.shiftKey || e.ctrlKey || e.deltaY === 0 || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return null;
  const delta = e.deltaY * (e.deltaMode === 1 ? LINE_PX : e.deltaMode === 2 ? pageWidth : 1);
  if (delta > 0 && scrollLeft >= maxScroll - 1) return null;
  if (delta < 0 && scrollLeft <= 0) return null;
  return Math.max(0, Math.min(maxScroll, scrollLeft + delta));
}

/** A wheel gesture that moved a strip keeps belonging to it until the wheel pauses this long. */
export const LATCH_MS = 300;

/**
 * Installs the document-level wheel listener; returns the uninstall function. A strip takes the wheel
 * whenever the pointer is over it (also when a page scroll arrives there). Once a gesture has scrolled a
 * strip, its remaining events (including a flick's momentum past the end) are absorbed until the wheel
 * pauses for LATCH_MS, so reaching the end doesn't start scrolling the page; the next gesture scrolls the
 * page as usual.
 *
 * Browser limit: Chrome locks a gesture to what it started scrolling; when the page didn't cancel its
 * first wheel event, the rest arrive non-cancelable. Such events are left alone (moving the strip while
 * the page keeps scrolling would move both); the strip takes the wheel from the next gesture on.
 */
export function installWheelScroll(doc: Document = document, now: () => number = () => performance.now()): () => void {
  let latched: HTMLElement | null = null;
  let latchUntil = 0;
  const onWheel = (event: WheelEvent) => {
    const strip = event.target instanceof Element ? event.target.closest<HTMLElement>(STRIP) : null;
    if (!strip || event.cancelable === false) return;
    const t = now();
    const next = wheelToSideways(event, strip.scrollLeft, strip.scrollWidth - strip.clientWidth, strip.clientWidth);
    const vertical = !event.shiftKey && !event.ctrlKey && Math.abs(event.deltaY) > Math.abs(event.deltaX);
    if (next === null) {
      // At the end: still the strip's gesture → swallow it (and keep the latch alive while it lasts).
      if (vertical && latched === strip && t < latchUntil) {
        event.preventDefault();
        latchUntil = t + LATCH_MS;
      }
      return;
    }
    event.preventDefault();
    strip.scrollLeft = next;
    latched = strip;
    latchUntil = t + LATCH_MS;
  };
  // Not passive: preventDefault stops the page from scrolling while the strip moves.
  doc.addEventListener('wheel', onWheel, { passive: false });
  return () => doc.removeEventListener('wheel', onWheel);
}
