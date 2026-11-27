# Notes for agents

Read `README.md` for build and install steps.

## Layout

```
src/content/       finds the posts on x.com and sends them to the background script
src/background/    writes to the database and deletes the old posts
src/lib/db.js      the database code, for the pages and the background script
src/lib/messages.js  send() and serve(), for messages to the background script
src/popup/         the toolbar popup: recent posts and search
src/history/       the full history page
src/manifest.json  the Firefox manifest; the build changes a copy for Chrome
src/public/        the icon; vite copies it to dist/
```

A content script uses the origin of x.com. Therefore it cannot read the database
of the extension. The content script sends each post to the background script
with `send`. The popup and the history page use the origin of the extension, and
read the database directly.

Vite makes three builds for each browser, in `dist/firefox/` and `dist/chrome/`.
The mode is `<build>:<target>`, for example `content:chrome`. The Svelte pages
are ES modules. `content.js` and `background.js` are IIFE bundles, because
content scripts and Gecko MV3 background scripts cannot be modules.

## Chrome build

The code uses the `browser` namespace. The Chrome build replaces `browser` with
`chrome` at build time. The Chrome manifest has these differences:

- `background.service_worker` replaces `background.scripts`.
- There is no `browser_specific_settings`.
- PNG icons replace the SVG icon, because Chrome does not accept SVG icons. The
  build makes the PNG files from `src/public/icon.svg` with `@resvg/resvg-js`.

Chrome ignores a Promise that an `onMessage` listener returns. Therefore the
background script replies with `sendResponse`, and an error goes back in the
reply. `send` throws that error again in the sender.

## x.com markup

`src/content/parse.js` reads two markups:

- x.com's own markup has `data-testid` hooks: `tweet`, `User-Name`, `tweetText`,
  `socialContext` and `Tweet-User-Avatar`. A quoted post is a `div[role="link"]`
  that contains its own `User-Name`.
- A rebranding extension can replace the markup with one that has no hooks and
  no `<time>`. In it, a quoted post is a nested `<article>`. A repost starts
  with a "<name> reposted" link to the reposter's profile. Sometimes the post is
  in an inner `<article>`, and the outer one has only that link.

`postedAt` comes from the tweet id, not from the page. A quoted post keeps its
own images in `quoted.media`.

Before you change the parser, examine the live page. Do not trust one page load.
The markup can change between loads.

## Logging

An `IntersectionObserver` records a post only if 50% of the post stays on the
screen for 600 ms.

x.com uses the same DOM nodes again when you scroll. Therefore the code does not
use the new nodes from the `MutationObserver`. After each change, the code
examines all the outer articles on the page again. The tweet id prevents double
entries.

When you see a post again, `seenCount` and `lastSeen` increase. The other data
stays the same. But an empty field can get data later, because x.com adds parts
of a post after the first view.

## Database reads

`listPosts` moves a cursor and stops when it has one page. Therefore it does not
put the full log in the memory. Each page starts at the key of the last row of
the page before it. Page 100 and page 1 have the same cost.

The key is the index `["firstSeen", "id"]`. `firstSeen` alone is not unique,
because the code can write more than one post in the same millisecond. An
exclusive range on a key that is not unique removes these posts from the
results, but keeps them in the database. The id makes each key unique. This is
database version 2.

Search reads each record in sequence. Therefore a search with few results reads
the full database. The code delays the search while you type, and stops a search
that a newer search replaces. If search becomes too slow, make an index of the
words.

The history page keeps all the rows in the DOM. It has no virtual list. The
retention limit keeps the number of rows small. If you set the limit to Forever,
a long scroll becomes slow.

## Retention

The time starts at `lastSeen`, not at the time of the post. An old post that is
new to you gets the full time.

An alarm deletes the old posts each 30 minutes. This also occurs at startup, and
immediately after you decrease the limit. The background script contains the
rule. The **Prune now** button sends a message to the background script.
Therefore there is only one rule for expiry.

## twimg.com host permission

The popup and the history page load the images from `pbs.twimg.com`. Firefox
applies Enhanced Tracking Protection to `moz-extension://` pages, and the
domains of Twitter are on the block list. A site exception from the shield icon
does not help, because it applies only to the top-level document. An extension
page has no shield icon.

Host permissions
[remove tracking protection for extension pages](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/host_permissions)
if you give a full domain or a wildcard. `<all_urls>` does not do this.
Therefore the manifest gives the domain:
`"host_permissions": ["*://*.twimg.com/*"]`.

## Values that you can change

- `DWELL_MS` and `VISIBLE_RATIO` in `src/content/index.js`: the rule for "seen".
- `SEARCH_DEBOUNCE_MS` in `src/popup/Popup.svelte` and
  `src/history/History.svelte`: the search delay.
- `PERIOD_MINUTES` in `src/background/index.js`: the time between deletions.
- `RETENTION_CHOICES` and `DEFAULT_RETENTION_HOURS` in `src/lib/settings.js`.
