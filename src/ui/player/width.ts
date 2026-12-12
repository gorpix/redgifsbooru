/** Player panel sizing, in whole thumbnail columns. Pure; see docs/phase7.md (Layout). */
export interface PlayerLayoutInput {
  /** Width the main column would have WITHOUT the panel. */
  mainWidth: number;
  thumb: number;
  gap: number;
  /** Cap on the grid's columns; null = no cap ('full'). */
  maxCols: number | null;
  /** Requested extra columns taken from the grid (>= 0). */
  k: number;
  minWidth: number;
  /** Space the panel needs beside the main column (here: the panel's 12px right margin). */
  panelGap: number;
}

export function playerLayout(o: PlayerLayoutInput): { cols: number; width: number; k: number } {
  const unit = o.thumb + o.gap;
  let c0 = Math.max(0, Math.floor((o.mainWidth + o.gap) / unit));
  if (o.maxCols !== null) c0 = Math.min(c0, o.maxCols);
  const widthFor = (cols: number) => o.mainWidth - o.panelGap - (cols * unit - o.gap);
  if (c0 < 2) return { cols: c0, width: Math.max(0, widthFor(c0)), k: 0 };
  let cols = Math.max(2, c0 - Math.max(0, Math.floor(o.k)));
  let width = widthFor(cols);
  while (width < o.minWidth && cols > 2) {
    cols -= 1;
    width = widthFor(cols);
  }
  return { cols, width: Math.max(0, width), k: c0 - cols };
}
