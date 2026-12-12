import { ORIENTATION_CHOICES, type OrientationChoice } from '../search/implications';
import { createChannel, defaultStorage, readJson, writeJson, type KeyValueStorage } from './storage';

export const THUMB_SIZES = ['small', 'medium', 'large'] as const;
export type ThumbSize = (typeof THUMB_SIZES)[number];

/** Most thumbnails per row on listing grids (7, 9 or 'full'): a number, or 'full' for the whole window width. */
export const MAX_COLUMNS = [7, 9, 'full'] as const;
export type MaxColumns = (typeof MAX_COLUMNS)[number];

/** Rows per page relative to the column count: square = C rows, plus2 = C + 2, plus4 = C + 4. */
export const PAGE_ROWS = ['square', 'plus2', 'plus4'] as const;
export type PageRows = (typeof PAGE_ROWS)[number];

const EXTRA_ROWS: Record<PageRows, number> = { square: 0, plus2: 2, plus4: 4 };

/** How the inline player picks the next item. */
export const PLAYER_MODES = ['order', 'repeat-all', 'repeat-one', 'shuffle'] as const;
export type PlayerMode = (typeof PLAYER_MODES)[number];

export interface Settings {
  /** Thumbnails per row at most; 'full' uses the whole width. */
  maxColumns: MaxColumns;
  /** Page size as rows: C x (C + 0 / 2 / 4). */
  pageRows: PageRows;
  blacklistEnabled: boolean;
  /** Keep the related rows on screen under the media (limits the media height). */
  showRelatedBelow: boolean;
  /** Keep the RedGifs login fresh in the background (refresh the token before it expires). */
  keepLoggedIn: boolean;
  /** Hide posts that have no tags. */
  hideUntagged: boolean;
  /** Show only this orientation (see orientationOf in search/implications.ts). */
  orientation: OrientationChoice;
  /** Open the booru at RedGifs addresses (/, /watch/..., /users/... ...); off leaves RedGifs' own interface. */
  openOnRedgifs: boolean;
  /** Grid thumbnail size: small 120px, medium 150px, large 200px (2-4 columns on phones). */
  thumbSize: ThumbSize;
  /** On search grids, a creator with several posts on the page gets one row. */
  groupByCreator: boolean;
  /** The inline player panel is shown (wide layout only). */
  playerOn: boolean;
  /** Extra grid columns given to the player panel (0..8). */
  playerCols: number;
  playerMode: PlayerMode;
  /** Seconds an image stays up in the player (2..30). */
  imageSeconds: number;
}

export const SETTINGS_KEY = 'rgb:settings';
export const DEFAULT_SETTINGS: Settings = { maxColumns: 7, pageRows: 'plus2', blacklistEnabled: true, showRelatedBelow: false, keepLoggedIn: true, hideUntagged: false, orientation: 'any', openOnRedgifs: true, thumbSize: 'medium', groupByCreator: true, playerOn: false, playerCols: 0, playerMode: 'order', imageSeconds: 6 };

const channel = createChannel([SETTINGS_KEY]);

/** Posts per page. 'full' counts as 10 columns so the page size never depends on the window width
 * (otherwise the posts on page N would change when the window is resized). */
export function pageSizeFor(settings: Pick<Settings, 'maxColumns' | 'pageRows'>): number {
  const c = settings.maxColumns === 'full' ? 10 : settings.maxColumns;
  return c * (c + EXTRA_ROWS[settings.pageRows]);
}

/** An integer within [min, max], or the fallback for anything else (non-numbers, fractions, out of range). */
function intInRange(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : fallback;
}

const asRecord =(raw: unknown): Record<string, unknown> => (raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {});

function sanitize(raw: unknown): Settings {
  const r = asRecord(raw);
  return {
    maxColumns: MAX_COLUMNS.includes(r.maxColumns as MaxColumns) ? (r.maxColumns as MaxColumns) : DEFAULT_SETTINGS.maxColumns,
    pageRows: PAGE_ROWS.includes(r.pageRows as PageRows) ? (r.pageRows as PageRows) : DEFAULT_SETTINGS.pageRows,
    blacklistEnabled: typeof r.blacklistEnabled === 'boolean' ? r.blacklistEnabled : DEFAULT_SETTINGS.blacklistEnabled,
    showRelatedBelow: typeof r.showRelatedBelow === 'boolean' ? r.showRelatedBelow : DEFAULT_SETTINGS.showRelatedBelow,
    keepLoggedIn: typeof r.keepLoggedIn === 'boolean' ? r.keepLoggedIn : DEFAULT_SETTINGS.keepLoggedIn,
    hideUntagged: typeof r.hideUntagged === 'boolean' ? r.hideUntagged : DEFAULT_SETTINGS.hideUntagged,
    orientation: ORIENTATION_CHOICES.includes(r.orientation as OrientationChoice) ? (r.orientation as OrientationChoice) : DEFAULT_SETTINGS.orientation,
    openOnRedgifs: typeof r.openOnRedgifs === 'boolean' ? r.openOnRedgifs : DEFAULT_SETTINGS.openOnRedgifs,
    thumbSize: THUMB_SIZES.includes(r.thumbSize as ThumbSize) ? (r.thumbSize as ThumbSize) : DEFAULT_SETTINGS.thumbSize,
    groupByCreator: typeof r.groupByCreator === 'boolean' ? r.groupByCreator : DEFAULT_SETTINGS.groupByCreator,
    playerOn: typeof r.playerOn === 'boolean' ? r.playerOn : DEFAULT_SETTINGS.playerOn,
    playerCols: intInRange(r.playerCols, 0, 8, DEFAULT_SETTINGS.playerCols),
    playerMode: PLAYER_MODES.includes(r.playerMode as PlayerMode) ? (r.playerMode as PlayerMode) : DEFAULT_SETTINGS.playerMode,
    imageSeconds: intInRange(r.imageSeconds, 2, 30, DEFAULT_SETTINGS.imageSeconds),
  };
}

export function getSettings(storage: KeyValueStorage | null = defaultStorage()): Settings {
  return sanitize(readJson(SETTINGS_KEY, storage));
}

export function updateSettings(patch: Partial<Settings>, storage: KeyValueStorage | null = defaultStorage()): Settings {
  const next = sanitize({ ...getSettings(storage), ...patch });
  writeJson(SETTINGS_KEY, next, storage);
  channel.notify();
  return next;
}

export const subscribeSettings = channel.subscribe;
