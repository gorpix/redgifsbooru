import { describe, expect, it } from 'vitest';
import type { Gif } from '../src/api/types';
import { formatDuration, mediaFor, nextMode } from '../src/ui/player/media';

const gif = (type: number, urls: Gif['urls']) => ({ id: 'a', type, urls }) as Gif;

describe('mediaFor', () => {
  it('video: hd with sd fallback and poster', () => {
    expect(mediaFor(gif(1, { hd: 'H', sd: 'S', poster: 'P', thumbnail: 'T' }))).toEqual({ kind: 'video', src: 'H', fallback: 'S', poster: 'P' });
  });
  it('video: sd only, poster falls back to thumbnail', () => {
    expect(mediaFor(gif(1, { sd: 'S', thumbnail: 'T' }))).toEqual({ kind: 'video', src: 'S', fallback: undefined, poster: 'T' });
  });
  it('image: hd ?? sd ?? thumbnail', () => {
    expect(mediaFor(gif(2, { hd: 'H', sd: 'S' })).src).toBe('H');
    expect(mediaFor(gif(2, { sd: 'S', thumbnail: 'T' })).src).toBe('S');
    expect(mediaFor(gif(2, { thumbnail: 'T' }))).toMatchObject({ kind: 'image', src: 'T', fallback: undefined });
  });
});

describe('nextMode', () => {
  it('cycles through all modes', () => {
    expect(nextMode('order')).toBe('repeat-all');
    expect(nextMode('repeat-all')).toBe('repeat-one');
    expect(nextMode('repeat-one')).toBe('shuffle');
    expect(nextMode('shuffle')).toBe('order');
  });
});

describe('formatDuration', () => {
  it('formats m:ss', () => {
    expect(formatDuration(7)).toBe('0:07');
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(720)).toBe('12:00');
    expect(formatDuration(NaN)).toBe('0:00');
  });
});
