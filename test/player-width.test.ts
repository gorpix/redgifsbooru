import { describe, expect, it } from 'vitest';
import { playerLayout } from '../src/ui/player/width';

const base = { thumb: 150, gap: 6, panelGap: 12, minWidth: 320, maxCols: null, k: 0 };

describe('playerLayout', () => {
  it('uses the leftover alone when it is wide enough', () => {
    // c0 = floor(1306/156) = 8; grid 8*156-6 = 1242; leftover 1300-12-1242 = 46 -> too small, so test a roomier case
    const r = playerLayout({ ...base, mainWidth: 1700, minWidth: 40 });
    expect(r.cols).toBe(10);
    expect(r.width).toBe(1700 - 12 - (10 * 156 - 6));
    expect(r.k).toBe(0);
  });
  it('takes one more column when the leftover is below the minimum', () => {
    const r = playerLayout({ ...base, mainWidth: 1000 });
    // c0 = 6 (936), leftover 52 < 320 -> 5 cols: 1000-12-774 = 214 -> 4: 1000-12-618 = 370
    expect(r.cols).toBe(4);
    expect(r.width).toBe(370);
    expect(r.k).toBe(2);
  });
  it('k reduces the columns', () => {
    const r = playerLayout({ ...base, mainWidth: 1000, k: 3 });
    expect(r.cols).toBe(3);
    expect(r.width).toBe(1000 - 12 - (3 * 156 - 6));
    expect(r.k).toBe(3);
  });
  it('the cap leaves a wide panel', () => {
    const r = playerLayout({ ...base, mainWidth: 1700, maxCols: 7 });
    expect(r.cols).toBe(7);
    expect(r.width).toBe(1700 - 12 - 1086);
  });
  it('never fewer than 2 columns', () => {
    const r = playerLayout({ ...base, mainWidth: 400, k: 8 });
    expect(r.cols).toBe(2);
    expect(r.k).toBe(0);
    expect(r.width).toBe(400 - 12 - 306);
  });
  it('fewer than 2 possible columns', () => {
    const r = playerLayout({ ...base, mainWidth: 100 });
    expect(r.cols).toBe(0);
    expect(r.width).toBe(94);
  });
});
