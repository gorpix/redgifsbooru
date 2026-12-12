// Grouping a search page's posts by creator: a creator with 2+ posts on the page becomes one group.
import type { Gif, User } from '../api/types';
import { formatCount } from './format';

export interface CreatorGroup { user: string; posts: Gif[] }

const keyOf = (gif: Gif): string => (typeof gif.userName === 'string' ? gif.userName.trim().toLowerCase() : '');

/**
 * A creator with 2+ posts becomes a group (groups by post count, largest first, ties in order of the
 * creator's first post; their posts in page order); every other post is a single, in page order. Names compare case-insensitively;
 * posts without a user name are never grouped.
 */
export function splitCreatorGroups(posts: Gif[]): { groups: CreatorGroup[]; singles: Gif[] } {
  const byUser = new Map<string, Gif[]>();
  for (const gif of posts) {
    const key = keyOf(gif);
    if (!key) continue;
    const list = byUser.get(key);
    if (list) list.push(gif);
    else byUser.set(key, [gif]);
  }
  const groups: CreatorGroup[] = [];
  const singles: Gif[] = [];
  const placed = new Set<string>();
  for (const gif of posts) {
    const key = keyOf(gif);
    const list = key ? byUser.get(key) : undefined;
    if (!key || !list || list.length < 2) singles.push(gif);
    else if (!placed.has(key)) {
      placed.add(key);
      groups.push({ user: gif.userName, posts: list });
    }
  }
  // Largest group first; Array.prototype.sort is stable, so ties keep first-appearance order.
  groups.sort((a, b) => b.posts.length - a.posts.length);
  return { groups, singles };
}

/** The posts in the order shown: every group's posts (group by group), then the singles. */
export function displayOrder({ groups, singles }: { groups: CreatorGroup[]; singles: Gif[] }): Gif[] {
  return [...groups.flatMap((g) => g.posts), ...singles];
}

const count = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);

/**
 * "120 videos · 3.4k followers · 5 here"; unknown parts are left out (`here` null leaves out the
 * "here" part). `short` uses vid(s) / flw(s).
 */
export function creatorStats(user: User | undefined, here: number | null, short = false): string {
  const videos = count(user?.publishedGifs) ?? count(user?.gifs);
  const followers = count(user?.followers);
  const parts: string[] = [];
  if (videos !== null) parts.push(`${formatCount(videos)} ${short ? 'vid' : 'video'}${videos === 1 ? '' : 's'}`);
  if (followers !== null) parts.push(`${formatCount(followers)} ${short ? 'flw' : 'follower'}${followers === 1 ? '' : 's'}`);
  if (here !== null) parts.push(`${here} here`);
  return parts.join(' · ');
}

/** The profile description, whitespace collapsed and cut to `max` chars (ending in '…'); null when missing or empty. */
export function creatorDescription(user: User | undefined, max = 300): string | null {
  const raw = user?.description;
  if (typeof raw !== 'string') return null;
  const text = raw.replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** The avatar URL of a profile, if it is a usable string. */
export function avatarUrl(user: User | undefined): string | null {
  const url = user?.profileImageUrl;
  return typeof url === 'string' && /^https?:\/\//i.test(url) ? url : null;
}

export interface PackedFrame { index: number; span: number; scroll: boolean }

export interface PackedRow { frames: PackedFrame[]; free: number }

/**
 * Packs frames (given by their post counts) into rows of `cols` columns. A frame spans min(n, cols)
 * columns (its natural size) and scrolls when n > cols. Greedy in order: when the next frame doesn't
 * fit the row's free columns, the first later frame that does fit moves up. Each row reports `free`,
 * the columns nothing fit into (the caller puts single thumbnails there). Every frame appears once.
 */
export function packFrames(counts: number[], cols: number): PackedRow[] {
  const width = Math.max(1, Math.floor(cols));
  const rest = counts.map((n, index) => ({ index, span: Math.max(1, Math.min(n, width)), scroll: n > width }));
  const rows: PackedRow[] = [];
  while (rest.length > 0) {
    const frames: PackedFrame[] = [];
    let free = width;
    for (;;) {
      const at = rest.findIndex((f) => f.span <= free);
      if (at < 0) break;
      const [frame] = rest.splice(at, 1);
      frames.push(frame);
      free -= frame.span;
      if (free === 0) break;
    }
    rows.push({ frames, free });
  }
  return rows;
}

/**
 * Full rows (free 0) first in their order, then the rows with free columns sorted by `free`
 * ascending (stable). Right-aligned partial rows then have nested free columns: a column that is
 * free in one row is free in every later row (see `freeColumnStartRows`).
 */
export function orderRows(rows: PackedRow[]): PackedRow[] {
  return [...rows.filter((r) => r.free === 0), ...rows.filter((r) => r.free !== 0).sort((a, b) => a.free - b.free)];
}

/**
 * For each frame column c (0 = leftmost), the index of the first row whose free > c (right-aligned
 * rows leave their left `free` columns empty), or null when every row covers the column with frames.
 * With rows ordered by `orderRows` the column stays free from that row to the bottom.
 */
export function freeColumnStartRows(rows: PackedRow[], frameCols: number): (number | null)[] {
  return Array.from({ length: Math.max(0, frameCols) }, (_, c) => {
    const at = rows.findIndex((r) => r.free > c);
    return at < 0 ? null : at;
  });
}

/**
 * Masonry for cells of equal height: column c starts at starts[c] (px); each cell, in order, goes to the
 * column whose bottom is lowest (ties within 0.5px: the leftmost), which then grows by `pitch`.
 * Returns, per column, the indexes of its cells (in order).
 */
export function masonry(count: number, starts: number[], pitch: number): number[][] {
  const step = pitch > 0 ? pitch : 1;
  const bottoms = [...starts];
  const columns: number[][] = starts.map(() => []);
  if (columns.length === 0) return columns;
  for (let i = 0; i < count; i++) {
    let best = 0;
    for (let c = 1; c < bottoms.length; c++) if (bottoms[c] < bottoms[best] - 0.5) best = c;
    columns[best].push(i);
    bottoms[best] += step;
  }
  return columns;
}

/**
 * How many packed frame rows stay beside the singles in the split (the rest go to a full-width tail).
 * Uniform frame row pitch `rowPitch` (row height + gap), single `pitch` (cell height + gap); the singles
 * are dealt with `masonry` (left columns from 0, frame columns from their free-row tops / below the kept
 * rows, as in PostGrid). A row is kept while its middle (r * rowPitch + rowPitch / 2) is above the
 * bottom of the left columns (the max over left columns of start + count * pitch). Iterates from all
 * rows down until stable; never fewer than 1 row (0 only when there are no rows).
 */
export function rowsBeside(o: { rows: PackedRow[]; frameCols: number; singleCols: number; singles: number; pitch: number; rowPitch: number }): number {
  const { rows, frameCols, singleCols, singles, pitch, rowPitch } = o;
  let R = rows.length;
  if (R === 0 || singleCols <= 0) return R;
  for (;;) {
    const starts = freeColumnStartRows(rows.slice(0, R), frameCols).map((s) => (s === null ? R : s) * rowPitch);
    const cols = masonry(singles, [...Array<number>(singleCols).fill(0), ...starts], pitch);
    const leftBottom = Math.max(...cols.slice(0, singleCols).map((c) => c.length * pitch));
    let R2 = 0;
    for (let r = 0; r < R; r++) if (r * rowPitch + rowPitch / 2 < leftBottom) R2++;
    R2 = Math.max(1, R2);
    if (R2 >= R) return R;
    R = R2;
  }
}
