import { describe, expect, it, vi } from 'vitest';
import type { Gif } from '../src/api/types';
import {
  MAX_QUEUE_ITEMS,
  addItems,
  advance,
  clearQueue,
  dropTransient,
  isQueued,
  keepItem,
  deleteSavedQueue,
  getQueue,
  getSavedQueues,
  moveItem,
  nextIndex,
  playNow,
  previous,
  removeItem,
  replaceItems,
  saveQueueAs,
  selectIndex,
  setQueue,
  subscribeQueue,
  subscribeSavedQueues,
  updateItem,
  type QueueItem,
  type QueueState,
} from '../src/store/queue';

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v); },
  };
}

const gif = (id: string): QueueItem => ({ id, userName: 'u', createDate: 0, views: null, likes: 0, duration: 5, width: 1, height: 1, hasAudio: false, type: 1, tags: [], niches: [], description: null, verified: false, urls: { hd: `https://x/${id}.mp4` } }) as Gif;
const gifs = (...ids: string[]) => ids.map(gif);
const st = (ids: string[], current = -1, played: string[] = [], transient: string | null = null): QueueState => ({ items: gifs(...ids), current, played, transient });
const ids = (s: QueueState) => s.items.map((i) => i.id);
/** An rng that returns the given values in turn (then the last one forever). */
const seq = (...values: number[]) => { let i = 0; return () => values[Math.min(i++, values.length - 1)]; };

describe('addItems', () => {
  it('appends at the end and dedupes against the queue and within the batch', () => {
    const before = st(['a', 'b'], 0);
    const { state, added } = addItems(before, gifs('b', 'c', 'c', 'd'), 'end');
    expect(ids(state)).toEqual(['a', 'b', 'c', 'd']);
    expect(added).toBe(2);
    expect(state.current).toBe(0);
    expect(ids(before)).toEqual(['a', 'b']); // not mutated
  });

  it('inserts right after the current item for "next"', () => {
    const { state, added } = addItems(st(['a', 'b', 'c'], 1), gifs('x', 'y'), 'next');
    expect(ids(state)).toEqual(['a', 'b', 'x', 'y', 'c']);
    expect(state.current).toBe(1);
    expect(added).toBe(2);
  });

  it('inserts at the start for "next" when nothing is current', () => {
    const { state } = addItems(st(['a', 'b'], -1), gifs('x'), 'next');
    expect(ids(state)).toEqual(['x', 'a', 'b']);
    expect(state.current).toBe(-1);
  });

  it('adds nothing when every id is queued', () => {
    const { state, added } = addItems(st(['a']), gifs('a'), 'end');
    expect(added).toBe(0);
    expect(ids(state)).toEqual(['a']);
  });
});

describe('removeItem', () => {
  it('keeps current on the same item when removing before or after it', () => {
    expect(removeItem(st(['a', 'b', 'c'], 2), 'a').current).toBe(1);
    expect(ids(removeItem(st(['a', 'b', 'c'], 2), 'a'))).toEqual(['b', 'c']);
    expect(removeItem(st(['a', 'b', 'c'], 0), 'c').current).toBe(0);
  });

  it('makes the next item current when the current one is removed', () => {
    const s = removeItem(st(['a', 'b', 'c'], 1), 'b');
    expect(ids(s)).toEqual(['a', 'c']);
    expect(s.current).toBe(1);
  });

  it('makes the previous item current when the last (current) one is removed', () => {
    const s = removeItem(st(['a', 'b', 'c'], 2), 'c');
    expect(s.current).toBe(1);
  });

  it('goes to -1 when the only item is removed', () => {
    expect(removeItem(st(['a'], 0), 'a')).toEqual({ items: [], current: -1, played: [], transient: null });
  });

  it('ignores unknown ids and drops the id from played', () => {
    const s = st(['a', 'b'], 0, ['a', 'b']);
    expect(removeItem(s, 'zzz')).toBe(s);
    expect(removeItem(s, 'b').played).toEqual(['a']);
  });
});

