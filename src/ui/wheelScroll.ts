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

/** Installs the document-level wheel listener; returns the uninstall function. */
export function installWheelScroll(doc: Document = document): () => void {
  const onWheel = (event: WheelEvent) => {
    const strip = event.target instanceof Element ? event.target.closest<HTMLElement>(STRIP) : null;
    if (!strip) return;
    const next = wheelToSideways(event, strip.scrollLeft, strip.scrollWidth - strip.clientWidth, strip.clientWidth);
    if (next === null) return;
    event.preventDefault();
    strip.scrollLeft = next;
  };
  // Not passive: preventDefault stops the page from scrolling while the strip moves.
  doc.addEventListener('wheel', onWheel, { passive: false });
  return () => doc.removeEventListener('wheel', onWheel);
}
