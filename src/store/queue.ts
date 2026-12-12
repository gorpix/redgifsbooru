import type { Gif } from '../api/types';
import type { PlayerMode } from './settings';
import { createChannel, defaultStorage, readJson, writeJson, type KeyValueStorage } from './storage';

/** A queued post: the Gif as received from the API. */
export type QueueItem = Gif;

export interface QueueState {
  items: QueueItem[];
  /** Index of the playing item; -1 = none. */
  current: number;
  /** Ids already played in the current shuffle round (per tab, never stored). */
  played: string[];
  /** Id of a post started by clicking its thumbnail: queued only until another item becomes current (unless kept). */
  transient: string | null;
}

export const QUEUE_KEY = 'rgb:queue';
export const SAVED_QUEUES_KEY = 'rgb:saved-queues';
export const MAX_QUEUE_ITEMS = 1000;
export const MAX_SAVED_QUEUES = 20;

export const EMPTY_QUEUE: QueueState = { items: [], current: -1, played: [], transient: null };

// ---------------------------------------------------------------------------
// Pure logic. Every function returns a new state and never mutates its input.
// ---------------------------------------------------------------------------

/** Items with an id not seen before (also within the list itself). */
function dedupe(items: readonly QueueItem[], taken: ReadonlySet<string> = new Set()): QueueItem[] {
  const seen = new Set(taken);
  const out: QueueItem[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

function withPlayed(played: readonly string[], id: string | undefined): string[] {
  return id === undefined || played.includes(id) ? [...played] : [...played, id];
}

export function addItems(state: QueueState, items: readonly QueueItem[], where: 'end' | 'next'): { state: QueueState; added: number } {
  const fresh = dedupe(items, new Set(state.items.map((i) => i.id)));
  // Explicitly adding the temporary item makes it permanent (counts as added).
  const keeps = state.transient !== null && items.some((i) => i.id === state.transient);
  if (!fresh.length) return { state: { ...state, items: [...state.items], played: [...state.played], transient: keeps ? null : state.transient }, added: keeps ? 1 : 0 };
  const at = where === 'next' ? Math.max(state.current, -1) + 1 : state.items.length;
  const next = [...state.items.slice(0, at), ...fresh, ...state.items.slice(at)];
  return { state: { items: next, current: state.current, played: [...state.played], transient: keeps ? null : state.transient }, added: fresh.length + (keeps ? 1 : 0) };
}

/** Makes the temporary item permanent (it stays queued). */
export function keepItem(state: QueueState, id: string): QueueState {
  return state.transient === id ? { ...state, transient: null } : state;
}

/** True when the post is queued for good (a temporary click-played item does not count). */
export function isQueued(state: QueueState, id: string): boolean {
  return id !== state.transient && state.items.some((i) => i.id === id);
}

/** Removes the temporary item once a different item is current. */
export function dropTransient(state: QueueState): QueueState {
  if (state.transient === null) return state;
  if (state.items[state.current]?.id === state.transient) return state;
  return { ...removeItem(state, state.transient), transient: null };
}

/** Play-now: queue the gif right after the current item when absent, then make it current. */
export function playNow(state: QueueState, gif: QueueItem): QueueState {
  const fresh = !state.items.some((i) => i.id === gif.id);
  const s = fresh ? addItems(state, [gif], 'next').state : state;
  // Selecting drops a previous temporary item (it is no longer current); the new one is then marked.
  const selected = selectIndex(s, s.items.findIndex((i) => i.id === gif.id));
  return fresh ? { ...selected, transient: gif.id } : selected;
}

export function removeItem(state: QueueState, id: string): QueueState {
  const index = state.items.findIndex((i) => i.id === id);
  if (index < 0) return state;
  const items = state.items.filter((_, i) => i !== index);
  let current = state.current;
  if (index < current) current -= 1;
  else if (index === current) current = items.length === 0 ? -1 : index < items.length ? index : index - 1;
  return { items, current, played: state.played.filter((p) => p !== id), transient: state.transient === id ? null : state.transient };
}

export function moveItem(state: QueueState, from: number, to: number): QueueState {
  const n = state.items.length;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from >= n) return state;
  const target = Math.min(Math.max(to, 0), n - 1);
  if (target === from) return state;
  const items = [...state.items];
  const [moved] = items.splice(from, 1);
  items.splice(target, 0, moved);
  let current = state.current;
  if (current === from) current = target;
  else if (current >= 0) {
    if (from < current && target >= current) current -= 1;
    else if (from > current && target <= current) current += 1;
  }
  return { items, current, played: [...state.played], transient: state.transient };
}

export function clearQueue(): QueueState {
  return { items: [], current: -1, played: [], transient: null };
}

/** Replaces the queued item with the same id by a fresh copy (e.g. new urls); unchanged when it is not queued. */
export function updateItem(state: QueueState, gif: QueueItem): QueueState {
  const index = state.items.findIndex((i) => i.id === gif.id);
  if (index < 0) return state;
  const items = [...state.items];
  items[index] = gif;
  return { items, current: state.current, played: [...state.played], transient: state.transient };
}

/** Makes item `i` (clamped into the list) current and marks it played. */
export function selectIndex(state: QueueState, i: number): QueueState {
  const n = state.items.length;
  if (n === 0 || !Number.isFinite(i)) return { ...state, current: -1, played: [...state.played] };
  const current = Math.min(Math.max(Math.trunc(i), 0), n - 1);
  return dropTransient({ items: state.items, current, played: withPlayed(state.played, state.items[current].id), transient: state.transient });
}

export function replaceItems(state: QueueState, items: readonly QueueItem[]): QueueState {
  void state;
  const list = dedupe(items);
  return { items: list, current: list.length ? 0 : -1, played: [], transient: null };
}

/** Next shuffle pick: its index and the played list it implies (a new round starts when everything was played). */
function pickShuffle(state: QueueState, rng: () => number): { index: number; played: string[] } {
  const n = state.items.length;
  if (n === 0) return { index: -1, played: [...state.played] };
  const cur = state.current >= 0 && state.current < n ? state.current : -1;
  if (n === 1) return { index: 0, played: withPlayed(state.played, state.items[0].id) };
  const curId = cur >= 0 ? state.items[cur].id : undefined;
  let played = withPlayed(state.played, curId);
  const free = (): number[] => {
    const out: number[] = [];
    state.items.forEach((item, i) => { if (i !== cur && !played.includes(item.id)) out.push(i); });
    return out;
  };
  let candidates = free();
  if (!candidates.length) {
    played = withPlayed([], curId);
    candidates = free();
  }
  const r = rng();
  const pick = candidates[Math.min(Math.max(Math.floor((Number.isFinite(r) ? r : 0) * candidates.length), 0), candidates.length - 1)];
  return { index: pick, played };
}

/**
 * Index of the item that follows the current one, or -1 for "nothing" (empty queue, or past the end in
 * 'order'). 'repeat-one' returns the current index (the next button handles it in `advance`).
 */
export function nextIndex(state: QueueState, mode: PlayerMode, rng: () => number = Math.random): number {
  const n = state.items.length;
  if (n === 0) return -1;
  switch (mode) {
    case 'order': {
      const i = state.current + 1;
      return i < n ? i : -1;
    }
    case 'repeat-all': return (state.current + 1) % n;
    case 'repeat-one': return state.current >= 0 && state.current < n ? state.current : 0;
    case 'shuffle': return pickShuffle(state, rng).index;
  }
}

/**
 * Moves `current` to the next item. `manual` is the next button / `n` key; automatic is the end of a
 * video or image. In 'repeat-one' a manual advance goes to the next item (wrapping), an automatic one stays.
 * At the end of the queue in 'order' the state is returned unchanged (playback stops there).
 */
export function advance(state: QueueState, mode: PlayerMode, { manual }: { manual: boolean }, rng: () => number = Math.random): QueueState {
  const n = state.items.length;
  if (n === 0) return state;
  if (mode === 'shuffle') {
    const { index, played } = pickShuffle(state, rng);
    return dropTransient({ items: state.items, current: index, played: withPlayed(played, state.items[index].id), transient: state.transient });
  }
  let index: number;
  if (mode === 'repeat-one' && manual) index = (state.current + 1) % n;
  else index = nextIndex(state, mode, rng);
  if (index < 0) return state;
  return dropTransient({ items: state.items, current: index, played: withPlayed(state.played, state.items[index].id), transient: state.transient });
}

/** The item before the current one; wraps to the last item in 'repeat-all' / 'shuffle', stays at 0 otherwise. */
export function previous(state: QueueState, mode: PlayerMode = 'order'): QueueState {
  const n = state.items.length;
  if (n === 0) return state;
  let index = state.current - 1;
  if (index < 0) index = mode === 'repeat-all' || mode === 'shuffle' ? n - 1 : 0;
  return dropTransient({ items: state.items, current: index, played: withPlayed(state.played, state.items[index].id), transient: state.transient });
}

// ---------------------------------------------------------------------------
// Persistence
// ---------------------------------------------------------------------------

const channel = createChannel([QUEUE_KEY]);
const savedChannel = createChannel([SAVED_QUEUES_KEY]);

/** Keeps objects with a string id and an object `urls`; unique by id; capped. */
function readItems(raw: unknown): QueueItem[] {
  if (!Array.isArray(raw)) return [];
  const good = raw.filter((x): x is QueueItem => {
    if (!x || typeof x !== 'object') return false;
    const r = x as Record<string, unknown>;
    return typeof r.id === 'string' && !!r.urls && typeof r.urls === 'object' && !Array.isArray(r.urls);
  });
  return dedupe(good).slice(0, MAX_QUEUE_ITEMS);
}

/** The stored queue (items + current). `played` always starts empty: it belongs to this tab. */
export function getQueue(storage: KeyValueStorage | null = defaultStorage()): QueueState {
  const raw = readJson(QUEUE_KEY, storage);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return clearQueue();
  const r = raw as Record<string, unknown>;
  const items = readItems(r.items);
  const cur = typeof r.current === 'number' && Number.isFinite(r.current) ? Math.trunc(r.current) : -1;
  const transient = typeof r.transient === 'string' && items.some((i) => i.id === r.transient) ? r.transient : null;
  return { items, current: items.length ? Math.min(Math.max(cur, -1), items.length - 1) : -1, played: [], transient };
}

/** Writes items and current (not `played`), dropping the oldest items before current beyond the cap. Returns what was stored. */
export function setQueue(state: QueueState, storage: KeyValueStorage | null = defaultStorage()): QueueState {
  let { items, current } = state;
  if (items.length > MAX_QUEUE_ITEMS) {
    const drop = Math.min(items.length - MAX_QUEUE_ITEMS, Math.max(current, 0));
    items = items.slice(drop, drop + MAX_QUEUE_ITEMS);
    current = current >= 0 ? current - drop : -1;
    if (current >= items.length) current = items.length - 1;
  }
  const transient = state.transient !== null && items.some((i) => i.id === state.transient) ? state.transient : null;
  const stored: QueueState = { items, current, played: state.played, transient };
  writeJson(QUEUE_KEY, { items, current, transient }, storage);
  channel.notify();
  return stored;
}

export const subscribeQueue = channel.subscribe;

// ---------------------------------------------------------------------------
// Saved local queues (for logged-out users)
// ---------------------------------------------------------------------------

export function getSavedQueues(storage: KeyValueStorage | null = defaultStorage()): Record<string, QueueItem[]> {
  const raw = readJson(SAVED_QUEUES_KEY, storage);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const entries: [string, QueueItem[]][] = [];
  for (const [name, value] of Object.entries(raw as Record<string, unknown>)) {
    if (entries.length >= MAX_SAVED_QUEUES) break;
    if (!name.trim()) continue;
    entries.push([name, readItems(value)]);
  }
  return Object.fromEntries(entries);
}

/** Saves (or overwrites) a named queue. Returns false for an empty name or when a 21st name would be added. */
export function saveQueueAs(name: string, items: readonly QueueItem[], storage: KeyValueStorage | null = defaultStorage()): boolean {
  const key = name.trim();
  if (!key) return false;
  const all = getSavedQueues(storage);
  if (!Object.prototype.hasOwnProperty.call(all, key) && Object.keys(all).length >= MAX_SAVED_QUEUES) return false;
  const entries = Object.entries(all);
  const list = readItems(items);
  // An overwritten entry keeps its place; a new one goes last.
  const next = Object.fromEntries(Object.hasOwn(all, key) ? entries.map(([k, v]): [string, QueueItem[]] => [k, k === key ? list : v]) : [...entries, [key, list]]);
  const ok = writeJson(SAVED_QUEUES_KEY, next, storage);
  savedChannel.notify();
  return ok;
}

export function deleteSavedQueue(name: string, storage: KeyValueStorage | null = defaultStorage()): void {
  const all = getSavedQueues(storage);
  const key = Object.keys(all).find((k) => k === name || k === name.trim());
  if (key === undefined) return;
  writeJson(SAVED_QUEUES_KEY, Object.fromEntries(Object.entries(all).filter(([k]) => k !== key)), storage);
  savedChannel.notify();
}

export const subscribeSavedQueues = savedChannel.subscribe;