describe('moveItem', () => {
  it('moves an item and current follows it', () => {
    const s = moveItem(st(['a', 'b', 'c', 'd'], 1), 1, 3);
    expect(ids(s)).toEqual(['a', 'c', 'd', 'b']);
    expect(s.current).toBe(3);
  });

  it('keeps current on its item when other items cross it', () => {
    const forward = moveItem(st(['a', 'b', 'c', 'd'], 2), 0, 3);
    expect(ids(forward)).toEqual(['b', 'c', 'd', 'a']);
    expect(forward.current).toBe(1);
    const back = moveItem(st(['a', 'b', 'c', 'd'], 1), 3, 0);
    expect(ids(back)).toEqual(['d', 'a', 'b', 'c']);
    expect(back.current).toBe(2);
  });

  it('leaves current alone when the move is on one side of it', () => {
    expect(moveItem(st(['a', 'b', 'c', 'd'], 0), 2, 3).current).toBe(0);
    expect(moveItem(st(['a', 'b', 'c', 'd'], 3), 0, 1).current).toBe(3);
  });

  it('clamps the target and ignores a bad source', () => {
    expect(ids(moveItem(st(['a', 'b', 'c']), 0, 99))).toEqual(['b', 'c', 'a']);
    const s = st(['a', 'b']);
    expect(moveItem(s, 5, 0)).toBe(s);
    expect(moveItem(s, 1, 1)).toBe(s);
  });
});

describe('clear, select, replace', () => {
  it('clears', () => {
    expect(clearQueue()).toEqual({ items: [], current: -1, played: [], transient: null });
  });

  it('selects a clamped index and marks it played', () => {
    const s = selectIndex(st(['a', 'b', 'c'], 0, ['a']), 2);
    expect(s.current).toBe(2);
    expect(s.played).toEqual(['a', 'c']);
    expect(selectIndex(st(['a', 'b']), 99).current).toBe(1);
    expect(selectIndex(st(['a', 'b'], 1), -5).current).toBe(0);
    expect(selectIndex(st(['a', 'b'], 0, ['a']), 0).played).toEqual(['a']);
    expect(selectIndex(st([]), 0).current).toBe(-1);
  });

  it('replaces with deduped items, current 0 and played reset', () => {
    const s = replaceItems(st(['a', 'b'], 1, ['a']), gifs('x', 'y', 'x'));
    expect(ids(s)).toEqual(['x', 'y']);
    expect(s.current).toBe(0);
    expect(s.played).toEqual([]);
    expect(replaceItems(st(['a'], 0), [])).toEqual({ items: [], current: -1, played: [], transient: null });
  });
});

describe('nextIndex', () => {
  const rng = seq(0);
  it('is -1 for an empty queue in every mode', () => {
    for (const m of ['order', 'repeat-all', 'repeat-one', 'shuffle'] as const) expect(nextIndex(st([]), m, rng)).toBe(-1);
  });

  it('order: current + 1, then -1 past the end', () => {
    expect(nextIndex(st(['a', 'b', 'c'], 0), 'order')).toBe(1);
    expect(nextIndex(st(['a', 'b', 'c'], 2), 'order')).toBe(-1);
    expect(nextIndex(st(['a', 'b'], -1), 'order')).toBe(0);
  });

  it('repeat-all wraps', () => {
    expect(nextIndex(st(['a', 'b', 'c'], 2), 'repeat-all')).toBe(0);
    expect(nextIndex(st(['a', 'b', 'c'], 0), 'repeat-all')).toBe(1);
  });

  it('repeat-one stays on current', () => {
    expect(nextIndex(st(['a', 'b', 'c'], 1), 'repeat-one')).toBe(1);
  });

  it('shuffle picks among unplayed items, never the current one', () => {
    const s = st(['a', 'b', 'c', 'd'], 0, ['a']);
    expect(nextIndex(s, 'shuffle', seq(0))).toBe(1);
    expect(nextIndex(s, 'shuffle', seq(0.5))).toBe(2);
    expect(nextIndex(s, 'shuffle', seq(0.99))).toBe(3);
    expect(nextIndex(st(['a', 'b', 'c', 'd'], 0, ['a', 'b']), 'shuffle', seq(0))).toBe(2);
  });

  it('shuffle starts a new round when everything was played', () => {
    const s = st(['a', 'b', 'c'], 1, ['a', 'b', 'c']);
    expect(nextIndex(s, 'shuffle', seq(0))).toBe(0);
    expect(nextIndex(s, 'shuffle', seq(0.99))).toBe(2);
  });

  it('shuffle with one item returns it', () => {
    expect(nextIndex(st(['a'], 0), 'shuffle', rng)).toBe(0);
    expect(nextIndex(st(['a'], -1), 'shuffle', rng)).toBe(0);
  });
});

