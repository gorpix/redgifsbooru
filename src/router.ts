// Client-side routing for /booru/... paths with history.pushState.
// Parsing and building URLs are pure functions; the store at the bottom wires
// them to the browser.

import { normalizeTag, toTagTerm } from './search/tags';

export const BASE = '/booru';

/**
 * Where a post was opened from: '' = the global search, otherwise a creator, a pool (niche),
 * my favorites ('liked') or one of my sets ('set:<id>').
 */
export type PostSrc = '' | 'liked' | 'following' | `user:${string}` | `niche:${string}` | `set:${string}`;

export function parsePostSrc(value: string | null): PostSrc {
  const text = (value ?? '').trim();
  if (text === 'liked' || text === 'following') return text;
  return /^(user|niche|set):\S/.test(text) ? (text as PostSrc) : '';
}

export type PopularScale = 'day' | 'week' | 'month';
export const POPULAR_SCALES: readonly PopularScale[] = ['day', 'week', 'month'];

export type Route =
  | { name: 'posts'; tags: string; page: number }
  /**
   * `q` / `page`: the search and grid page the post was opened from (e621 style); '' / 1 when absent.
   * `src`: the stream the grid came from, '' (global search), 'user:<name>' or 'niche:<id>'.
   */
  | { name: 'post'; id: string; q: string; page: number; src: PostSrc }
  | { name: 'settings' }
  /** Tag wiki search page; `q` is an optional search text (shows matching tags). */
  | { name: 'wikiIndex'; q: string }
  /** `tag` is the normalized key ("big tits"); the URL carries the underscore term. */
  | { name: 'wiki'; tag: string }
  /** A creator's posts; `tags` is the search scoped to this creator. */
  | { name: 'user'; user: string; tags: string; page: number }
  | { name: 'pools'; page: number }
  /** A RedGifs niche shown as an e621 pool. */
  | { name: 'pool'; id: string; tags: string; page: number }
  | { name: 'popular'; scale: PopularScale }
  /** My RedGifs favorites (`fav:me` plus `tags`). */
  | { name: 'favorites'; tags: string; page: number }
  /** Merged newest posts of the creators I follow (`tags` scopes the search). */
  | { name: 'feed'; tags: string; page: number }
  /** Creators I follow. */
  | { name: 'following'; page: number }
  /** My RedGifs collections. */
  | { name: 'sets' }
  /** One of my collections as a grid. */
  | { name: 'set'; id: string; tags: string; page: number }
  | { name: 'notFound'; path: string };

/** True for paths this script takes over; everything else stays RedGifs'. */
export function isBooruPath(pathname: string): boolean {
  return pathname === BASE || pathname.startsWith(`${BASE}/`);
}

