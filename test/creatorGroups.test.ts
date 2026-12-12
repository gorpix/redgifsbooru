import { describe, expect, it } from 'vitest';
import type { Gif, User } from '../src/api/types';
import { avatarUrl, creatorDescription, creatorStats, displayOrder, freeColumnStartRows, masonry, orderRows, packFrames, rowsBeside, splitCreatorGroups } from '../src/ui/creatorGroups';

const g = (id: string, userName: string) => ({ id, userName }) as Gif;
const ids = (posts: Gif[]) => posts.map((p) => p.id);

describe('splitCreatorGroups', () => {
  it('collects creators with 2+ posts (ties in first-appearance order) and keeps singles in order', () => {
    const { groups, singles } = splitCreatorGroups([g('1', 'a'), g('2', 'b'), g('3', 'c'), g('4', 'b'), g('5', 'a'), g('6', 'd')]);
    expect(groups.map((x) => `${x.user}:${ids(x.posts).join('')}`)).toEqual(['a:15', 'b:24']);
    expect(ids(singles)).toEqual(['3', '6']);
  });

  it('sorts groups by post count, largest first (stable)', () => {
    const { groups } = splitCreatorGroups([g('1', 'a'), g('2', 'a'), g('3', 'b'), g('4', 'b'), g('5', 'b'), g('6', 'c'), g('7', 'c'), g('8', 'd'), g('9', 'd'), g('10', 'd')]);
    expect(groups.map((x) => x.user)).toEqual(['b', 'd', 'a', 'c']);
  });

  it('compares names case-insensitively', () => {
    const { groups, singles } = splitCreatorGroups([g('1', 'Ann'), g('2', 'ann')]);
    expect(groups).toHaveLength(1);
    expect(groups[0].user).toBe('Ann');
    expect(singles).toEqual([]);
  });

  it('never groups empty or missing names', () => {
    const { groups, singles } = splitCreatorGroups([g('1', ''), g('2', ''), { id: '3' } as Gif, { id: '4' } as Gif]);
    expect(groups).toEqual([]);
    expect(singles).toHaveLength(4);
  });

  it('displayOrder puts group posts first (largest group first), then singles', () => {
    const split = splitCreatorGroups([g('1', 'a'), g('2', 'b'), g('3', 'a'), g('4', 'c')]);
    expect(ids(displayOrder(split))).toEqual(['1', '3', '2', '4']);
    const bigger = splitCreatorGroups([g('1', 'a'), g('2', 'b'), g('3', 'a'), g('4', 'b'), g('5', 'b'), g('6', 'c')]);
    expect(ids(displayOrder(bigger))).toEqual(['2', '4', '5', '1', '3', '6']);
  });
});

describe('creatorStats', () => {
  it('shows videos, followers and the count here', () => {
    const user = { username: 'a', publishedGifs: 120, followers: 3400 } as User;
    expect(creatorStats(user, 5)).toBe('120 videos · 3.4k followers · 5 here');
  });

  it('falls back to gifs and leaves out unknown or non-numeric parts', () => {
    expect(creatorStats({ username: 'a', gifs: 1, followers: 'x' } as unknown as User, 2)).toBe('1 video · 2 here');
    expect(creatorStats(undefined, 3)).toBe('3 here');
  });

  it('leaves out the "here" part when the count is null', () => {
    const user = { username: 'a', publishedGifs: 120, followers: 3400 } as User;
    expect(creatorStats(user, null)).toBe('120 videos · 3.4k followers');
    expect(creatorStats(undefined, null)).toBe('');
  });

  it('uses short labels', () => {
    const user = { username: 'a', publishedGifs: 120, followers: 3400 } as User;
    expect(creatorStats(user, 5, true)).toBe('120 vids · 3.4k flws · 5 here');
    expect(creatorStats({ username: 'a', gifs: 1, followers: 1 } as User, null, true)).toBe('1 vid · 1 flw');
  });
});

describe('creatorDescription', () => {
  const u = (description: unknown) => ({ username: 'a', description }) as unknown as User;

  it('collapses whitespace and trims', () => {
    expect(creatorDescription(u('  hello \n\n  world\t!  '))).toBe('hello world !');
  });

  it('returns null when missing, empty or not a string', () => {
    expect(creatorDescription(undefined)).toBeNull();
    expect(creatorDescription(u(undefined))).toBeNull();
    expect(creatorDescription(u('  \n '))).toBeNull();
    expect(creatorDescription(u(5))).toBeNull();
  });

  it('cuts to max chars with an ellipsis', () => {
    expect(creatorDescription(u('abcdefghij'), 10)).toBe('abcdefghij');
    expect(creatorDescription(u('abcdefghijk'), 10)).toBe('abcdefghi…');
    expect(creatorDescription(u('x'.repeat(500)))).toHaveLength(300);
  });
});

describe('avatarUrl', () => {
  it('accepts http(s) strings only', () => {
    expect(avatarUrl({ username: 'a', profileImageUrl: 'https://x/y.jpg' })).toBe('https://x/y.jpg');
    expect(avatarUrl({ username: 'a', profileImageUrl: null })).toBeNull();
    expect(avatarUrl({ username: 'a', profileImageUrl: 'javascript:1' })).toBeNull();
    expect(avatarUrl(undefined)).toBeNull();
  });
});

