import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import { playerLayout } from './width';

/** Scheme: .rgb-columns keeps its 12px padding (that is the visible gap between the main column and the
 * panel); the panel has margin 12px on its right (mirroring the page edge). The main column therefore
 * shrinks by panel width + 12, so panelGap = 12 (the panel's right margin). */
export const PANEL_GAP = 12;
export const MIN_PANEL = 320;
const GAP = 6;

export function useWide(): boolean {
  const query = '(min-width: 801px)';
  const [wide, setWide] = useState(() => typeof matchMedia === 'function' && matchMedia(query).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const m = matchMedia(query);
    const on = () => setWide(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

/** Measures the page and returns the panel width plus the thumb+gap unit. `route` re-measures on navigation. */
export function usePlayerLayout(opts: { shown: boolean; maxCols: number | null; k: number; route: unknown }): { width: number; unit: number } {
  const [width, setWidth] = useState(0);
  const [thumb, setThumb] = useState(150);
  const { shown, maxCols, k } = opts;

  useLayoutEffect(() => {
    if (!shown) return;
    const measure = () => {
      const page = document.querySelector<HTMLElement>('.rgb-page');
      const body = document.querySelector<HTMLElement>('.rgb-body-page');
      if (!page || !body) return;
      const th = parseFloat(getComputedStyle(page).getPropertyValue('--thumb')) || 150;
      setThumb((t) => (t === th ? t : th));
      const main = body.querySelector<HTMLElement>('.rgb-main');
      if (!main) return; // settings page etc.: keep the last width
      const panel = document.querySelector<HTMLElement>('.rgb-dock');
      const mainWidth = main.clientWidth + (panel ? panel.offsetWidth + PANEL_GAP : 0);
      const r = playerLayout({ mainWidth, thumb: th, gap: GAP, maxCols, k, minWidth: MIN_PANEL, panelGap: PANEL_GAP });
      setWidth((w) => (Math.abs(w - r.width) > 0.5 ? r.width : w));
    };
    measure();
    const body = document.querySelector('.rgb-body-page');
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    if (body) ro?.observe(body);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [shown, maxCols, k, opts.route]);

  return { width, unit: thumb + GAP };
}
