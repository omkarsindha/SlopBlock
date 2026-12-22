# SlopBlock

uBlock-style YouTube filter for AI slop, driven by a community channel list.

Categories: **100% AI-free**, **AI-assisted**, **AI slop**. For each, choose: do nothing, tag, hide,
or "Don't recommend channel" (clicks YouTube's own menu item; saved to your account, so it syncs to your phone).

## Install from source

- **Chrome / Edge:** `chrome://extensions` > Developer mode > **Load unpacked** > pick `extension/`.
- **Firefox (140+):** `npm run build`, then `about:debugging` > This Firefox > **Load Temporary Add-on** > pick `dist/firefox/manifest.json`.

## What works where

| Surface | Behaviour |
|---|---|
| Home feed | tag, hide, "Don't recommend" (signed in; verify manually, see below) |
| Watch-page sidebar | tag, hide, "Don't recommend" attempt |
| Search results | tag, hide |
| Shorts player | skips to the next Short for hide / "Don't recommend" |
| Channel page | banner |
| Shorts shelves inside feeds and search | **not filtered**: YouTube exposes no channel there |

## Development

```powershell
npm ci
```
```powershell
npm run browsers
```
```powershell
npm test
```

- `npm test`: static checks, detector tests, Mozilla's `web-ext lint`, and end-to-end tests in Chrome and Firefox against mock YouTube pages (`HEADED=1` to watch).
- `npm run test:live` (add `-- firefox`): smoke test against the real youtube.com, signed out. Run it before every release; it is how YouTube layout changes get noticed.
- **Manual before release:** signed in, confirm a listed channel gets "Don't recommend channel" clicked on the home feed. Automated tests can't sign in.
- CI (`.github/workflows/ci.yml`) runs on every push and pull request. Pushing a tag `vX.Y.Z` that matches the manifest version publishes the zips as a GitHub release.

## Layout

- `extension/` MV3 extension: `content.js` (matching and actions), `bridge.js` (reads channel data that isn't in the HTML), `detector.js`, `background.js` (list fetch), `popup.*`, `options.*`
- `list/list.json` community list; `node tools/sync-list.js` validates and bundles it
- `tests/`, `tools/`, `store/` (listing, privacy policy, release checklist)
- `GOVERNANCE.md` how the list stays accurate, `CONTRIBUTING.md` how to take part

## Known fragile bits

YouTube changes its page structure often. Selectors live in `content.js` and `bridge.js`.
"Don't recommend" matches the English menu text only.
