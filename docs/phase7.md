# Phase 7 contract — inline player (goal for 1.0)

A player panel beside the grid, fed from a queue. Wide layout only (the sidebar beside the posts,
> 800px); nothing on phones or the stacked layout, where the panel is hidden and thumbnails behave as
now. Agreed 2026-12-05.

## Layout
- Rendered once in `Layout` (above the routed pages), so playback and the queue survive page changes
  (the router uses `history.pushState`, no reloads). `Layout` wraps the page in a flex row:
  `[page columns (flex 1)] [player panel]`. The main column shrinks, so the grid's existing column
  measurement (whole columns, at most `--max-cols`) keeps working unchanged.
- Width: the panel takes the space left over after the grid's whole columns, plus `playerCols` (k >= 0)
  extra columns taken from the grid. Minimum panel width 320px: k grows automatically when the leftover
  is smaller. The grid always keeps at least 2 columns. Pure helper
  `playerWidth({ mainWidth, thumb, gap, maxCols, k, minWidth })` → `{ cols, width }`, unit-tested.
- A drag handle on the panel's left edge changes k in whole-column steps (pointer events, snaps while
  dragging); k is stored in settings. Double-click on the handle resets k to 0.
- On pages without the grid (post page, settings, wiki) the panel keeps the same width. When the post
  page's own video plays, the panel pauses (one sound source at a time).

## Settings (src/store/settings.ts)
- `playerOn: boolean` (default false), `playerCols: number` (k, default 0, sanitized to 0..8),
  `playerMode: 'order' | 'repeat-all' | 'repeat-one' | 'shuffle'` (default 'order'),
  `imageSeconds: number` (default 6, 2..30).
- Toggle: a "Player" checkbox in the Display panel / Settings Display section, and the `p` key.

## Queue store (src/store/queue.ts, pure logic + persistence)
- `QueueItem` = the `Gif` as received (id, urls, poster, userName, type, duration, width, height,
  tags). Items are unique by id (adding a queued id moves nothing and returns false).
- State `{ items: QueueItem[], current: number (-1 = none), played: string[] (shuffle round) }` in
  localStorage `rgb:queue` (read defensively, cap 1000 items), synced across tabs via the storage
  event (the list and mode; each tab keeps its own playing position).
- Operations (pure, tested): add(items, at end | next), remove(id), move(from, to), clear(),
  select(index), next(mode, rng) / prev(), replace(items).
- next(): 'order' → index + 1, stop at the end; 'repeat-all' → wrap to 0; 'repeat-one' → same index
  (the button / `n` still advances); 'shuffle' → random item not yet in `played` (rng injected for
  tests), new round when all played.

## Player panel (src/ui/player/)
- Video: `<video>` with the HD url (SD fallback on error), muted state remembered per tab, autoplay
  next on `ended`. Images: shown `imageSeconds`, then next. Poster while loading.
- A media URL that fails (403 / 404) → refetch the gif by id once (`GET v2/gifs/{id}`), then skip.
- Controls: previous, play/pause, next, mode (order / repeat all / repeat one / shuffle), mute,
  "open post page" link, creator link.
- Queue list under the video: small thumbnails with creator name and duration; click to play, drag to
  reorder, × to remove, the current item highlighted and kept scrolled into view. Header with count,
  Clear, Load…, Save….

## Thumbnail integration
- Hover button "+ queue" on every `.thumb` (next to the favourite button); queued thumbnails show a
  small marker.
- While the panel is on (and shown): a plain left click on a thumbnail plays it now (adds it after the
  current item if not queued, then selects it). Middle-click, ctrl/cmd/shift-click and the post page
  link keep opening the post page.
- Keys (registered in src/ui/shortcuts.ts, listed in the `?` help): `p` toggle player, `q` queue the
  hovered thumbnail, `n` next, `b` previous. Ignored in text fields like the others.

## Load and save
- Load… (logged in): Favourites, or one of the user's sets (list from `collections()`). Choice of
  Replace or Append. Pages are fetched lazily: the first page now, the next when the queue is within 3
  items of the loaded end (likedFeed / collectionGifs, normal request queue and budget).
- Save… (logged in): "Save queue as set" → name field (+ private/public, default private) →
  `createCollection`, then `addToCollection` per item, one at a time through the request queue, with
  progress and a Stop button. Confirm first when the queue has more than 50 items (one request each).
- Logged out: Save stores a named local queue (`rgb:saved-queues`, name → items, up to 20 queues of
  1000 items); Load lists those. Logged in, both lists are shown.

## Milestones
1. Queue store + pure logic + settings + tests.
2. Panel layout, width helper, drag handle, toggle (empty panel).
3. Player and controls, modes, queue list.
4. Thumbnail integration (+ queue, click to play, keys).
5. Load favourites / sets, save as set, local named queues.
Each milestone ships as a dev build for the user to try (four-part version bump).
