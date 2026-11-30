// Tampermonkey menu entries: a way between the booru and RedGifs' own interface.

import { GM, GM_registerMenuCommand } from '$';
import { writeClassicFlag } from './entry';
import { booruUrlForRedgifs, redgifsUrlFor, type Route } from './router';

type Register = (name: string, onClick: () => void) => unknown;

function pickRegister(): Register | undefined {
  if (typeof GM_registerMenuCommand === 'function') return GM_registerMenuCommand as Register;
  const gmObject = typeof GM === 'undefined' ? undefined : (GM as unknown as Record<string, unknown> | undefined);
  const dot = gmObject?.registerMenuCommand;
  return typeof dot === 'function' ? (dot.bind(gmObject) as Register) : undefined;
}

function register(name: string, onClick: () => void): void {
  try {
    pickRegister()?.(name, onClick);
  } catch {
    // no menu support: the in-page links still work
  }
}

/** On a booru page: switch this tab to RedGifs' interface. `getRoute` is read at click time. */
export function registerBooruMenu(getRoute: () => Route): void {
  register("Use RedGifs' interface in this tab", () => { location.href = redgifsUrlFor(getRoute()); });
}

/** On a RedGifs page the script left alone: open the booru instead. */
export function registerClassicMenu(): void {
  register('Open RedGIFsbooru here', () => {
    writeClassicFlag(false);
    location.href = booruUrlForRedgifs(location.pathname, location.search) ?? '/booru/posts';
  });
}
