// Keyboard shortcuts. `shortcutFor` is the pure key -> action mapping; the registry holds what the
// current page can do (set by `useShortcutContext`); `useShortcuts` attaches the one document listener.
import { useEffect, useRef } from 'preact/hooks';
import type { Router } from '../router';

export type ShortcutAction = 'search' | 'prev' | 'next' | 'favorite' | 'back' | 'help' | 'closeHelp' | 'blur';

/** What the current page offers; the mapping returns null for an action that is absent. */
export interface ShortcutFlags {
  prev?: boolean;
  next?: boolean;
  favorite?: boolean;
  back?: boolean;
  helpOpen?: boolean;
}

export interface KeyEventLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  defaultPrevented?: boolean;
  isComposing?: boolean;
  target?: object | null;
}

/** Shortcuts as shown in the help overlay. */
export const SHORTCUT_HELP: readonly { keys: string; text: string }[] = [
  { keys: '/ or q', text: 'Focus the search box' },
  { keys: 'a or Left', text: 'Previous page / previous post' },
  { keys: 'd or Right', text: 'Next page / next post' },
  { keys: 'f', text: 'Favorite or unfavorite the post' },
  { keys: 'Esc', text: 'Back to the grid (post page); close this help' },
  { keys: '?', text: 'Show or hide this help' },
];

type TargetLike = { tagName?: string; isContentEditable?: boolean } | null | undefined;

function isTyping(target: TargetLike): boolean {
  const tag = target?.tagName?.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!target?.isContentEditable;
}

/** What a key press means given what the page offers, or null to leave it alone. */
export function shortcutFor(event: KeyEventLike, flags: ShortcutFlags): ShortcutAction | null {
  if (event.defaultPrevented || event.isComposing) return null;
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  // Some keyboards / input tools report Shift+/ as '/' with shift held instead of '?'.
  const key = event.shiftKey && event.key === '/' ? '?' : event.key;
  if (event.shiftKey && key !== '?') return null;
  const target = event.target as TargetLike;
  // Native video controls use the arrow keys.
  if (target?.tagName?.toUpperCase() === 'VIDEO') return null;
  if (isTyping(target)) return key === 'Escape' && !event.shiftKey ? 'blur' : null;
  if (key === '?') return 'help';
  if (key === 'Escape') return flags.helpOpen ? 'closeHelp' : flags.back ? 'back' : null;
  switch (key.toLowerCase()) {
    case '/':
    case 'q':
      return 'search';
    case 'a':
    case 'arrowleft':
      return flags.prev ? 'prev' : null;
    case 'd':
    case 'arrowright':
      return flags.next ? 'next' : null;
    case 'f':
      return flags.favorite ? 'favorite' : null;
    default:
      return null;
  }
}

// ---------------------------------------------------------------- registry

/** A link (navigated with the router) or a function to run. */
export type ShortcutTarget = string | (() => void);

export interface ShortcutContext {
  prev?: ShortcutTarget;
  next?: ShortcutTarget;
  favorite?: () => void;
  back?: ShortcutTarget;
}

const entries: ShortcutContext[] = [];

/** The offered target for a slot: the most recently registered entry that has one wins. */
function slot(name: keyof ShortcutContext): ShortcutTarget | undefined {
  for (let i = entries.length - 1; i >= 0; i--) {
    const value = entries[i][name];
    if (value) return value;
  }
  return undefined;
}

/** Registers what this page offers while it is mounted; re-registers when the values change. */
export function useShortcutContext(context: ShortcutContext): void {
  // Always run the latest functions without re-registering on every render.
  const latest = useRef(context);
  latest.current = context;
  const { prev, next, back } = context;
  const hasFavorite = !!context.favorite;
  useEffect(() => {
    const entry: ShortcutContext = {
      prev: prev === undefined ? undefined : typeof prev === 'string' ? prev : () => (latest.current.prev as () => void)(),
      next: next === undefined ? undefined : typeof next === 'string' ? next : () => (latest.current.next as () => void)(),
      back: back === undefined ? undefined : typeof back === 'string' ? back : () => (latest.current.back as () => void)(),
      favorite: hasFavorite ? () => latest.current.favorite?.() : undefined,
    };
    entries.push(entry);
    return () => {
      entries.splice(entries.indexOf(entry), 1);
    };
  }, [prev, next, back, hasFavorite]);
}

function run(target: ShortcutTarget | undefined, router: Router): void {
  if (typeof target === 'string') router.navigate(target);
  else target?.();
}

/** Focus and select the search box; false when the page has none. */
function focusSearch(): boolean {
  const input = document.querySelector<HTMLInputElement>('.rgb-search input[type="text"]');
  if (!input) return false;
  input.focus();
  input.select();
  return true;
}

/** Attaches the one keydown listener. `help` is the overlay's state, owned by the caller. */
export function useShortcuts(router: Router, help: { open: boolean; setOpen: (open: boolean) => void }): void {
  const latest = useRef({ router, help });
  latest.current = { router, help };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { router, help } = latest.current;
      const action = shortcutFor(event, {
        prev: !!slot('prev'),
        next: !!slot('next'),
        favorite: !!slot('favorite'),
        back: !!slot('back'),
        helpOpen: help.open,
      });
      if (!action) return;
      switch (action) {
        case 'search':
          if (focusSearch()) event.preventDefault();
          return;
        case 'blur':
          (event.target as HTMLElement).blur();
          return;
        case 'help':
          event.preventDefault();
          help.setOpen(!help.open);
          return;
        case 'closeHelp':
          event.preventDefault();
          help.setOpen(false);
          return;
        case 'favorite':
          event.preventDefault();
          (slot('favorite') as (() => void) | undefined)?.();
          return;
        default:
          event.preventDefault();
          run(slot(action), router);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}
