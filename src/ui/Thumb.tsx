import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Gif } from '../api/types';
import { favoriteScore } from '../search/match';
import { hrefFor, type PostSrc } from '../router';
import { useAccount, useAccountToggle } from './account';
import { LOGIN_URL } from './accountHelpers';
import { canHoverPreview, previewSrc, schedulePreview } from './hoverPreview';
import { registerTouchPreview } from './touchPreview';
import { addItems, getQueue, keepItem, removeItem, selectIndex, setQueue, subscribeQueue } from '../store/queue';
import { getSettings, subscribeSettings } from '../store/settings';
import { useSubscription } from './hooks';
import { isPanelShown, sendPlayer } from './player/bus';
import { clearHovered, setHovered } from './player/hovered';
import { isPlainClick } from './clicks';
import { formatCount, formatDuration, tagToken } from './format';

export function scoreColor(score: number): string {
  return `hsl(${Math.round((score / 100) * 120)} 82% 56%)`;
}

interface ThumbProps {
  gif: Gif;
  /** Search the thumb was shown for; carried in the post link (`?q=`). */
  q?: string;
  /** Grid page the thumb was shown on; carried in the post link (`?page=`) when > 1. */
  page?: number;
  /** Stream the grid came from (creator / pool); carried in the post link (`?src=`). */
  src?: PostSrc;
  /** Extra control under the stats (e.g. "remove" in a set's edit mode). */
  action?: ComponentChildren;
}

/** The ♥ overlay: hover to show, always visible when liked. Needs the account context. */
function FavoriteHeart({ id }: { id: string }) {
  const account = useAccount();
  const fav = useAccountToggle(account?.likes ?? null, id, 'favorite');
  if (!account) return null;
  return (
    <>
      <button
        type="button"
        class={`thumb-fav${fav.on ? ' on' : ''}`}
        aria-pressed={fav.on}
        title={fav.on ? 'Remove from your RedGifs favorites' : 'Add to your RedGifs favorites'}
        onClick={() => { void fav.toggle(); }}
      >
        {fav.on ? '♥' : '♡'}
      </button>
      {fav.note && (
        <span class={`thumb-note ${fav.note.kind}`} role="status">
          {fav.note.kind === 'login'
            ? <a href={LOGIN_URL} target="_blank" rel="noopener noreferrer">{fav.note.text}</a>
            : fav.note.text}
        </span>
      )}
    </>
  );
}

let queuedCache: Set<string> | null = null;
let queueHooked = false;
/** Ids queued for good (not the temporary click-played one); parsed once per queue change, shared by every thumbnail. */
function queuedIds(): Set<string> {
  if (!queueHooked) {
    queueHooked = true;
    subscribeQueue(() => { queuedCache = null; });
  }
  return (queuedCache ??= (() => { const q = getQueue(); return new Set(q.items.filter((i) => i.id !== q.transient).map((i) => i.id)); })());
}

/** "+ queue" overlay (top-left): only while the player is on; stays visible as ✓ once queued. */
function QueueButton({ gif }: { gif: Gif }) {
  useSubscription(subscribeSettings);
  useSubscription(subscribeQueue);
  if (!getSettings().playerOn) return null;
  const queued = queuedIds().has(gif.id);
  return (
    <button
      type="button"
      class={`thumb-queue${queued ? ' on' : ''}`}
      aria-pressed={queued}
      title={queued ? 'Remove from the player queue' : 'Add to the player queue'}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const state = getQueue();
        if (queued) { setQueue(removeItem(state, gif.id)); return; }
        if (state.transient === gif.id) { setQueue(keepItem(state, gif.id)); return; }
        const next = addItems(state, [gif], 'end').state;
        // First item of an empty queue: show it (paused) so the panel isn't blank.
        setQueue(state.items.length === 0 ? selectIndex(next, 0) : next);
      }}
    >
      {queued ? '✓' : '+'}
    </button>
  );
}

export function Thumb({ gif, q = '', page = 1, src: postSrc = '', action }: ThumbProps) {
  const tags = gif.tags.map(tagToken).join(' ');
  const date = new Date(gif.createDate * 1000).toISOString().slice(0, 10);
  const title = `${tags}\nby ${gif.userName} on ${date}`;
  const src = gif.urls.thumbnail ?? gif.urls.poster;
  const score = favoriteScore(gif);
  const videoSrc = previewSrc(gif);
  const [playing, setPlaying] = useState(false);
  const cancel = useRef<(() => void) | null>(null);
  const stopPreview = () => { cancel.current?.(); cancel.current = null; };
  const startPreview = () => {
    if (!videoSrc || cancel.current || !canHoverPreview()) return;
    cancel.current = schedulePreview(() => {
      setPlaying(true);
      return () => setPlaying(false);
    });
  };
  useEffect(() => stopPreview, []);
  const link = useRef<HTMLAnchorElement>(null);
  // Touch hold-to-preview (see touchPreview.ts) starts the video through this.
  useEffect(() => {
    if (!videoSrc || !link.current) return;
    return registerTouchPreview(link.current, () => {
      setPlaying(true);
      return () => setPlaying(false);
    });
  }, [videoSrc]);
  return (
    <article class="thumb">
      <a ref={link} href={hrefFor({ name: 'post', id: gif.id, q, page, src: postSrc })} style={gif.avgColor ? { background: gif.avgColor } : undefined} onMouseEnter={() => { setHovered(gif); startPreview(); }}
        onMouseLeave={() => { clearHovered(gif); stopPreview(); }}
        onClick={(e) => {
          // Player on screen: a plain click plays the post there instead of opening its page.
          if (!isPanelShown() || !isPlainClick(e)) return;
          e.preventDefault();
          e.stopPropagation();
          sendPlayer({ type: 'play-now', gif });
        }}>
        {src && <img src={src} draggable={false} loading="lazy" alt={tags} title={title} />}
        {playing && videoSrc && <video class="thumb-preview" src={videoSrc} muted loop autoplay playsInline preload="none" />}
      </a>
      <QueueButton gif={gif} />
      <FavoriteHeart id={gif.id} />
      <div class="thumb-stats">
        <span class="score" title="Score: favourites per view vs. a typical post; 50 = typical, +25 = twice as many" style={score === null ? undefined : { color: scoreColor(score) }}>
          {score === null ? '–' : `↑${score}`}
        </span>
        <span title="Likes">♥ {formatCount(gif.likes)}</span>
        <span title="Views">▶ {formatCount(gif.views)}</span>
        {gif.type === 2 ? <span title="Image">img</span> : <span title="Duration">{formatDuration(gif.duration)}</span>}
      </div>
      {action}
    </article>
  );
}
