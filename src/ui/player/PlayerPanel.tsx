import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { RedgifsApi } from '../../api/client';
import { hrefFor } from '../../router';
import {
  advance,
  clearQueue,
  getQueue,
  moveItem,
  playNow,
  previous,
  removeItem,
  selectIndex,
  setQueue,
  subscribeQueue,
  updateItem,
  type QueueState,
} from '../../store/queue';
import { getSettings, subscribeSettings, updateSettings, type PlayerMode } from '../../store/settings';
import { useSubscription } from '../hooks';
import { onPlayer, setPanelShown, type PlayerCommand } from './bus';
import { formatDuration, mediaFor, nextMode } from './media';

interface Props {
  width: number;
  /** Requested extra columns (settings.playerCols). */
  k: number;
  /** thumb + gap in px: one drag step. */
  unit: number;
  /** Reports the live drag value (null when not dragging) so the layout follows the pointer. */
  onDrag: (k: number | null) => void;
  /** For re-fetching a post whose media urls stopped working. */
  api: RedgifsApi;
}

const MAX_K = 8;
const MUTED_KEY = 'rgb:player-muted';

function readMuted(): boolean {
  try { return sessionStorage.getItem(MUTED_KEY) === '1'; } catch { return false; }
}
function writeMuted(on: boolean): void {
  try { sessionStorage.setItem(MUTED_KEY, on ? '1' : '0'); } catch { /* storage blocked: keep it in memory only */ }
}

const MODE_INFO: Record<PlayerMode, { title: string; icon: ComponentChildren }> = {
  order: { title: 'Play in order', icon: <path d="M2 8h9M8 4.5L11.5 8 8 11.5M14 4v8" /> },
  'repeat-all': { title: 'Repeat all', icon: <path d="M3 8V7a2 2 0 012-2h7M10 2.5L12.5 5 10 7.5M13 8v1a2 2 0 01-2 2H4M6 13.5L3.5 11 6 8.5" /> },
  'repeat-one': { title: 'Repeat one', icon: <path d="M3 8V7a2 2 0 012-2h7M10 2.5L12.5 5 10 7.5M13 8v1a2 2 0 01-2 2H4M6 13.5L3.5 11 6 8.5M7.2 7.4l1.1-.9v3.6" /> },
  shuffle: { title: 'Shuffle', icon: <path d="M1.5 4.5H4c3 0 4 7 7 7h2M1.5 11.5H4c1.2 0 2-1 2.7-2.3M9.3 6.8C10 5.5 10.7 4.5 12 4.5h1M11.5 2.5l2 2-2 2M11.5 9.5l2 2-2 2" /> },
};

function Icon({ children, filled = false }: { children: ComponentChildren; filled?: boolean }) {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill={filled ? 'currentColor' : 'none'} stroke={filled ? 'none' : 'currentColor'} stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">
      {children}
    </svg>
  );
}

/** Per-post retry bookkeeping so a broken item can never loop. */
interface Attempts { sd: boolean; refetched: boolean }

/** The player panel: media + controls on top, the queue list below. The left-edge handle resizes in whole columns. */
/** Queue card thumbnail width: 72px tall, as wide as the post's shape needs (at most 72px), so portrait
 * thumbnails get no side bars. */
const QUEUE_THUMB = 72;
function thumbWidth(g: { width?: number; height?: number }): number {
  const w = Number(g.width), h = Number(g.height);
  if (!(w > 0) || !(h > 0)) return QUEUE_THUMB;
  return Math.max(24, Math.min(QUEUE_THUMB, Math.round((QUEUE_THUMB * w) / h)));
}

