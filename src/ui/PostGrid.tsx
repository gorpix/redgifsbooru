// The grid part of a posts listing, shared by the posts index, creator pages, pool pages and the
// popular page: runs the filler for one page, then shows alias / merge notes, tag problems, progress,
// the thumbnails and the paginator. `usePostGrid` is the logic, `PostGrid` the markup, so a page can
// build its sidebar from the same posts and fill state.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { hrefFor, type PostSrc } from '../router';
import { replaceTagInQuery } from '../search/edit';
import type { FillState } from '../search/filler';
import { sortPage } from '../search/match';
import { getBlacklistText, setBlacklistText } from '../store/blacklist';
import type { Gif } from '../api/types';
import { normalizeTag, toTagTerm } from '../search/tags';
import { addUserAlias } from '../store/aliases';
import { avatarUrl, creatorDescription, creatorStats, displayOrder, freeColumnStartRows, masonry, orderRows, packFrames, rowsBeside, splitCreatorGroups, type PackedFrame } from './creatorGroups';
import { rememberPage, runFill } from './fillers';
import { FollowButton } from './FollowButton';
import { Paginator } from './Paginator';
import { errorMessage, hiddenByFiltersMessage, mergeNote, pageSortAlias, progressText } from './postsHelpers';
import type { SearchPipeline } from './searchPipeline';
import { Thumb } from './Thumb';

export interface PostGridState {
  pipeline: SearchPipeline;
  page: number;
  /** null until the first update of this page arrives. */
  state: FillState | null;
  /** The page's posts in the order shown (page sort applied). */
  posts: Gif[];
  /** Scan again after a pause or an error. */
  rescan(): void;
}

/** Fills `page` of the pipeline's stream and remembers the finished page (for the post page's neighbours). */
/** `groupCreators`: the grid groups creators (see PostGrid), so remember the page in the order shown. */
export function usePostGrid(pipeline: SearchPipeline, page: number, groupCreators = false): PostGridState {
  const { query, id, entry } = pipeline;
  const fillKey = `${id}|${page}`;
  const [fill, setFill] = useState<{ key: string; state: FillState } | null>(null);
  const [rescan, setRescan] = useState(0);

  useEffect(() => {
    if (!entry) return;
    const controller = new AbortController();
    runFill(entry, page, (state) => setFill({ key: fillKey, state }), controller.signal).catch(() => undefined);
    return () => controller.abort();
  }, [entry, page, rescan]);

  const state = fill && fill.key === fillKey && entry ? fill.state : null;

  const posts = useMemo(
    () => (state ? (query.pageSort ? sortPage(state.posts, query.pageSort) : state.posts) : []),
    [state, query],
  );

  // Remember the finished page (in the order shown, page sorts applied) so the post page can find
  // neighbours without a request.
  const grouping = groupCreators && pipeline.settings.groupByCreator;
  useEffect(() => {
    if (state?.phase === 'done') rememberPage(id, page, grouping ? displayOrder(splitCreatorGroups(posts)) : posts);
  }, [state, posts, id, page, grouping]);

  return { pipeline, page, state, posts, rescan: () => setRescan((n) => n + 1) };
}

interface Props {
  grid: PostGridState;
  /** The search text of the grid (carried in the post links, edited by did-you-mean links). */
  tags: string;
  /** Link to the same grid with another search / page; the posts index links to /booru/posts. */
  linkTo?: (tags: string, page: number) => string;
  /** Stream of the grid (creator / pool), carried in the post links so prev/next stays in it. */
  src?: PostSrc;
  /** Extra control under each thumbnail. */
  thumbAction?: (gif: Gif) => ComponentChildren;
  /** Search-like grids: creators with 2+ posts on the page get a frame above the grid (needs the setting). */
  groupCreators?: boolean;
}

/** Appends `user:<name>` to the blacklist text unless a rule for that creator is already there. */
function blacklistCreator(name: string): void {
  const text = getBlacklistText();
  const have = text.split(/[,\n]+/).some((e) => e.trim().toLowerCase() === `user:${name.toLowerCase()}`);
  if (have) return;
  setBlacklistText(text && !/\n$/.test(text) ? `${text}\nuser:${name}` : `${text}user:${name}`);
}

const postsLink = (tags: string, page: number) => hrefFor({ name: 'posts', tags, page });