describe('packFrames', () => {
  const spans = (rows: ReturnType<typeof packFrames>) =>
    rows.map((r) => [...r.frames.map((f) => `${f.index}:${f.span}${f.scroll ? 's' : ''}`), `free ${r.free}`]);
  it('accounts for every column (spans + free) and places every frame once', () => {
    for (const cols of [1, 2, 3, 5, 7, 12]) {
      const counts = [2, 3, 5, 2, 9, 4, 2, 6, 3];
      const rows = packFrames(counts, cols);
      for (const r of rows) expect(r.frames.reduce((s, f) => s + f.span, 0) + r.free).toBe(cols);
      expect(rows.flatMap((r) => r.frames).map((f) => f.index).sort((a, b) => a - b)).toEqual(counts.map((_, i) => i));
    }
  });
  it('moves a later frame up when the next one does not fit (look-ahead minimizes free)', () => {
    expect(spans(packFrames([3, 3, 2], 5))).toEqual([['0:3', '2:2', 'free 0'], ['1:3', 'free 2']]);
  });
  it('keeps frames at natural size and reports the free columns', () => {
    expect(spans(packFrames([2, 2], 7))).toEqual([['0:2', '1:2', 'free 3']]);
    expect(spans(packFrames([3], 5))).toEqual([['0:3', 'free 2']]);
  });
  it('puts an oversized frame in its own scrolling row with no free columns', () => {
    expect(spans(packFrames([2, 8, 2], 4))).toEqual([['0:2', '2:2', 'free 0'], ['1:4s', 'free 0']]);
  });
  it('handles one and two columns', () => {
    expect(spans(packFrames([2, 3], 1))).toEqual([['0:1s', 'free 0'], ['1:1s', 'free 0']]);
    expect(spans(packFrames([2, 3, 2], 2))).toEqual([['0:2', 'free 0'], ['1:2s', 'free 0'], ['2:2', 'free 0']]);
  });
  it('returns no rows for no frames', () => {
    expect(packFrames([], 4)).toEqual([]);
  });
});

describe('orderRows', () => {
  const f = (index: number, span: number) => ({ index, span, scroll: false });
  it('puts full rows first, then partial rows by free ascending, stable', () => {
    const rows = [
      { frames: [f(0, 2)], free: 3 },
      { frames: [f(1, 3)], free: 0 },
      { frames: [f(2, 1)], free: 1 },
      { frames: [f(3, 3)], free: 0 },
      { frames: [f(4, 2)], free: 1 },
      { frames: [f(5, 2)], free: 2 },
    ];
    const out = orderRows(rows);
    expect(out.map((r) => r.frames[0].index)).toEqual([1, 3, 2, 4, 5, 0]);
    expect(out).not.toBe(rows);
    expect(rows.map((r) => r.frames[0].index)).toEqual([0, 1, 2, 3, 4, 5]);
  });
  it('handles no rows', () => {
    expect(orderRows([])).toEqual([]);
  });
});

describe('freeColumnStartRows', () => {
  const row = (free: number): { frames: []; free: number } => ({ frames: [], free });
  it('gives the first row whose free exceeds the column, null when always covered', () => {
    // rows ordered: full, full, free 1, free 3
    expect(freeColumnStartRows([row(0), row(0), row(1), row(3)], 5)).toEqual([2, 3, 3, null, null]);
  });
  it('is all null when no row has free columns, and empty for no columns', () => {
    expect(freeColumnStartRows([row(0), row(0)], 3)).toEqual([null, null, null]);
    expect(freeColumnStartRows([], 2)).toEqual([null, null]);
    expect(freeColumnStartRows([row(2)], 0)).toEqual([]);
  });
});

describe('masonry', () => {
  it('deals round-robin left to right when all columns start equal', () => {
    expect(masonry(7, [0, 0, 0], 10)).toEqual([[0, 3, 6], [1, 4], [2, 5]]);
  });
  it('fills the columns that start higher first, until their bottom passes the offset', () => {
    // left columns start at 0, the right one at 25: the left ones take cells until both bottoms are at 30
    expect(masonry(6, [0, 0, 25], 10)).toEqual([[0, 2, 4], [1, 3, 5], []]);
    expect(masonry(7, [0, 0, 25], 10)).toEqual([[0, 2, 4], [1, 3, 5], [6]]);
  });
  it('picks the leftmost column on ties (within 0.5px)', () => {
    expect(masonry(1, [5, 5.3, 5], 10)).toEqual([[0], [], []]);
    expect(masonry(2, [0, 0.4, 0], 10)).toEqual([[0], [1], []]);
  });
  it('returns empty lists for no cells and treats a non-positive pitch as 1', () => {
    expect(masonry(0, [0, 0], 10)).toEqual([[], []]);
    expect(masonry(3, [0, 0], 0)).toEqual([[0, 2], [1]]);
  });
});

describe('rowsBeside', () => {
  const rows = orderRows(packFrames(Array(20).fill(3), 3)); // 20 full rows of one frame each
  const base = { rows, frameCols: 3, singleCols: 3, pitch: 100, rowPitch: 300 };
  it('keeps one row when there are no singles', () => {
    expect(rowsBeside({ ...base, singles: 0 })).toBe(1);
  });
  it('keeps every row when the singles reach past the frames', () => {
    expect(rowsBeside({ ...base, singles: 2000 })).toBe(20);
  });
  it('keeps a small number of rows for few singles and many frame rows', () => {
    const r = rowsBeside({ ...base, singles: 30 });
    expect(r).toBeGreaterThanOrEqual(1);
    expect(r).toBeLessThan(6);
  });
  it('is stable: the kept rows give the same answer again', () => {
    const r = rowsBeside({ ...base, singles: 30 });
    expect(rowsBeside({ ...base, rows: rows.slice(0, r), singles: 30 })).toBe(r);
  });
});