describe('advance', () => {
  it('order moves on and stops at the end', () => {
    const s = advance(st(['a', 'b'], 0), 'order', { manual: false });
    expect(s.current).toBe(1);
    expect(s.played).toEqual(['b']);
    const end = st(['a', 'b'], 1);
    expect(advance(end, 'order', { manual: true })).toBe(end);
  });

  it('repeat-all wraps for both kinds of advance', () => {
    expect(advance(st(['a', 'b'], 1), 'repeat-all', { manual: false }).current).toBe(0);
    expect(advance(st(['a', 'b'], 1), 'repeat-all', { manual: true }).current).toBe(0);
  });

  it('repeat-one: automatic stays, manual advances and wraps', () => {
    expect(advance(st(['a', 'b', 'c'], 1), 'repeat-one', { manual: false }).current).toBe(1);
    expect(advance(st(['a', 'b', 'c'], 1), 'repeat-one', { manual: true }).current).toBe(2);
    expect(advance(st(['a', 'b', 'c'], 2), 'repeat-one', { manual: true }).current).toBe(0);
  });

  it('shuffle plays every item once per round, then starts a new round', () => {
    let s = st(['a', 'b', 'c'], 0, ['a']);
    s = advance(s, 'shuffle', { manual: false }, seq(0));
    expect(s.current).toBe(1);
    expect(s.played).toEqual(['a', 'b']);
    s = advance(s, 'shuffle', { manual: true }, seq(0));
    expect(s.current).toBe(2);
    expect(s.played).toEqual(['a', 'b', 'c']);
    s = advance(s, 'shuffle', { manual: false }, seq(0));
    expect(s.current).toBe(0);
    expect(s.played).toEqual(['c', 'a']);
  });

  it('shuffle from nothing current picks any item', () => {
    const s = advance(st(['a', 'b', 'c']), 'shuffle', { manual: false }, seq(0.99));
    expect(s.current).toBe(2);
    expect(s.played).toEqual(['c']);
  });

  it('does nothing on an empty queue', () => {
    const s = st([]);
    expect(advance(s, 'shuffle', { manual: true })).toBe(s);
  });
});

describe('previous', () => {
  it('goes back one item', () => {
    expect(previous(st(['a', 'b', 'c'], 2)).current).toBe(1);
  });

  it('stays at 0 in order and repeat-one', () => {
    expect(previous(st(['a', 'b'], 0), 'order').current).toBe(0);
    expect(previous(st(['a', 'b'], 0), 'repeat-one').current).toBe(0);
  });

  it('wraps to the last item in repeat-all and shuffle', () => {
    expect(previous(st(['a', 'b', 'c'], 0), 'repeat-all').current).toBe(2);
    expect(previous(st(['a', 'b', 'c'], 0), 'shuffle').current).toBe(2);
  });
});

