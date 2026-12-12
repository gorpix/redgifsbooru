// The thumbnail the pointer is over, for the `q` shortcut.
import type { Gif } from '../../api/types';

let hovered: Gif | null = null;

/** Sets the hovered gif; `null` clears it only when `gif` is still the hovered one (see `clearHovered`). */
export function setHovered(gif: Gif | null): void {
  hovered = gif;
}
/** mouseleave: clears only if it is still this gif (a neighbour's mouseenter may have come first). */
export function clearHovered(gif: Gif): void {
  if (hovered?.id === gif.id) hovered = null;
}
export function getHovered(): Gif | null {
  return hovered;
}
