import type { Gif } from '../../api/types';
import { PLAYER_MODES, type PlayerMode } from '../../store/settings';

export interface PlayerMedia {
  kind: 'video' | 'image';
  src: string | undefined;
  /** Tried when `src` fails to load (SD for a video whose HD failed). */
  fallback: string | undefined;
  poster: string | undefined;
}

/** What the player shows for a post: videos use hd (sd as fallback), images hd ?? sd ?? thumbnail. */
export function mediaFor(gif: Gif): PlayerMedia {
  const u = gif.urls;
  if (gif.type === 2) {
    const src = u.hd ?? u.sd ?? u.thumbnail;
    const fallback = [u.sd, u.thumbnail].find((x) => x && x !== src);
    return { kind: 'image', src, fallback, poster: undefined };
  }
  const src = u.hd ?? u.sd;
  return { kind: 'video', src, fallback: u.hd && u.sd && u.sd !== u.hd ? u.sd : undefined, poster: u.poster ?? u.thumbnail };
}

/** The mode after `mode` in the button cycle: order → repeat-all → repeat-one → shuffle → order. */
export function nextMode(mode: PlayerMode): PlayerMode {
  const i = PLAYER_MODES.indexOf(mode);
  return PLAYER_MODES[(i + 1) % PLAYER_MODES.length];
}

/** "0:07", "1:05", "12:00". */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
