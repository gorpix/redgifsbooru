// Decides what the script does on a page load: take over (booru path), redirect a RedGifs
// address to its booru page, or leave RedGifs' own interface alone. Pure, so it is testable.

import { CLASSIC_PARAM, booruUrlForRedgifs, isBooruPath } from './router';

/** Per-tab "RedGifs' interface" flag, so following links inside RedGifs does not bounce back. */
export const CLASSIC_FLAG_KEY = 'rgb:classic';

export type Entry =
  | { kind: 'booru' }
  | { kind: 'redirect'; to: string }
  | { kind: 'classic'; setFlag: boolean; cleanUrl?: string }
  | { kind: 'none' };

export interface EntryInput {
  pathname: string;
  search: string;
  /** The URL fragment ('#...' or ''), kept when the classic param is removed. */
  hash?: string;
  classicFlag: boolean;
  openOnRedgifs: boolean;
}

export function decideEntry({ pathname, search, hash = '', classicFlag, openOnRedgifs }: EntryInput): Entry {
  if (isBooruPath(pathname)) return { kind: 'booru' };
  const params = new URLSearchParams(search);
  if (params.has(CLASSIC_PARAM)) {
    params.delete(CLASSIC_PARAM);
    const query = params.toString();
    return { kind: 'classic', setFlag: true, cleanUrl: `${pathname}${query ? `?${query}` : ''}${hash}` };
  }
  if (classicFlag) return { kind: 'classic', setFlag: false };
  if (!openOnRedgifs) return { kind: 'none' };
  const to = booruUrlForRedgifs(pathname, search);
  return to ? { kind: 'redirect', to } : { kind: 'none' };
}

export function readClassicFlag(): boolean {
  try {
    return sessionStorage.getItem(CLASSIC_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeClassicFlag(on: boolean): void {
  try {
    if (on) sessionStorage.setItem(CLASSIC_FLAG_KEY, '1');
    else sessionStorage.removeItem(CLASSIC_FLAG_KEY);
  } catch {
    // sessionStorage unavailable: the flag just does not persist
  }
}