describe('queue persistence', () => {
  it('round-trips items and current but not played', () => {
    const storage = fakeStorage();
    setQueue(st(['a', 'b', 'c'], 1, ['a', 'b']), storage);
    expect(JSON.parse(storage.data.get('rgb:queue')!)).toEqual({ items: gifs('a', 'b', 'c'), current: 1, transient: null });
    expect(getQueue(storage)).toEqual({ items: gifs('a', 'b', 'c'), current: 1, played: [], transient: null });
  });

  it('returns an empty queue for nothing, garbage or blocked storage', () => {
    const empty = { items: [], current: -1, played: [], transient: null };
    expect(getQueue(fakeStorage())).toEqual(empty);
    expect(getQueue(fakeStorage({ 'rgb:queue': '{oops' }))).toEqual(empty);
    expect(getQueue(fakeStorage({ 'rgb:queue': '[1,2]' }))).toEqual(empty);
    expect(getQueue(fakeStorage({ 'rgb:queue': '{"items":"x","current":3}' }))).toEqual(empty);
    expect(getQueue(null)).toEqual(empty);
    const throwing = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } };
    expect(getQueue(throwing)).toEqual(empty);
    expect(() => setQueue(st(['a'], 0), throwing)).not.toThrow();
  });

  it('keeps only valid items, dedupes, and clamps current', () => {
    const raw = { items: [gif('a'), null, 5, { id: 1, urls: {} }, { id: 'noUrls' }, { id: 'arr', urls: [] }, gif('a'), gif('b')], current: 99 };
    expect(getQueue(fakeStorage({ 'rgb:queue': JSON.stringify(raw) }))).toEqual({ items: gifs('a', 'b'), current: 1, played: [], transient: null });
    expect(getQueue(fakeStorage({ 'rgb:queue': JSON.stringify({ items: gifs('a'), current: -7 }) })).current).toBe(-1);
    expect(getQueue(fakeStorage({ 'rgb:queue': JSON.stringify({ items: gifs('a'), current: 'x' }) })).current).toBe(-1);
    expect(getQueue(fakeStorage({ 'rgb:queue': JSON.stringify({ items: [], current: 4 }) })).current).toBe(-1);
  });

  it('caps what it reads at 1000 items', () => {
    const many = Array.from({ length: 1200 }, (_, i) => gif(`id${i}`));
    const q = getQueue(fakeStorage({ 'rgb:queue': JSON.stringify({ items: many, current: 1100 }) }));
    expect(q.items).toHaveLength(MAX_QUEUE_ITEMS);
    expect(q.current).toBe(MAX_QUEUE_ITEMS - 1);
  });

  it('caps writes by dropping the oldest items before current', () => {
    const storage = fakeStorage();
    const all = Array.from({ length: 1050 }, (_, i) => `id${i}`);
    const stored = setQueue(st(all, 1040), storage);
    expect(stored.items).toHaveLength(MAX_QUEUE_ITEMS);
    expect(stored.items[0].id).toBe('id50');
    expect(stored.current).toBe(990);
    expect(stored.items[stored.current].id).toBe('id1040');
    expect(getQueue(storage).items[getQueue(storage).current].id).toBe('id1040');
  });

  it('caps writes with current near the start by trimming the tail, keeping current valid', () => {
    const all = Array.from({ length: 1010 }, (_, i) => `id${i}`);
    const stored = setQueue(st(all, 3), fakeStorage());
    expect(stored.items).toHaveLength(MAX_QUEUE_ITEMS);
    expect(stored.items[0].id).toBe('id3');
    expect(stored.current).toBe(0);
    const none = setQueue(st(all, -1), fakeStorage());
    expect(none.items[0].id).toBe('id0');
    expect(none.current).toBe(-1);
  });

  it('notifies subscribers and listens to the storage event', () => {
    const fn = vi.fn();
    const off = subscribeQueue(fn);
    setQueue(st(['a'], 0), fakeStorage());
    expect(fn).toHaveBeenCalledTimes(1);
    off();
    setQueue(st(['a'], 0), fakeStorage());
    expect(fn).toHaveBeenCalledTimes(1);

    const win = new EventTarget();
    vi.stubGlobal('window', win);
    const fn2 = vi.fn();
    const off2 = subscribeQueue(fn2);
    win.dispatchEvent(Object.assign(new Event('storage'), { key: 'rgb:queue' }));
    win.dispatchEvent(Object.assign(new Event('storage'), { key: 'rgb:settings' }));
    expect(fn2).toHaveBeenCalledTimes(1);
    off2();
    vi.unstubAllGlobals();
  });
});

