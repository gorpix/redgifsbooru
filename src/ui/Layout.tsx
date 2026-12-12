import type { ComponentChildren } from 'preact';
import type { RedgifsApi } from '../api/client';
import { hrefFor, redgifsUrlFor, type Route } from '../router';
import { getSettings, subscribeSettings } from '../store/settings';
import { useAuthState } from './account';
import { useSubscription } from './hooks';
import { useState } from 'preact/hooks';
import { PlayerPanel } from './player/PlayerPanel';
import { usePlayerLayout, useWide } from './player/usePlayerLayout';
import { accountIndicator, LOGIN_URL } from './accountHelpers';

interface Props {
  route: Route;
  api: RedgifsApi;
  children: ComponentChildren;
}

const THUMB_PX = { small: 120, medium: 150, large: 200 } as const;

const wikiHref = hrefFor({ name: 'wikiIndex', q: '' });

/** Header account indicator: who is logged in, or how to log in. */
function AccountIndicator() {
  const { state, username } = useAuthState();
  const shown = accountIndicator(state, username);
  return (
    <span class="rgb-account">
      {shown.kind === 'user' && <a href={hrefFor({ name: 'favorites', tags: '', page: 1 })} title="Your RedGifs favorites">{shown.label}</a>}
      {shown.kind === 'login' && (
        <a href={LOGIN_URL} target="_blank" rel="noopener noreferrer" title="Opens RedGifs in a new tab; come back here afterwards">Log in on RedGifs</a>
      )}
      {shown.kind === 'problem' && <a class="error" href={hrefFor({ name: 'settings' })} title="See Settings → Account">Login problem</a>}
    </span>
  );
}

export function Layout({ route, api, children }: Props) {
  const postsHref = hrefFor({ name: 'posts', tags: '', page: 1 });
  const { state } = useAuthState();
  const loggedIn = state === 'loggedIn';
  useSubscription(subscribeSettings);
  const { thumbSize, maxColumns, playerOn, playerCols } = getSettings();
  const wide = useWide();
  const showPanel = playerOn && wide;
  const [dragK, setDragK] = useState<number | null>(null);
  const k = dragK ?? playerCols;
  const { width, unit } = usePlayerLayout({ shown: showPanel, maxCols: maxColumns === 'full' ? null : maxColumns, k, route });

  return (
    <div
      class={`rgb-page thumbs-${thumbSize}`}
      style={{ '--thumb': `${THUMB_PX[thumbSize]}px`, '--max-cols': maxColumns === 'full' ? 999 : maxColumns }}
    >
      {/* Two arrangements, one shown per width (theme-browse.css): narrow = title bar (name + account)
          over the two nav bars; wide (sidebar beside the posts) = a two-line name left of the nav bars,
          the account at the end of the first bar. */}
      <div class="rgb-top">
      <header class="rgb-header">
        <a class="rgb-site" href={postsHref}>RedGIFsbooru</a>
        <AccountIndicator />
      </header>
      <a class="rgb-brand" href={postsHref} aria-hidden="true" tabIndex={-1}>RedGIFs<br />booru</a>
      <div class="rgb-bars">
      <nav class="rgb-nav">
        <a href={postsHref} class={route.name === 'posts' || route.name === 'post' ? 'active' : ''}>Posts</a>
        <a href={hrefFor({ name: 'popular', scale: 'day' })} class={route.name === 'popular' ? 'active' : ''}>Popular</a>
        <a href={wikiHref}>Tags</a>
        <a href={hrefFor({ name: 'pools', page: 1 })} class={route.name === 'pools' || route.name === 'pool' ? 'active' : ''}>Pools</a>
        <a href={hrefFor({ name: 'sets' })} class={route.name === 'sets' || route.name === 'set' ? 'active' : ''}>Sets</a>
        {loggedIn && <a href={hrefFor({ name: 'favorites', tags: '', page: 1 })} class={route.name === 'favorites' ? 'active' : ''}>Favorites</a>}
        {loggedIn && <a href={hrefFor({ name: 'feed', tags: '', page: 1 })} class={route.name === 'feed' ? 'active' : ''}>Feed</a>}
        <a href={wikiHref} class={route.name === 'wiki' || route.name === 'wikiIndex' ? 'active' : ''}>Wiki</a>
        <a href={hrefFor({ name: 'settings' })} class={route.name === 'settings' ? 'active' : ''}>Settings</a>
        <span class="rgb-nav-account"><AccountIndicator /></span>
      </nav>
      <nav class="rgb-subnav">
        <a href={postsHref}>Listing</a>
        {loggedIn && <a href={hrefFor({ name: 'following', page: 1 })} class={route.name === 'following' ? 'active' : ''}>Following</a>}
        <span class="soon" title="Coming later">Hot</span>
        <span class="rgb-spacer" />
        <a class="rgb-redgifs" href={redgifsUrlFor(route)}>Use RedGifs' interface</a>
      </nav>
      </div>
      </div>
      <div class={`rgb-body${showPanel ? ' player-on' : ''}`}>
        <div class="rgb-body-page">{children}</div>
        {showPanel && <PlayerPanel width={width} k={playerCols} unit={unit} onDrag={setDragK} api={api} />}
      </div>
    </div>
  );
}