export function PostGrid({ grid, tags, linkTo = postsLink, src = '', thumbAction, groupCreators = false }: Props) {
  const { pipeline, page, state, posts } = grid;
  const { aliased, merged, query, mergeIndex, validation } = pipeline;

  const notice = (() => {
    if (!validation) return <p class="rgb-progress">Checking tags…</p>;
    if (validation.kind === 'error') {
      return (
        <div class="rgb-notice error">
          <p>{errorMessage(validation.error)}</p>
          <button type="button" onClick={pipeline.retryValidation}>Retry</button>
        </div>
      );
    }
    if (validation.kind === 'unknown') {
      return (
        <div class="rgb-notice">
          {validation.unknown.map(({ key, suggestions }) => {
            const options = suggestions.filter((s) => normalizeTag(s.text) !== key).slice(0, 4);
            return (
              <p key={key}>
                No tag named {toTagTerm(key)}.
                {options.length > 0 && (
                  <>
                    {' Did you mean: '}
                    {options.map((s, i) => (
                      <span key={s.text}>
                        {i > 0 && ', '}
                        <a href={linkTo(replaceTagInQuery(tags, key, s.text), 1)}>{toTagTerm(s.text)}</a>
                        {' '}
                        <a
                          class="rgb-always"
                          href={linkTo(replaceTagInQuery(tags, key, s.text), 1)}
                          title={`Always search ${toTagTerm(s.text)} when I type ${toTagTerm(key)}`}
                          onClick={() => addUserAlias(key, normalizeTag(s.text))}
                        >
                          (always)
                        </a>
                      </span>
                    ))}
                    ?
                  </>
                )}
              </p>
            );
          })}
        </div>
      );
    }
    return null;
  })();

  const progress = state ? progressText(state) : null;
  // Also on 'paused': a broad search that the filters empty out usually hits the
  // server-page limit ("Keep scanning") before the stream ends.
  const settled = state?.phase === 'done' || state?.phase === 'paused';
  const hiddenMessage = state && settled && state.posts.length === 0 && page === 1 && !pipeline.filtersOff ? hiddenByFiltersMessage(state.rejected) : null;
  const split = useMemo(
    () => (groupCreators && pipeline.settings.groupByCreator ? splitCreatorGroups(posts) : null),
    [posts, groupCreators, pipeline.settings.groupByCreator],
  );
  // Layout of the grouped view. `cols` = columns that fit the width: on desktop
  // floor((W + gap) / (thumb + gap)) from the measured container width and the computed --thumb /
  // --rgb-gap; on phones the fixed 3 / 4 / 2 of the thumb size. Re-read after every render (the thumb
  // size setting can change without a resize) and on resize. Layout: frames (natural size, largest
  // creator first) are packed into rows of frameCols columns; full rows come first, then the rows with
  // free columns, fewest free first (`orderRows`), each right-aligned (its first frame starts at column
  // free + 1). So a frame column c that is free in a row is free in every later row (`freeColumnStartRows`).
  // The page is a masonry with no vertical gaps inside any column: with 6+ columns the left singleCols
  // columns hold singles from the top and the frames sit on the right (frameCols columns); on phones
  // (< 6 columns) all columns are frame columns. Singles continue under the frames in the frame columns:
  // column c starts at the top of its first row with free cells (pulled up by a negative margin-top), or
  // below the frames when no row leaves it free. Every single has the same height, so the singles are
  // dealt one by one to the column whose bottom is lowest (`masonry`). Columns may end at different
  // heights. Needs the measured frames height (`frameH`), each row's top (`rowTops`) and one single's
  // height (`cellH`); estimates are used until measured.
  const splitRef = useRef<HTMLDivElement>(null);
  const framesRef = useRef<HTMLDivElement>(null);
  const tailRef = useRef<HTMLDivElement>(null);
  const hasGroups = !!split && split.groups.length > 0;
  const [cols, setCols] = useState(0);
  const [frameH, setFrameH] = useState<number | null>(null);
  const [rowTops, setRowTops] = useState<number[] | null>(null);
  const [cellH, setCellH] = useState<number | null>(null);
  const [unit, setUnit] = useState({ size: 150, gap: 6 });
  const remeasure = () => {
    const el = splitRef.current;
    if (!el) return;
    const style = getComputedStyle(el);
    const px = (v: string, fallback: number) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : fallback);
    const gap = px(style.getPropertyValue('--rgb-gap'), 6);
    const size = px(style.getPropertyValue('--thumb'), 150);
    let n: number;
    if (typeof matchMedia === 'function' && matchMedia('(max-width: 640px)').matches) {
      const pageEl = el.closest('.rgb-page');
      n = pageEl?.classList.contains('thumbs-small') ? 4 : pageEl?.classList.contains('thumbs-large') ? 2 : 3;
    } else {
      n = Math.max(1, Math.floor((el.clientWidth + gap) / (size + gap)));
    }
    setCols((c) => (c === n ? c : n));
    setUnit((u) => (u.size === size && u.gap === gap ? u : { size, gap }));
    // Heights for the masonry: one single (any .thumb in a column), the frames grid and the top of each
    // frame row (its first frame, marked data-row) relative to the frames grid.
    const cell = el.querySelector<HTMLElement>('.rgb-mcol > .thumb');
    if (cell && cell.offsetHeight > 0) {
      const h = cell.offsetHeight;
      setCellH((c) => (c !== null && Math.abs(c - h) <= 0.5 ? c : h));
    }
    const frames = framesRef.current;
    if (!frames) return;
    const h = frames.offsetHeight;
    setFrameH((c) => (c !== null && Math.abs(c - h) <= 0.5 ? c : h));
    const top = frames.getBoundingClientRect().top;
    const tops: number[] = [];
    for (const f of Array.from(frames.querySelectorAll<HTMLElement>(':scope > .rgb-creator-row'))) {
      const r = Number(f.dataset.row);
      if (Number.isInteger(r) && tops[r] === undefined) tops[r] = f.getBoundingClientRect().top - top;
    }
    setRowTops((c) => (c && c.length === tops.length && c.every((v, i) => Math.abs(v - tops[i]) <= 0.5) ? c : tops));
    // Headers: restore the default, then compact the stats that overflow (short labels), then give the
    // frames whose one-line header still doesn't fit the normal two-row header (`wrap`).
    const headRows = [
      ...Array.from(frames.querySelectorAll<HTMLElement>('.rgb-creator-row')),
      ...Array.from(tailRef.current?.querySelectorAll<HTMLElement>('.rgb-creator-row') ?? []),
    ];
    const heads = headRows.map((row) => ({
      row,
      stats: row.querySelector<HTMLElement>('.rgb-creator-stats'),
      name: row.querySelector<HTMLElement>('.rgb-creator-id > a'),
    }));
    for (const h of heads) {
      h.row.classList.remove('wrap');
      h.stats?.classList.remove('compact');
    }
    const cut = (e: HTMLElement | null) => !!e && e.scrollWidth > e.clientWidth + 1;
    const statsOver = heads.map((h) => cut(h.stats));
    heads.forEach((h, i) => { if (statsOver[i]) h.stats?.classList.add('compact'); });
    const needsWrap = heads.map((h) => h.row.classList.contains('wide') && (cut(h.stats) || cut(h.name)));
    heads.forEach((h, i) => { if (needsWrap[i]) h.row.classList.add('wrap'); });
  };
  useEffect(() => {
    const el = splitRef.current;
    if (!el) return;
    remeasure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(remeasure);
    ro.observe(el);
    if (framesRef.current) ro.observe(framesRef.current);
    return () => ro.disconnect();
  }, [hasGroups, cols >= 6]); // re-attach when the structure changes
  useEffect(remeasure);
  const effCols = cols > 0 ? cols : 4;
  const frameCols = effCols >= 6 ? Math.floor(effCols / 2) : effCols;
  const singleCols = effCols >= 6 ? effCols - frameCols : 0;
  const packed = useMemo(
    () => (split ? packFrames(split.groups.map((g) => g.posts.length), frameCols) : []),
    [split, frameCols],
  );
  const allSingles = split ? split.singles : [];
  // Full rows first, then the rows with free columns (fewest free first), each right-aligned.
  const rows = useMemo(() => orderRows(packed), [packed]);
  const rowH = unit.size + 72;
  // Split mode: frame rows that would sit below the left columns move into a full-width tail. The row
  // pitch is the measured average (frames grid height / rows rendered), which doesn't depend on which
  // rows are in the tail, so there is no feedback loop.
  const pitch = (cellH ?? unit.size + 22) + unit.gap;
  const rowPitch = frameH !== null && rowTops && rowTops.length > 0 ? (frameH + unit.gap) / rowTops.length : rowH + unit.gap;
  const keep = singleCols > 0 ? rowsBeside({ rows, frameCols, singleCols, singles: allSingles.length, pitch, rowPitch }) : rows.length;
  const keptRows = useMemo(() => rows.slice(0, keep), [rows, keep]);
  const startRows = useMemo(() => freeColumnStartRows(keptRows, frameCols), [keptRows, frameCols]);
  // The tail's frames, re-packed across all columns (indexes mapped back to the groups).
  const tailRows = useMemo(() => {
    const idx = rows.slice(keep).flatMap((r) => r.frames.map((f) => f.index));
    if (!split || idx.length === 0) return [];
    return orderRows(packFrames(idx.map((i) => split.groups[i].posts.length), effCols)).map((r) => ({
      ...r,
      frames: r.frames.map((f) => ({ ...f, index: idx[f.index] })),
    }));
  }, [rows, keep, split, effCols]);
  const thumb = (gif: Gif) => <Thumb key={gif.id} gif={gif} q={tags} page={page} src={src} action={thumbAction?.(gif)} />;
  // Where each masonry column starts, in px from the frames grid's top (the left columns: 0). A frame
  // column starts at the top of its first row with free cells, or below the frames when it has none.
  // Estimates until measured.
  const gridH = frameH ?? Math.max(0, keptRows.length * (rowH + unit.gap) - unit.gap);
  const block = gridH + unit.gap;
  const tops = rowTops && rowTops.length === keptRows.length ? rowTops : keptRows.map((_, r) => r * (rowH + unit.gap));
  // A column beside a frame below another frame starts at the frame's visible top: its border is a 2px
  // ring drawn outside the box (box-shadow in .rgb-creator-row), so 2px above the row's top. In the first
  // row everything (left columns, frames, free columns) starts at 0.
  const FRAME_RING = 2;
  const frameStarts = startRows.map((s) => (s === null ? block : s === 0 ? 0 : (tops[s] ?? block + FRAME_RING) - FRAME_RING));
  const startsKey = frameStarts.join(',');
  const columns = useMemo(() => {
    return masonry(allSingles.length, [...Array<number>(singleCols).fill(0), ...frameStarts], pitch);
  }, [allSingles.length, singleCols, startsKey, pitch]);
  const column = (indexes: number[], i: number) => {
    // A frame column that starts above the frames' bottom is pulled up into its free cells.
    const start = i >= singleCols ? frameStarts[i - singleCols] : undefined;
    return (
      <div class="rgb-mcol" key={i} style={start !== undefined && start < block ? { marginTop: `${start - block}px` } : undefined}>
        {indexes.map((k) => thumb(allSingles[k]))}
      </div>
    );
  };
  const showPaginator = !!state && state.phase !== 'error' && (posts.length > 0 || page > 1);
  // `start`: first column of a right-aligned row's first frame; `row`: the row's index (data-row, read by remeasure).
  const renderFrame = ({ index, span, scroll }: PackedFrame, row: number, start?: number) => {
    const group = split!.groups[index];
    const n = group.posts.length;
    const profile = state?.users[group.user.toLowerCase()];
    const avatar = avatarUrl(profile);
    // Frames that show all their posts omit "N here"; scrolling frames (more posts than columns) show it.
    const hereCount = scroll ? n : null;
    const display = typeof profile?.name === 'string' && profile.name && profile.name !== group.user ? profile.name : undefined;
    // Tooltip of the name: display name and/or profile description.
    const tip = [display, creatorDescription(profile)].filter(Boolean).join('\n\n') || undefined;
    return (
      <div
        key={group.user.toLowerCase()}
        data-row={row}
        class={`rgb-creator-row${scroll ? ' scroll' : ''}${span >= 3 ? ' wide' : ''}`}
        style={{ gridColumn: start ? `${start} / span ${span}` : `span ${span}`, '--span': span, '--n': n }}
      >
        <div class="rgb-creator-head">
          <span class="rgb-creator-id">
            {avatar && <img class="rgb-creator-avatar" src={avatar} alt="" loading="lazy" />}
            <a href={hrefFor({ name: 'user', user: group.user, tags, page: 1 })} title={tip}>{group.user}</a>
            {profile?.verified === true && <span class="rgb-verified" title="Verified creator">✓</span>}
          </span>
          <span class="rgb-creator-actions">
            <FollowButton name={group.user} compact />
            <button type="button" class="rgb-mini" title={`Hide every post by ${group.user}`} onClick={() => blacklistCreator(group.user)}>Block</button>
          </span>
          <span class="muted rgb-creator-stats" title={creatorStats(profile, n)}>
            <span class="full">{creatorStats(profile, hereCount)}</span>
            <span class="short">{creatorStats(profile, hereCount, true)}</span>
          </span>
        </div>
        <div class="rgb-creator-strip">
          {group.posts.map(thumb)}
        </div>
      </div>
    );
  };

  return (
    <>
      {(aliased.applied.length > 0 || merged.applied.length > 0) && (
        <p class="muted rgb-note rgb-alias-note">
          {aliased.applied.length > 0 && (
            <>
              {'Searching '}
              {aliased.applied.map((a) => toTagTerm(a.to)).join(', ')}
              {' for '}
              {aliased.applied.map((a) => toTagTerm(a.from)).join(', ')}.
              {merged.applied.length > 0 && ' '}
            </>
          )}
          {mergeNote(merged.applied, mergeIndex)}
        </p>
      )}
      {notice}
      {validation?.kind === 'ok' && !state && <p class="rgb-progress">Loading…</p>}
      {hiddenMessage && (
        <p class="rgb-progress">
          {hiddenMessage}{' '}
          <button type="button" class="link-btn" onClick={() => pipeline.setFiltersOff(true)}>Show them anyway</button>
          {' · '}
          <a href={hrefFor({ name: 'settings' })}>Filter settings</a>
        </p>
      )}
      {pipeline.filtersOff && (
        <p class="muted rgb-note rgb-filters-off">
          Filters are off for this page.{' '}
          <button type="button" class="link-btn" onClick={() => pipeline.setFiltersOff(false)}>Turn back on</button>
        </p>
      )}
      {state && progress && (!hiddenMessage || state.phase === 'paused') && (
        <p class={state.phase === 'error' ? 'rgb-progress error' : 'rgb-progress'}>
          {progress}
          {state.phase === 'paused' && <> <button type="button" onClick={grid.rescan}>Keep scanning</button></>}
          {state.phase === 'error' && <> <button type="button" onClick={grid.rescan}>Retry</button></>}
        </p>
      )}
      {query.pageSort && (
        <p class="muted rgb-note">
          {pageSortAlias(query, query.pageSort)} sorts within this page; RedGifs can't sort a search by {query.pageSort.split('-')[0]}.
        </p>
      )}
      {split && split.groups.length > 0 ? (
        <>
        <div class={singleCols > 0 ? 'rgb-split side' : 'rgb-split'} ref={splitRef} style={{ '--fc': frameCols, '--sc': singleCols }}>
          {singleCols > 0 && <div class="rgb-split-singles">{columns.slice(0, singleCols).map(column)}</div>}
          <div class="rgb-split-right">
            <div class="rgb-split-frames" ref={framesRef}>
              {keptRows.flatMap((r, ri) => r.frames.map((f, fi) => renderFrame(f, ri, fi === 0 && r.free > 0 ? r.free + 1 : undefined)))}
            </div>
            <div class="rgb-split-under">{columns.slice(singleCols).map((c, i) => column(c, singleCols + i))}</div>
          </div>
        </div>
        {tailRows.length > 0 && (
          <div class="rgb-split-tail" ref={tailRef} style={{ '--tc': effCols }}>
            {tailRows.flatMap((r, ri) => r.frames.map((f) => renderFrame(f, ri)))}
          </div>
        )}
        </>
      ) : (
        <div class="thumb-grid rgb-listing">{posts.map(thumb)}</div>
      )}
      {showPaginator && state && (
        <Paginator href={(p) => linkTo(tags, p)} current={page} knownPages={state.knownPages} lastPage={state.lastPage} />
      )}
    </>
  );
}
