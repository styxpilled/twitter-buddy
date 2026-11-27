# Twitter Buddy

Twitter Buddy is an extension for Firefox and Chrome. It makes a local log of
the posts that you see on x.com. Use the log to find a post again if you did not
save it. No data goes out of your computer.

## How to build and start

```sh
pnpm install
pnpm build          # build one time into dist/firefox/ and dist/chrome/
pnpm start          # start a test Firefox that has the extension
pnpm start:chrome   # start a test Chrome that has the extension
```

`pnpm dev` builds the bundles again after each change. Use `pnpm dev:firefox` or
`pnpm dev:chrome` for one browser only. `pnpm start` loads the extension again
when `dist/firefox/` changes.

To use your usual Firefox, do these steps:

1. Open `about:debugging`.
2. Select **This Firefox**.
3. Select **Load Temporary Add-on**.
4. Select `dist/firefox/manifest.json`.

Caution: Firefox deletes a temporary add-on and its database at each restart.

To use your usual Chrome, do these steps:

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Select **Load unpacked**.
4. Select the `dist/chrome/` directory.

## The parts

```
src/content/       finds the posts on x.com and sends them to the background script
src/background/    writes to the database and deletes the old posts
src/lib/db.js      the database code, for the pages and the background script
src/popup/         the toolbar popup: recent posts and search
src/history/       the full history page
src/manifest.json  the Firefox manifest; the build changes a copy for Chrome
src/public/        the icon; vite copies it to dist/
```

A content script uses the origin of x.com. Therefore it cannot read the database
of the extension. The content script sends each post to the background script
with `send` from `src/lib/messages.js`. The popup and the history page use the
origin of the extension, and read the database directly.

Vite makes three builds for each browser, in `dist/firefox/` and `dist/chrome/`.
The Svelte pages are ES modules. `content.js` and `background.js` are IIFE
bundles, because content scripts and Gecko MV3 background scripts cannot be
modules.

## Chrome

The code uses the `browser` namespace. The Chrome build replaces `browser` with
`chrome` at build time. The Chrome manifest has these differences:

- `background.service_worker` replaces `background.scripts`.
- There is no `browser_specific_settings`.
- PNG icons replace the SVG icon, because Chrome does not accept SVG icons. The
  build makes the PNG files from `src/public/icon.svg`.

Chrome ignores a Promise that an `onMessage` listener returns. Therefore the
background script replies with `sendResponse`, and an error goes back in the
reply. `src/lib/messages.js` contains the two sides.

## The rule for "seen"

An `IntersectionObserver` records a post only if 50% of the post stays on the
screen for 600 ms. A post that you move past quickly does not go into the log.

x.com uses the same DOM nodes again when you scroll. Therefore the code does not
use the new nodes from the `MutationObserver`. After each change, the code
examines all the articles on the page again. The tweet id prevents double
entries.

When you see a post again, `seenCount` and `lastSeen` increase. The other data
stays the same. But an empty field can get data later, because x.com adds parts
of a post after the first view.

## The twimg.com host permission

The popup and the history page load the images from `pbs.twimg.com`. Firefox
applies Enhanced Tracking Protection to `moz-extension://` pages, and the
domains of twitter are on the block list. A site exception from the shield icon
does not help, because it applies only to the top-level document. An extension
page has no shield icon.

Host permissions
[remove tracking protection for extension pages](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/host_permissions)
if you give a full domain or a wildcard. `<all_urls>` does not do this.
Therefore the manifest gives the domain:
`"host_permissions": ["*://*.twimg.com/*"]`. Without this permission, the images
do not load.

Note: MV3 Firefox can make a host permission optional. If the images do not
load, open `about:addons`. Select Twitter Buddy, then Permissions. Then permit
the access to twimg.com.

## How the pages read the database

`listPosts` moves a cursor and stops when it has one page. Therefore it does not
put the full log in the memory. Each page starts at the key of the last row of
the page before it. Page 100 and page 1 have the same cost.

The key is the index `["firstSeen", "id"]`. `firstSeen` alone is not unique,
because the code can write more than one post in the same millisecond. An
exclusive range on a key that is not unique removes these posts from the
results, but keeps them in the database. The id makes each key unique. This is
database version 2. Firefox upgrades an installed database and keeps all posts.

Search reads each record in sequence. Therefore a search with few results reads
the full database. The code delays the search while you type, and stops a search
that a newer search replaces. If search becomes too slow, make an index of the
words.

The history page keeps all the rows in the DOM. It has no virtual list. The
retention limit keeps the number of rows small. If you set the limit to Forever,
a long scroll becomes slow.

## Retention

The extension deletes a post 36 hours after you saw it last. To change this
limit, use the control at the top of the history page. The range is 6 hours to
30 days, or Forever.

- The extension does not delete a post that has a star.
- The time starts at `lastSeen`, not at the time of the post. If you see a post
  again, the time starts again. An old post that is new to you gets the full
  time.

An alarm deletes the old posts each 30 minutes. This also occurs at startup, and
immediately after you decrease the limit. The background script contains the
rule. The **Prune now** button sends a message to the background script.
Therefore there is only one rule for expiry.

## Values that you can change

- `DWELL_MS` and `VISIBLE_RATIO` in `src/content/index.js` — the rule for
  "seen".
- `SEARCH_DEBOUNCE_MS` in the popup page and the history page — the search
  delay.
- `PERIOD_MINUTES` in `src/background/index.js` — the time between deletions.
- `RETENTION_CHOICES` and `DEFAULT_RETENTION_HOURS` in `src/lib/settings.js`.
