# RedGIFsbooru

An e621-style booru front end for RedGifs, as a userscript. It opens at RedGifs' own addresses (redgifs.com, `/watch/…`, `/users/…`) and serves its pages under `/booru` (for example https://www.redgifs.com/booru/posts). Login, upload and other account pages stay RedGifs'.

![Posts with creator frames and the player panel](docs/screenshots/posts-player.jpg)

![Post page with the player panel](docs/screenshots/post-page.jpg)

Post media is blurred in these screenshots.

## Changelog

- **0.9.3.14 (alpha)**: Inline player panel beside the grid: resize it in whole columns, queue posts with + or `q`, click a thumbnail to play it, seek bar, in-order / repeat / shuffle modes, `p` / `n` / `b` keys. Frames below the end of the single posts slide left under them. Themed scrollbars. Fix: blocking creators whose name starts with "s".
- **0.9.3**: Creators with several posts on a page get a frame (follow and block buttons, profile stats), packed beside the single posts in gapless columns; max columns (7 / 9 / full width) and posts-per-page settings, also in a sidebar Display panel; touch-and-glide video previews on phones; wheel scrolling for long creator frames; redesigned header and themed dropdowns and checkboxes.
- **0.8.0**: Opens at RedGifs' own addresses ("Use RedGifs' interface" keeps a tab on RedGifs); keyboard shortcuts (press `?`); thumbnail size setting; phone layout.
- **0.7.1**: Show filter as a dropdown; video previews on hover; explained empty pages with a show-anyway option; works with userscript managers that only provide GM.xmlHttpRequest (Firefox for Android); crash screen with settings reset; other extensions' styles are no longer removed.
- **0.6.9**: Chrome fix: pages no longer stay gray (render-blocking stylesheets), and RedGifs' own login refresh is blocked so it cannot clash with the booru's.
- **0.6.6**: "Show: any / straight / gay / trans" replaces the gender-tag filter.
- **0.6.5**: Content filters: hide untagged posts, and posts without a gender tag (via tag implications).
- **0.6.2**: RedGifs account: favourites (`fav:me`), follows, sets (collections), and a feed of followed creators.
- **0.5.2**: One-click install and automatic updates from GitHub releases.
- **0.5.1**: Post page display options (fit / fit width / fit height / original) in the sidebar.
- **0.5.0**: Tag wiki, creator pages, pools, popular. Post page with player, categorized tags and related posts. Aliases, merges, blacklist.

## Features

- Opens at RedGifs' own addresses (redgifs.com, /watch/…, /users/…); a Settings checkbox and the Tampermonkey menu switch back to RedGifs' interface.
- Numbered pages of exact-tag search results.
- Keyboard shortcuts: `/` search, `a`/`d` or arrows for previous/next page or post, `f` favourite, `Esc` back to the grid, `?` help.
- Creators with several posts on a page are grouped into one frame, with follow and block buttons.
- Inline player beside the grid (alpha): a queue you fill from thumbnails, with seek, repeat and shuffle.
- Thumbnail size, max columns and posts per page, set from the sidebar; a layout for phones with touch previews.
- e621-style search syntax (see below).
- Tag sidebar sorted from most to least common, with counts (estimated within a search).
- Post page with player, categorized tags, and related posts.
- Tag wiki, creator pages, pools (RedGifs niches), and popular feeds.
- Tag aliases and merges, both built in and user-defined.
- Blacklist (tags, or whole creators with `user:name`), with import from RedGIFS-X settings or your RedGifs blocked tags.
- Filters for untagged posts and a Show: any / straight / gay / trans choice.
- RedGifs account (log in on RedGifs once): favourites, follows, sets, and a feed of followed creators. The login token is never stored.
- Gentle on RedGifs' API: a request budget shared across tabs, and cached responses.

## Install

Install the Tampermonkey browser extension (tested in Firefox; other browsers and userscript managers are untested).

**[Install RedGIFsbooru](https://github.com/gorpix/redgifsbooru/releases/latest/download/redgifsbooru.user.js)**. Tampermonkey opens its install page; click Install. Updates arrive automatically from the latest release.

Alpha with the inline player: **[install 0.9.3.14](https://github.com/gorpix/redgifsbooru/releases/download/v0.9.3.14/redgifsbooru.user.js)**. It moves to the next regular release once that is out.

- Chrome/Edge: enable "Allow User Scripts" for Tampermonkey (chrome://extensions, Tampermonkey, Details; on older versions turn on Developer mode).
- Firefox for Android: works with Tampermonkey or Violentmonkey.

Then open https://www.redgifs.com/booru/posts.

Disable other RedGifs userscripts on `/booru` pages, or they may conflict with this one.

### Build from source

```
npm ci
npm run build
```

Install `dist/redgifsbooru.user.js` in Tampermonkey.

## Search syntax

| Token | Meaning |
|---|---|
| `tag`, `big_tits` | Required tag. Underscores join words. Quotes allow spaces: `"big tits"`. |
| `-tag` | Exclude posts with this exact tag. |
| `--part` | Exclude posts with any tag containing `part`. |
| `~a ~b` | At least one of the listed tags must match. |
| `views:>10k`, `favs:`, `score:` | Number filters. Operators: `>`, `>=`, `<`, `<=`, ranges `a..b`. |
| `age:<30d` | Age filter (`h`, `d`, `w`, `mo`, `y`). |
| `date:2026-01-01` | Calendar date filter. Also accepts `date:>2026-01-01`. |
| `order:latest`, `order:week`, `order:month` | Server-side order. `order:trending` is the default. |
| `order:views`, `order:score`, `order:oldest` | Sort within the current page only. |
| `type:image` | Images only. The default is videos (`type:video` or `type:gif`). |
| `fav:me` | Only your favourites (requires a RedGifs login). |

## Development

```
npm test              # unit tests (vitest)
npm run typecheck     # tsc --noEmit
npm run build         # typecheck, then build the userscript
```

Source layout:

- `src/api`: RedGifs client, request queue and budget, caching, tag counts.
- `src/search`: query parsing, matching, aliases and merges, page filling.
- `src/store`: localStorage-backed settings, blacklist, saved searches, and import.
- `src/ui`: Preact components for pages, grid, sidebar, and player.

Design notes live in `docs/` (`phase2.md` for the query language, `phase4.md` for routes and pages).

## Notes

- This is an unofficial project. It is not affiliated with RedGifs or e621.
- It uses RedGifs' private API, which may change without notice.
- Rate limits are per IP address, so keep one booru tab busy at a time.

## License

GPL-3.0-or-later. See `LICENSE`.
