// A tiny command bus so thumbnails and key shortcuts can drive the player panel without importing it.
import type { Gif } from '../../api/types';

export type PlayerCommand = { type: 'play-now'; gif: Gif } | { type: 'next' } | { type: 'prev' };

const listeners = new Set<(cmd: PlayerCommand) => void>();
let shown = false;

export function sendPlayer(cmd: PlayerCommand): void {
  for (const fn of [...listeners]) fn(cmd);
}

/** Subscribes to commands; returns the unsubscribe function. */
export function onPlayer(fn: (cmd: PlayerCommand) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Whether the panel is actually on screen (set by PlayerPanel on mount / unmount). */
export function isPanelShown(): boolean {
  return shown;
}
export function setPanelShown(on: boolean): void {
  shown = on;
}
