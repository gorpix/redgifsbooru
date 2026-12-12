import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Gif } from '../src/api/types';
import { isPanelShown, onPlayer, sendPlayer, setPanelShown } from '../src/ui/player/bus';
import { clearHovered, getHovered, setHovered } from '../src/ui/player/hovered';
import { isPlainClick } from '../src/ui/clicks';

const gif = { id: 'a' } as Gif;

describe('player bus', () => {
  beforeEach(() => setPanelShown(false));
  it('delivers commands to subscribers until unsubscribed', () => {
    const fn = vi.fn();
    const off = onPlayer(fn);
    sendPlayer({ type: 'next' });
    sendPlayer({ type: 'play-now', gif });
    expect(fn.mock.calls.map((c) => c[0])).toEqual([{ type: 'next' }, { type: 'play-now', gif }]);
    off();
    sendPlayer({ type: 'prev' });
    expect(fn).toHaveBeenCalledTimes(2);
  });
  it('does nothing without subscribers', () => {
    expect(() => sendPlayer({ type: 'prev' })).not.toThrow();
  });
  it('tracks whether the panel is shown', () => {
    expect(isPanelShown()).toBe(false);
    setPanelShown(true);
    expect(isPanelShown()).toBe(true);
  });
});

describe('hovered gif', () => {
  it('clears only when it is still the same gif', () => {
    const b = { id: 'b' } as Gif;
    setHovered(gif);
    setHovered(b);
    clearHovered(gif);
    expect(getHovered()).toBe(b);
    clearHovered(b);
    expect(getHovered()).toBeNull();
  });
});

describe('isPlainClick', () => {
  it('accepts only an unmodified primary click', () => {
    expect(isPlainClick({ button: 0 })).toBe(true);
    expect(isPlainClick({ button: 1 })).toBe(false);
    for (const k of ['ctrlKey', 'metaKey', 'shiftKey', 'altKey'] as const) expect(isPlainClick({ button: 0, [k]: true })).toBe(false);
  });
});
