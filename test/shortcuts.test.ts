import { describe, expect, it } from 'vitest';
import { shortcutFor, type KeyEventLike, type ShortcutFlags } from '../src/ui/shortcuts';

const ALL: ShortcutFlags = { prev: true, next: true, favorite: true, back: true };
const press = (key: string, extra: Partial<KeyEventLike> = {}, flags: ShortcutFlags = ALL) =>
  shortcutFor({ key, target: { tagName: 'BODY' }, ...extra }, flags);

describe('shortcutFor', () => {
  it('maps each key', () => {
    expect(press('/')).toBe('search');
    expect(press('q')).toBe('search');
    expect(press('a')).toBe('prev');
    expect(press('ArrowLeft')).toBe('prev');
    expect(press('d')).toBe('next');
    expect(press('ArrowRight')).toBe('next');
    expect(press('f')).toBe('favorite');
    expect(press('Escape')).toBe('back');
    expect(press('?', { shiftKey: true })).toBe('help');
    expect(press('x')).toBeNull();
  });
  it('p toggles the player, always, but not while typing', () => {
    expect(press('p')).toBe('player');
    expect(press('p', {}, {})).toBe('player');
    expect(press('p', { ctrlKey: true })).toBeNull();
    expect(shortcutFor({ key: 'p', target: { tagName: 'INPUT' } }, ALL)).toBeNull();
  });
  it('returns null for absent targets, but search and help always work', () => {
    const none: ShortcutFlags = {};
    expect(press('a', {}, none)).toBeNull();
    expect(press('ArrowRight', {}, none)).toBeNull();
    expect(press('f', {}, none)).toBeNull();
    expect(press('Escape', {}, none)).toBeNull();
    expect(press('/', {}, none)).toBe('search');
    expect(press('?', { shiftKey: true }, none)).toBe('help');
  });
  it('Escape closes the help first', () => {
    expect(press('Escape', {}, { ...ALL, helpOpen: true })).toBe('closeHelp');
  });
  it('ignores ctrl / meta / alt', () => {
    for (const mod of ['ctrlKey', 'metaKey', 'altKey'] as const) {
      expect(press('a', { [mod]: true })).toBeNull();
      expect(press('?', { [mod]: true, shiftKey: true })).toBeNull();
    }
  });
  it('allows shift only for ?', () => {
    expect(press('A', { shiftKey: true })).toBeNull();
    expect(press('ArrowLeft', { shiftKey: true })).toBeNull();
    expect(press('Escape', { shiftKey: true })).toBeNull();
    expect(press('?', { shiftKey: true })).toBe('help');
    // Shift+/ reported as '/' with shift held
    expect(press('/', { shiftKey: true })).toBe('help');
  });
  it('ignores handled and composing events', () => {
    expect(press('a', { defaultPrevented: true })).toBeNull();
    expect(press('a', { isComposing: true })).toBeNull();
  });
  it('ignores typing targets and video, except Escape blurs the field', () => {
    for (const tagName of ['INPUT', 'textarea', 'SELECT']) {
      expect(shortcutFor({ key: 'a', target: { tagName } }, ALL)).toBeNull();
      expect(shortcutFor({ key: '/', target: { tagName } }, ALL)).toBeNull();
      expect(shortcutFor({ key: '?', shiftKey: true, target: { tagName } }, ALL)).toBeNull();
    }
    expect(shortcutFor({ key: 'd', target: { tagName: 'DIV', isContentEditable: true } }, ALL)).toBeNull();
    expect(shortcutFor({ key: 'ArrowLeft', target: { tagName: 'VIDEO' } }, ALL)).toBeNull();
    expect(shortcutFor({ key: 'Escape', target: { tagName: 'VIDEO' } }, ALL)).toBeNull();
    expect(shortcutFor({ key: 'Escape', target: { tagName: 'INPUT' } }, ALL)).toBe('blur');
  });
  it('accepts capital letters from caps lock', () => {
    expect(press('A')).toBe('prev');
    expect(press('Q')).toBe('search');
  });
});

describe('player shortcuts', () => {
  it('q queues the hovered post when flagged, otherwise still focuses the search', () => {
    expect(press('q', {}, { ...ALL, queue: true })).toBe('queue');
    expect(press('Q', {}, { queue: true })).toBe('queue');
    expect(press('q')).toBe('search');
    expect(press('/', {}, { ...ALL, queue: true })).toBe('search');
  });
  it('n / b need the panel on screen', () => {
    expect(press('n', {}, { playerNav: true })).toBe('playerNext');
    expect(press('b', {}, { playerNav: true })).toBe('playerPrev');
    expect(press('n')).toBeNull();
    expect(press('b', {}, {})).toBeNull();
  });
  it('ignore modifiers and text fields', () => {
    const f = { queue: true, playerNav: true };
    expect(press('n', { ctrlKey: true }, f)).toBeNull();
    expect(press('q', { altKey: true }, f)).toBeNull();
    expect(press('B', { shiftKey: true }, f)).toBeNull();
    for (const k of ['q', 'n', 'b']) expect(shortcutFor({ key: k, target: { tagName: 'INPUT' } }, f)).toBeNull();
  });
});