function parsePage(value: string | null): number {
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

function decode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function parseScale(value: string | null): PopularScale {
  return (POPULAR_SCALES as readonly string[]).includes(value ?? '') ? (value as PopularScale) : 'day';
}

/** `?tags=&page=` for the scoped grids (creator, pool); empty when both are defaults. */
function gridQuery(tags: string, page: number): string {
  const params = new URLSearchParams();
  if (tags) params.set('tags', tags);
  if (page > 1) params.set('page', String(page));
  const query = params.toString();
  return query ? `?${query}` : '';
}

export function parseRoute(pathname: string, search = ''): Route {
  const params = new URLSearchParams(search);
  const rest = pathname.slice(BASE.length).replace(/\/+$/, '');
  if (!isBooruPath(pathname)) return { name: 'notFound', path: pathname };
  if (rest === '' || rest === '/posts') {
    return { name: 'posts', tags: (params.get('tags') ?? '').trim(), page: parsePage(params.get('page')) };
  }
  const post = /^\/posts\/([A-Za-z0-9]+)$/.exec(rest);
  if (post) {
    return { name: 'post', id: post[1].toLowerCase(), q: (params.get('q') ?? '').trim(), page: parsePage(params.get('page')), src: parsePostSrc(params.get('src')) };
  }
  if (rest === '/settings') return { name: 'settings' };
  if (rest === '/wiki') return { name: 'wikiIndex', q: (params.get('q') ?? '').trim() };
  const wiki = /^\/wiki\/([^/]+)$/.exec(rest);
  if (wiki) {
    const tag = normalizeTag(decode(wiki[1]));
    return tag ? { name: 'wiki', tag } : { name: 'wikiIndex', q: '' };
  }
  const user = /^\/users\/([^/]+)$/.exec(rest);
  if (user) {
    const name = decode(user[1]).trim();
    if (name) return { name: 'user', user: name, tags: (params.get('tags') ?? '').trim(), page: parsePage(params.get('page')) };
  }
  if (rest === '/pools') return { name: 'pools', page: parsePage(params.get('page')) };
  const pool = /^\/pools\/([^/]+)$/.exec(rest);
  if (pool) {
    const id = decode(pool[1]).trim();
    if (id) return { name: 'pool', id, tags: (params.get('tags') ?? '').trim(), page: parsePage(params.get('page')) };
  }
  if (rest === '/favorites') return { name: 'favorites', tags: (params.get('tags') ?? '').trim(), page: parsePage(params.get('page')) };
  if (rest === '/feed') return { name: 'feed', tags: (params.get('tags') ?? '').trim(), page: parsePage(params.get('page')) };
  if (rest === '/following') return { name: 'following', page: parsePage(params.get('page')) };
  if (rest === '/sets') return { name: 'sets' };
  const set = /^\/sets\/([^/]+)$/.exec(rest);
  if (set) {
    const id = decode(set[1]).trim();
    if (id) return { name: 'set', id, tags: (params.get('tags') ?? '').trim(), page: parsePage(params.get('page')) };
  }
  if (rest === '/popular') return { name: 'popular', scale: parseScale(params.get('scale')) };
  return { name: 'notFound', path: pathname };
}

export function hrefFor(route: Route): string {
  switch (route.name) {
    case 'posts': {
      const params = new URLSearchParams();
      if (route.tags) params.set('tags', route.tags);
      if (route.page > 1) params.set('page', String(route.page));
      const query = params.toString();
      return `${BASE}/posts${query ? `?${query}` : ''}`;
    }
    case 'post': {
      const params = new URLSearchParams();
      if (route.q) params.set('q', route.q);
      if (route.page > 1) params.set('page', String(route.page));
      if (route.src) params.set('src', route.src);
      const query = params.toString();
      return `${BASE}/posts/${encodeURIComponent(route.id)}${query ? `?${query}` : ''}`;
    }
    case 'settings':
      return `${BASE}/settings`;
    case 'wikiIndex':
      return `${BASE}/wiki${route.q ? `?q=${encodeURIComponent(route.q)}` : ''}`;
    case 'wiki':
      return `${BASE}/wiki/${encodeURIComponent(toTagTerm(route.tag))}`;
    case 'user':
      return `${BASE}/users/${encodeURIComponent(route.user)}${gridQuery(route.tags, route.page)}`;
    case 'pools':
      return `${BASE}/pools${route.page > 1 ? `?page=${route.page}` : ''}`;
    case 'pool':
      return `${BASE}/pools/${encodeURIComponent(route.id)}${gridQuery(route.tags, route.page)}`;
    case 'popular':
      return `${BASE}/popular${route.scale !== 'day' ? `?scale=${route.scale}` : ''}`;
    case 'favorites':
      return `${BASE}/favorites${gridQuery(route.tags, route.page)}`;
    case 'feed':
      return `${BASE}/feed${gridQuery(route.tags, route.page)}`;
    case 'following':
      return `${BASE}/following${route.page > 1 ? `?page=${route.page}` : ''}`;
    case 'sets':
      return `${BASE}/sets`;
    case 'set':
      return `${BASE}/sets/${encodeURIComponent(route.id)}${gridQuery(route.tags, route.page)}`;
    case 'notFound':
      return route.path;
  }
}

/** Query flag that tells the script to leave a RedGifs page alone (RedGifs' own interface). */
export const CLASSIC_PARAM = 'rgbclassic';

/** Adds the classic flag to a path, as `?rgbclassic` or `&rgbclassic` when it already has a query. */
export function classicUrl(path: string): string {
  const hash = path.indexOf('#');
  const base = hash === -1 ? path : path.slice(0, hash);
  const tail = hash === -1 ? '' : path.slice(hash);
  return `${base}${base.includes('?') ? '&' : '?'}${CLASSIC_PARAM}${tail}`;
}

/** The matching page in RedGifs' own interface, for the "Use RedGifs' interface" link. */
export function redgifsUrlFor(route: Route): string {
  switch (route.name) {
    case 'post': return classicUrl(`/watch/${encodeURIComponent(route.id)}`);
    case 'user': return classicUrl(`/users/${encodeURIComponent(route.user)}`);
    case 'pool': return classicUrl(`/niches/${encodeURIComponent(route.id)}`);
    case 'pools': return classicUrl('/niches');
    // Account pages have no stable RedGifs counterpart that we know of: the home page.
    default: return classicUrl('/');
  }
}

/**
 * The booru page that stands in for a RedGifs address, or null when the address stays RedGifs'
 * (login, upload, settings, explore ...).
 */
export function booruUrlForRedgifs(pathname: string, search: string): string | null {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/') return hrefFor({ name: 'posts', tags: '', page: 1 });
  const watch = /^\/watch\/([A-Za-z0-9]+)$/.exec(path);
  if (watch) return hrefFor({ name: 'post', id: watch[1].toLowerCase(), q: '', page: 1, src: '' });
  const user = /^\/users\/([^/]+)$/.exec(path);
  if (user) {
    const name = decode(user[1]).trim();
    return name ? hrefFor({ name: 'user', user: name, tags: '', page: 1 }) : null;
  }
  if (path === '/niches') return hrefFor({ name: 'pools', page: 1 });
  const niche = /^\/niches\/([^/]+)$/.exec(path);
  if (niche) {
    const id = decode(niche[1]).trim();
    return id ? hrefFor({ name: 'pool', id, tags: '', page: 1 }) : null;
  }
  if (path === '/browse') {
    // RedGifs' tags are comma-separated display names ("Big Tits,Blonde"); the booru uses spaced terms.
    const raw = new URLSearchParams(search).get('tags') ?? '';
    const tags = raw.split(',').map((t) => normalizeTag(t)).filter(Boolean).map(toTagTerm).join(' ');
    return hrefFor({ name: 'posts', tags, page: 1 });
  }
  return null;
}

/**
 * Whether a click on a link should be handled by the router instead of a full
 * page load: same origin, a /booru path, a plain left click, no target.
 */
export function shouldIntercept(
  event: Pick<MouseEvent, 'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'defaultPrevented'>,
  anchor: { href: string; target: string; hasAttribute(name: string): boolean },
  origin: string,
): boolean {
  if (event.defaultPrevented || event.button !== 0) return false;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  if (anchor.target && anchor.target !== '_self') return false;
  if (anchor.hasAttribute('download')) return false;
  let url: URL;
  try {
    url = new URL(anchor.href);
  } catch {
    return false;
  }
  return url.origin === origin && isBooruPath(url.pathname);
}

type Listener = (route: Route) => void;

export class Router {
  private listeners = new Set<Listener>();
  route: Route;

  constructor(private readonly win: Window = window) {
    this.route = this.read();
    win.addEventListener('popstate', () => this.update());
  }

  private read(): Route {
    return parseRoute(this.win.location.pathname, this.win.location.search);
  }

  private update(): void {
    this.route = this.read();
    for (const listener of this.listeners) listener(this.route);
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  navigate(href: string, { replace = false } = {}): void {
    const method = replace ? 'replaceState' : 'pushState';
    this.win.history[method](null, '', href);
    this.update();
    if (!replace) this.win.scrollTo(0, 0);
  }

  /** Catches clicks on /booru links anywhere in the page. */
  interceptLinks(root: Document | HTMLElement = this.win.document): () => void {
    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as Element | null)?.closest?.('a');
      if (!anchor || !shouldIntercept(event, anchor, this.win.location.origin)) return;
      event.preventDefault();
      const url = new URL(anchor.href);
      this.navigate(url.pathname + url.search + url.hash);
    };
    root.addEventListener('click', onClick as EventListener);
    return () => root.removeEventListener('click', onClick as EventListener);
  }
}