describe('saved queues', () => {
  it('saves, reads back and trims the name', () => {
    const storage = fakeStorage();
    expect(getSavedQueues(storage)).toEqual({});
    expect(saveQueueAs('  Night  ', gifs('a', 'b', 'a'), storage)).toBe(true);
    expect(getSavedQueues(storage)).toEqual({ Night: gifs('a', 'b') });
  });

  it('rejects an empty name', () => {
    const storage = fakeStorage();
    expect(saveQueueAs('   ', gifs('a'), storage)).toBe(false);
    expect(getSavedQueues(storage)).toEqual({});
  });

  it('allows 20 queues, refuses a 21st name, and still allows overwriting', () => {
    const storage = fakeStorage();
    for (let i = 0; i < 20; i++) expect(saveQueueAs(`q${i}`, gifs(`x${i}`), storage)).toBe(true);
    expect(saveQueueAs('q20', gifs('z'), storage)).toBe(false);
    expect(Object.keys(getSavedQueues(storage))).toHaveLength(20);
    expect(getSavedQueues(storage).q20).toBeUndefined();
    expect(saveQueueAs('q3', gifs('new'), storage)).toBe(true);
    expect(getSavedQueues(storage).q3).toEqual(gifs('new'));
    expect(Object.keys(getSavedQueues(storage))[3]).toBe('q3');
  });

  it('caps each queue at 1000 items', () => {
    const storage = fakeStorage();
    saveQueueAs('big', Array.from({ length: 1200 }, (_, i) => gif(`id${i}`)), storage);
    expect(getSavedQueues(storage).big).toHaveLength(MAX_QUEUE_ITEMS);
  });

  it('deletes by name and notifies', () => {
    const storage = fakeStorage();
    const fn = vi.fn();
    const off = subscribeSavedQueues(fn);
    saveQueueAs('a', gifs('1'), storage);
    saveQueueAs('b', gifs('2'), storage);
    deleteSavedQueue('a', storage);
    expect(Object.keys(getSavedQueues(storage))).toEqual(['b']);
    expect(fn).toHaveBeenCalledTimes(3);
    deleteSavedQueue('nope', storage);
    expect(fn).toHaveBeenCalledTimes(3);
    off();
  });

  it('reads garbage defensively', () => {
    expect(getSavedQueues(fakeStorage({ 'rgb:saved-queues': 'nope' }))).toEqual({});
    expect(getSavedQueues(fakeStorage({ 'rgb:saved-queues': '[1]' }))).toEqual({});
    const raw = { good: [gif('a'), 3, { id: 'x' }], bad: 'text', ' ': [gif('b')] };
    expect(getSavedQueues(fakeStorage({ 'rgb:saved-queues': JSON.stringify(raw) }))).toEqual({ good: gifs('a'), bad: [] });
  });

  it('survives a "__proto__" queue name', () => {
    const storage = fakeStorage();
    expect(saveQueueAs('__proto__', gifs('a'), storage)).toBe(true);
    expect(Object.keys(getSavedQueues(storage))).toEqual(['__proto__']);
  });
});

describe('updateItem', () => {
  it('replaces the item with the same id and keeps order, current and played', () => {
    const before = st(['a', 'b', 'c'], 1, ['a']);
    const fresh = { ...gif('b'), urls: { hd: 'https://x/new.mp4' } } as QueueItem;
    const after = updateItem(before, fresh);
    expect(ids(after)).toEqual(['a', 'b', 'c']);
    expect(after.items[1].urls.hd).toBe('https://x/new.mp4');
    expect(after.current).toBe(1);
    expect(after.played).toEqual(['a']);
    expect(before.items[1].urls.hd).toBe('https://x/b.mp4'); // not mutated
  });

  it('returns the state unchanged for an unknown id', () => {
    const before = st(['a'], 0);
    expect(updateItem(before, gif('zzz'))).toBe(before);
  });
});

