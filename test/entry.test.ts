import { describe, expect, it } from 'vitest';
import { decideEntry } from '../src/entry';
import { CLASSIC_PARAM, booruUrlForRedgifs, classicUrl, redgifsUrlFor } from '../src/router';
import { DEFAULT_SETTINGS, getSettings, updateSettings } from '../src/store/settings';
import type { KeyValueStorage } from '../src/store/storage';

describe('booruUrlForRedgifs', () => {
  it('maps the home page', () => {
    expect(booruUrlForRedgifs('/', '')).toBe('/booru/posts');
    expect(booruUrlForRedgifs('', '')).toBe('/booru/posts');
  });

  it('maps watch, users and niches', () => {
    expect(booruUrlForRedgifs('/watch/AbC123', '')).toBe('/booru/posts/abc123');
    expect(booruUrlForRedgifs('/users/Some-Name', '')).toBe('/booru/users/Some-Name');
    expect(booruUrlForRedgifs('/niches', '')).toBe('/booru/pools');
    expect(booruUrlForRedgifs('/niches/big-tits', '')).toBe('/booru/pools/big-tits');
  });

  it('tolerates trailing slashes', () => {
    expect(booruUrlForRedgifs('/watch/abc/', '')).toBe('/booru/posts/abc');
    expect(booruUrlForRedgifs('/niches/', '')).toBe('/booru/pools');
  });

  it('converts browse tags to spaced terms', () => {
    expect(booruUrlForRedgifs('/browse', '?tags=Big%20Tits,Blonde')).toBe('/booru/posts?tags=big_tits+blonde');
    expect(booruUrlForRedgifs('/browse', '?tags=')).toBe('/booru/posts');
    expect(booruUrlForRedgifs('/browse', '')).toBe('/booru/posts');
  });

  it('leaves other addresses alone', () => {
    for (const p of ['/login', '/upload', '/settings', '/gifs/cats', '/explore', '/watch/a-b', '/watch/', '/users']) {
      expect(booruUrlForRedgifs(p, '')).toBeNull();
    }
  });
});

describe('classicUrl', () => {
  it('appends the flag with ? or &', () => {
    expect(classicUrl('/')).toBe(`/?${CLASSIC_PARAM}`);
    expect(classicUrl('/browse?tags=a')).toBe(`/browse?tags=a&${CLASSIC_PARAM}`);
    expect(classicUrl('/watch/abc#x')).toBe(`/watch/abc?${CLASSIC_PARAM}#x`);
  });

  it('is used by redgifsUrlFor', () => {
    expect(redgifsUrlFor({ name: 'post', id: 'abc', q: '', page: 1, src: '' })).toBe('/watch/abc?rgbclassic');
    expect(redgifsUrlFor({ name: 'settings' })).toBe('/?rgbclassic');
  });
});

describe('decideEntry', () => {
  const base = { search: '', classicFlag: false, openOnRedgifs: true };

  it('takes booru paths', () => {
    expect(decideEntry({ ...base, pathname: '/booru/posts', classicFlag: true })).toEqual({ kind: 'booru' });
  });

  it('sets the classic flag from the param and cleans the url', () => {
    expect(decideEntry({ ...base, pathname: '/watch/abc', search: '?rgbclassic', hash: '#t' }))
      .toEqual({ kind: 'classic', setFlag: true, cleanUrl: '/watch/abc#t' });
    expect(decideEntry({ ...base, pathname: '/browse', search: '?tags=a&rgbclassic&page=2' }))
      .toEqual({ kind: 'classic', setFlag: true, cleanUrl: '/browse?tags=a&page=2' });
  });

  it('leaves RedGifs alone when the tab flag is set', () => {
    expect(decideEntry({ ...base, pathname: '/', classicFlag: true })).toEqual({ kind: 'classic', setFlag: false });
  });

  it('does nothing when the setting is off', () => {
    expect(decideEntry({ ...base, pathname: '/', openOnRedgifs: false })).toEqual({ kind: 'none' });
  });

  it('redirects mapped addresses and ignores the rest', () => {
    expect(decideEntry({ ...base, pathname: '/watch/Abc' })).toEqual({ kind: 'redirect', to: '/booru/posts/abc' });
    expect(decideEntry({ ...base, pathname: '/login' })).toEqual({ kind: 'none' });
  });
});

describe('openOnRedgifs setting', () => {
  const memory = (): KeyValueStorage => {
    const data = new Map<string, string>();
    return {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => { data.set(k, v); },
      removeItem: (k: string) => { data.delete(k); },
    } as KeyValueStorage;
  };

  it('defaults to true and sanitizes non-booleans', () => {
    expect(DEFAULT_SETTINGS.openOnRedgifs).toBe(true);
    const storage = memory();
    storage.setItem('rgb:settings', JSON.stringify({ openOnRedgifs: 'no' }));
    expect(getSettings(storage).openOnRedgifs).toBe(true);
    expect(updateSettings({ openOnRedgifs: false }, storage).openOnRedgifs).toBe(false);
    expect(getSettings(storage).openOnRedgifs).toBe(false);
  });
});
