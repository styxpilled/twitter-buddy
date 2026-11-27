# Twitter Buddy

Firefox/Chrome extension that locally logs the posts (formerly tweets) you see
while browsing X The Everything App (formerly Twitter).

## Build

```sh
pnpm install
pnpm build          # build into dist/firefox/ and dist/chrome/
pnpm dev            # build again after each change
pnpm start          # open a test Firefox that has the extension
pnpm start:chrome   # open a test Chrome that has the extension
```

## Install in Firefox

1. Open `about:debugging`.
2. Select **This Firefox**.
3. Select **Load Temporary Add-on**.
4. Select `dist/firefox/manifest.json`.

Firefox deletes a temporary add-on and its database at each restart. To keep the
extension, sign it:

1. Get API keys at <https://addons.mozilla.org/developers/addon/api/key/>.
2. Put the keys in `.env`, as `WEB_EXT_API_KEY=…` and `WEB_EXT_API_SECRET=…`.
3. Run `pnpm bump patch`. Mozilla signs each version one time only.
4. Run `pnpm sign`.
5. Open the `.xpi` file from `web-ext-artifacts/` in Firefox.

Mozilla does not show the signed extension on addons.mozilla.org.

## Install in Chrome

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Select **Load unpacked**.
4. Select the `dist/chrome/` directory.

Chrome keeps the extension after a restart. Always load it from the same
directory. Chrome makes the extension id from the path, and the database belongs
to that id.

## Version

`package.json` has the only version. The build writes it into each manifest. To
change it, run `pnpm bump patch`, `pnpm bump minor` or `pnpm bump major`.

## Retention

The extension deletes a post 36 hours after you saw it last. To change this
limit, use the control at the top of the history page. The range is 6 hours to
30 days, or Forever.

- The extension does not delete a post that has a star.
- When you see a post again, the time starts again.

## Images do not load in Firefox

Firefox Enhanced Tracking Protection blocks `pbs.twimg.com` on extension pages.
The host permission `*://*.twimg.com/*` removes this block. Firefox can make
this permission optional. Open `about:addons`, select Twitter Buddy, then
**Permissions**, and allow access to twimg.com.