describe('playNow', () => {
  it('inserts an absent gif after the current item and selects it', () => {
    const s = playNow(st(['a', 'b', 'c'], 0), gif('x'));
    expect(s.items.map((i) => i.id)).toEqual(['a', 'x', 'b', 'c']);
    expect(s.current).toBe(1);
    expect(s.played).toContain('x');
  });
  it('starts an empty queue', () => {
    const s = playNow(clearQueue(), gif('x'));
    expect(s.items.map((i) => i.id)).toEqual(['x']);
    expect(s.current).toBe(0);
  });
  it('just selects a gif that is already queued', () => {
    const s = playNow(st(['a', 'b', 'c'], 0), gif('c'));
    expect(s.items.map((i) => i.id)).toEqual(['a', 'b', 'c']);
    expect(s.current).toBe(2);
  });
});

describe('temporary (click-played) items', () => {
  const played = (base: QueueState, id: string) => playNow(base, gif(id));

  it('click-play marks the item temporary and inserts it after current', () => {
    const s = played(st(['a', 'b'], 0), 'x');
    expect(ids(s)).toEqual(['a', 'x', 'b']);
    expect(s.transient).toBe('x');
    expect(isQueued(s, 'x')).toBe(false);
    expect(isQueued(s, 'a')).toBe(true);
  });

  it('selecting another item removes it', () => {
    const s = selectIndex(played(st(['a', 'b'], 0), 'x'), 0);
    expect(ids(s)).toEqual(['a', 'b']);
    expect(s.items[s.current].id).toBe('a');
    expect(s.transient).toBeNull();
  });

  it('a second click-play replaces the first temporary item', () => {
    const s = played(played(st(['a', 'b'], 0), 'x'), 'y');
    expect(ids(s)).toEqual(['a', 'y', 'b']);
    expect(s.items[s.current].id).toBe('y');
    expect(s.transient).toBe('y');
  });

  it('keepItem / addItems make it permanent', () => {
    const s = played(st(['a'], 0), 'x');
    const kept = keepItem(s, 'x');
    expect(kept.transient).toBeNull();
    expect(selectIndex(kept, 0).items).toHaveLength(2);
    const { state, added } = addItems(s, [gif('x')], 'end');
    expect(added).toBe(1);
    expect(state.transient).toBeNull();
    expect(ids(selectIndex(state, 0))).toEqual(['a', 'x']);
    expect(keepItem(s, 'zzz')).toBe(s);
  });

  it('automatic advance, next and previous drop it', () => {
    const s = played(st(['a', 'b'], 0), 'x'); // a, x, b with x current
    const adv = advance(s, 'order', { manual: false });
    expect(ids(adv)).toEqual(['a', 'b']);
    expect(adv.items[adv.current].id).toBe('b');
    const prev = previous(s);
    expect(ids(prev)).toEqual(['a', 'b']);
    expect(prev.items[prev.current].id).toBe('a');
    const end = played(st(['a'], 0), 'x');
    expect(advance(end, 'order', { manual: false })).toBe(end); // end of queue: stays
  });

  it('removeItem, replaceItems and clearQueue clear it; moveItem keeps it', () => {
    const s = played(st(['a', 'b'], 0), 'x');
    expect(removeItem(s, 'x').transient).toBeNull();
    expect(removeItem(s, 'a').transient).toBe('x');
    expect(replaceItems(s, gifs('q')).transient).toBeNull();
    expect(clearQueue().transient).toBeNull();
    expect(moveItem(s, 1, 2).transient).toBe('x');
  });

  it('playNow of a permanent item does not make it temporary', () => {
    const s = playNow(st(['a', 'b'], 0), gif('b'));
    expect(s.transient).toBeNull();
    expect(isQueued(s, 'b')).toBe(true);
  });

  it('dropTransient leaves the state alone while the temporary item is current', () => {
    const s = played(st(['a'], 0), 'x');
    expect(dropTransient(s)).toBe(s);
  });

  it('persists and restores the temporary id, only when it is in items', () => {
    const storage = fakeStorage();
    setQueue(played(st(['a'], 0), 'x'), storage);
    expect(getQueue(storage).transient).toBe('x');
    const raw = { items: gifs('a'), current: 0, transient: 'ghost' };
    expect(getQueue(fakeStorage({ 'rgb:queue': JSON.stringify(raw) })).transient).toBeNull();
  });
});