export function PlayerPanel({ width, k, unit, onDrag, api }: Props) {
  useSubscription(subscribeQueue);
  useSubscription(subscribeSettings);
  const queue = getQueue();
  const { playerMode: mode, imageSeconds } = getSettings();
  const count = queue.items.length;
  const item = queue.items[queue.current];
  const itemId = item?.id;
  const media = item ? mediaFor(item) : null;

  const drag = useRef<{ x: number; k: number; live: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  /** Seek bar: playback position and length of the current video (seconds). */
  const [pos, setPos] = useState({ t: 0, d: 0 });
  const seeking = useRef(false);
  const [muted, setMuted] = useState(readMuted);
  /** Bumped to restart the same item (repeat-one, a refetch) by remounting its element. */
  const [round, setRound] = useState(0);
  /** Set when the next item shown should start playing (a user pick or an automatic advance). */
  const wantPlay = useRef(false);
  const attempts = useRef(new Map<string, Attempts>());
  /** Consecutive items skipped because they would not load; stops a queue of dead links from spinning. */
  const skips = useRef(0);
  /** A fallback url in use for the current item (sd after hd failed). */
  const [override, setOverride] = useState<{ id: string; src: string } | null>(null);
  const src = media ? (override && override.id === itemId ? override.src : media.src) : undefined;

  const kAt = (x: number) => {
    const d = drag.current!;
    return Math.min(MAX_K, Math.max(0, d.k + Math.round((d.x - x) / unit)));
  };

  /** Store a new queue state (the user picked something: play it). */
  const pick = (next: QueueState) => {
    wantPlay.current = true;
    skips.current = 0;
    // Same POST (not the same index: replacing a temporary item puts the new post at the old index,
    // and its <video> is only mounted on the next render, where the effect below starts it).
    const prev = getQueue();
    const same = next.items[next.current]?.id === prev.items[prev.current]?.id;
    setQueue(next);
    if (same) startNow();
  };

  // Commands from thumbnails and keys (see bus.ts); always runs the latest closures.
  const handle = useRef<(cmd: PlayerCommand) => void>(() => {});
  handle.current = (cmd) => {
    if (cmd.type === 'play-now') pick(playNow(getQueue(), cmd.gif));
    else if (cmd.type === 'next') pick(advance(getQueue(), getSettings().playerMode, { manual: true }));
    else pick(previous(getQueue(), getSettings().playerMode));
  };
  useEffect(() => {
    setPanelShown(true);
    const off = onPlayer((cmd) => handle.current(cmd));
    return () => { off(); setPanelShown(false); };
  }, []);

  /** Play the current element right away (same item picked again). */
  const startNow = () => {
    wantPlay.current = false;
    if (media?.kind === 'video') {
      const v = videoRef.current;
      if (v) void v.play().catch(() => setPlaying(false));
    } else setPlaying(true);
  };

  // A different item (or a restart) is on screen: start it if it was asked for, otherwise stay paused.
  useEffect(() => {
    const go = wantPlay.current;
    wantPlay.current = false;
    if (!itemId) { setPlaying(false); return; }
    if (media?.kind === 'image') { setPlaying(go); return; }
    setPlaying(false);
    const v = videoRef.current;
    if (go && v) void v.play().catch(() => setPlaying(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId, round]);

  const syncPos = (force = false) => {
    const v = videoRef.current;
    if (!v || (seeking.current && !force)) return;
    setPos({ t: v.currentTime || 0, d: Number.isFinite(v.duration) && v.duration > 0 ? v.duration : Number(item?.duration) || 0 });
  };
  useEffect(() => { setPos({ t: 0, d: Number(item?.duration) || 0 }); }, [itemId, round]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = muted;
  }, [muted, itemId, round]);

  /** The item finished (video ended / image time up). */
  const finished = () => {
    const state = getQueue();
    const next = advance(state, getSettings().playerMode, { manual: false });
    if (next === state) { setPlaying(false); return; } // end of the queue in 'order'
    wantPlay.current = true;
    if (next.current === state.current) setRound((r) => r + 1); // same item again
    else setQueue(next);
  };

  // Images: advance after imageSeconds of playing time.
  useEffect(() => {
    if (media?.kind !== 'image' || !playing) return;
    const t = setTimeout(finished, imageSeconds * 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId, round, playing, imageSeconds, media?.kind]);

  /** Skip an item that cannot be loaded (never wraps back onto itself, never spins on a dead queue). */
  const skip = () => {
    const state = getQueue();
    skips.current += 1;
    const next = skips.current > state.items.length ? state : advance(state, getSettings().playerMode === 'repeat-one' ? 'repeat-all' : getSettings().playerMode, { manual: true });
    if (next === state || next.current === state.current) { setPlaying(false); return; }
    wantPlay.current = true;
    setQueue(next);
  };

  const onMediaError = () => {
    if (!item || !media) return;
    const id = item.id;
    const a = attempts.current.get(id) ?? { sd: false, refetched: false };
    attempts.current.set(id, a);
    if (!a.sd && media.fallback && src !== media.fallback) {
      a.sd = true;
      wantPlay.current = playing || wantPlay.current;
      setOverride({ id, src: media.fallback });
      setRound((r) => r + 1);
      return;
    }
    if (!a.refetched) {
      a.refetched = true;
      const resume = playing || wantPlay.current;
      api.getGif(id).then(({ gif }) => {
        setQueue(updateItem(getQueue(), gif));
        if (getQueue().items[getQueue().current]?.id !== id) return;
        wantPlay.current = resume;
        setOverride(null);
        setRound((r) => r + 1);
      }, () => {
        if (getQueue().items[getQueue().current]?.id === id) skip();
      });
      return;
    }
    skip();
  };

  // One sound at a time: another unmuted <video> on the page (not a hover preview) pauses the panel.
  useEffect(() => {
    const onPlay = (e: Event) => {
      const t = e.target;
      if (!(t instanceof HTMLVideoElement) || t === videoRef.current || t.muted || t.closest('.thumb')) return;
      const mine = videoRef.current;
      if (mine && !mine.paused) mine.pause();
      setPlaying(false);
    };
    document.addEventListener('play', onPlay, true);
    return () => document.removeEventListener('play', onPlay, true);
  }, []);

  // Keep the current row in view.
  useEffect(() => {
    listRef.current?.querySelector('.pl-row.current')?.scrollIntoView({ block: 'nearest' });
  }, [itemId, count]);

  const togglePlay = () => {
    if (!item) {
      if (count) pick(selectIndex(getQueue(), 0));
      return;
    }
    if (media?.kind === 'video') {
      const v = videoRef.current;
      if (!v) return;
      if (v.paused) void v.play().catch(() => setPlaying(false));
      else v.pause();
    } else setPlaying(!playing);
  };
  const toggleMute = () => {
    const on = !muted;
    writeMuted(on);
    setMuted(on);
  };

  // Drag and drop reordering.
  const dragFrom = useRef(-1);
  /** The press that may become a drag started on a row's × button: no drag then. */
  const fromRemove = useRef(false);
  const [dropAt, setDropAt] = useState(-1);
  const endDrag = () => { dragFrom.current = -1; setDropAt(-1); };

  const modeInfo = MODE_INFO[mode];

  return (
    <aside class="rgb-dock" style={{ width: `${width}px` }}>
      <div
        class={`rgb-dock-handle${dragging ? ' dragging' : ''}`}
        title="Drag to resize; double-click to reset"
        onPointerDown={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, k, live: k };
          setDragging(true);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          drag.current.live = kAt(e.clientX);
          onDrag(drag.current.live);
        }}
        onPointerUp={(e) => {
          if (!drag.current) return;
          const live = kAt(e.clientX);
          drag.current = null;
          setDragging(false);
          onDrag(null);
          if (live !== k) updateSettings({ playerCols: live });
        }}
        onPointerCancel={() => {
          drag.current = null;
          setDragging(false);
          onDrag(null);
        }}
        onDblClick={() => updateSettings({ playerCols: 0 })}
      />
      <h2>Player <span class="muted">{count ? `Queue: ${count}` : 'Queue is empty'}</span></h2>

      <div class="pl-media">
        {item && media && media.kind === 'video' && (
          <video
            key={`${item.id}:${round}`}
            ref={videoRef}
            src={src}
            poster={media.poster}
            muted={muted}
            playsInline
            preload="auto"
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onPlaying={() => { skips.current = 0; }}
            onEnded={finished}
            onTimeUpdate={() => syncPos()}
            onLoadedMetadata={() => syncPos(true)}
            onDurationChange={() => syncPos(true)}
            onError={onMediaError}
            onClick={togglePlay}
          />
        )}
        {item && media && media.kind === 'image' && (
          <img key={`${item.id}:${round}`} src={src} alt="" onLoad={() => { skips.current = 0; }} onError={onMediaError} onClick={togglePlay} />
        )}
        {!item && <div class="pl-nomedia muted">{count ? 'Pick an item from the queue' : 'Nothing queued'}</div>}
      </div>

      {item && media?.kind === 'video' && (
        <div class="pl-seekrow">
          <span class="pl-time muted">{formatDuration(pos.t)}</span>
          <input
            type="range"
            class="pl-seek"
            min={0}
            max={pos.d || 1}
            step={0.1}
            value={Math.min(pos.t, pos.d || 1)}
            style={{ '--p': `${pos.d > 0 ? Math.min(100, (pos.t / pos.d) * 100) : 0}%` }}
            aria-label="Seek"
            onPointerDown={() => { seeking.current = true; }}
            onPointerUp={() => { seeking.current = false; syncPos(); }}
            onPointerCancel={() => { seeking.current = false; }}
            onInput={(e) => {
              const t = Number((e.currentTarget as HTMLInputElement).value);
              const v = videoRef.current;
              if (v && Number.isFinite(t)) v.currentTime = t;
              setPos((p) => ({ ...p, t }));
            }}
          />
          <span class="pl-time muted">{formatDuration(pos.d)}</span>
        </div>
      )}

      <div class="pl-controls">
        <button type="button" class="pl-btn" title="Previous" disabled={!count} onClick={() => pick(previous(getQueue(), getSettings().playerMode))}>
          <Icon filled><path d="M3 3h2v10H3zM13 3v10L6 8z" /></Icon>
        </button>
        <button type="button" class="pl-btn" title={playing ? 'Pause' : 'Play'} disabled={!count} onClick={togglePlay}>
          {playing ? <Icon filled><path d="M3 2h4v12H3zM9 2h4v12H9z" /></Icon> : <Icon filled><path d="M4 2v12l10-6z" /></Icon>}
        </button>
        <button type="button" class="pl-btn" title="Next" disabled={!count} onClick={() => pick(advance(getQueue(), getSettings().playerMode, { manual: true }))}>
          <Icon filled><path d="M11 3h2v10h-2zM3 3v10l7-5z" /></Icon>
        </button>
        <button type="button" class="pl-btn" title={`${modeInfo.title} (click to change)`} onClick={() => updateSettings({ playerMode: nextMode(mode) })}>
          <Icon>{modeInfo.icon}</Icon>
        </button>
        <button type="button" class={`pl-btn${muted ? ' on' : ''}`} title={muted ? 'Unmute' : 'Mute'} aria-pressed={muted} onClick={toggleMute}>
          <Icon>
            <path d="M2 6h3l4-3v10l-4-3H2z" fill="currentColor" />
            {muted ? <path d="M11.5 6l3 4M14.5 6l-3 4" /> : <path d="M11.5 5.5a3.5 3.5 0 010 5" />}
          </Icon>
        </button>
        {item && (
          <span class="pl-links">
            <a href={hrefFor({ name: 'user', user: item.userName, tags: '', page: 1 })} title="Creator">{item.userName}</a>
            <a href={hrefFor({ name: 'post', id: item.id, q: '', page: 1, src: '' })} title="Open the post page">open post</a>
          </span>
        )}
      </div>

      <div class="pl-listhead">
        <span>Queue ({count})</span>
        <button
          type="button"
          class="link-btn"
          disabled={!count}
          onClick={() => {
            if (count > 10 && !window.confirm(`Remove all ${count} items from the queue?`)) return;
            setQueue(clearQueue());
          }}
        >
          Clear
        </button>
      </div>
      <div class="pl-list" ref={listRef} onDragLeave={(e) => { if (e.target === e.currentTarget) setDropAt(-1); }}>
        {count === 0 && <p class="muted pl-empty">Queue is empty. Hover a thumbnail and press + to add it.</p>}
        {queue.items.map((g, i) => (
          <div
            key={g.id}
            class={`pl-row${i === queue.current ? ' current' : ''}${g.id === queue.transient ? ' temp' : ''}${dropAt === i ? ' drop-before' : ''}${dropAt === count && i === count - 1 ? ' drop-after' : ''}`}
            draggable
            onMouseDown={(e) => { fromRemove.current = !!(e.target as HTMLElement).closest('.pl-remove'); }}
            onDragStart={(e) => {
              if (fromRemove.current) { e.preventDefault(); return; }
              dragFrom.current = i;
              if (e.dataTransfer) {
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', g.id);
              }
            }}
            onDragOver={(e) => {
              if (dragFrom.current < 0) return;
              e.preventDefault();
              if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              // Cards in a grid: the left / right half of a card drops before / after it.
              setDropAt(e.clientX > r.left + r.width / 2 ? i + 1 : i);
            }}
            onDrop={(e) => {
              e.preventDefault();
              const from = dragFrom.current;
              const at = dropAt;
              endDrag();
              if (from < 0 || at < 0) return;
              const to = at > from ? at - 1 : at;
              if (to !== from) setQueue(moveItem(getQueue(), from, to));
            }}
            onDragEnd={endDrag}
            onClick={() => pick(selectIndex(getQueue(), i))}
          >
            <span class="pl-thumb" style={{ width: `${thumbWidth(g)}px` }}>{g.urls.thumbnail && <img src={g.urls.thumbnail} alt="" draggable={false} loading="lazy" />}</span>
            <span class="pl-meta">
              <button
                type="button"
                class="link-btn pl-remove"
                title="Remove from the queue"
                draggable={false}
                onClick={(e) => {
                  e.stopPropagation();
                  const state = getQueue();
                  if (g.id === state.items[state.current]?.id && playing) wantPlay.current = true;
                  setQueue(removeItem(state, g.id));
                }}
              >
                × Remove
              </button>
              <span class="pl-name" title={g.userName}>{g.userName}</span>
              <span class="pl-dur muted">{g.type === 2 ? 'image' : formatDuration(g.duration)}</span>
            </span>
          </div>
        ))}
      </div>
    </aside>
  );
}
