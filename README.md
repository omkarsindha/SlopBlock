# SlopBlock

uBlock-style YouTube filter for AI slop, driven by a community channel list.

Categories: **100% AI-free**, **AI-assisted**, **AI slop**. For each, choose: do nothing, tag, hide,
or "Don't recommend channel" (clicks YouTube's own menu item; saved to your account, so it syncs to your phone).

## Try it (Chrome/Edge)

1. `chrome://extensions` → enable Developer mode → **Load unpacked** → pick the `extension` folder.
2. Click the SlopBlock icon to open settings.
3. Add a test channel under "My overrides" (e.g. `@somechannel`, category AI slop), then reload YouTube.

## Features

- Tags, hides, or "Don't recommend"s channels per category, with a badge count of hidden videos on the toolbar icon
- Banner on channel and watch pages showing a listed channel's category
- Popup: classify the current channel in one click (local override) and copy a ready-to-submit list entry
- Settings: per-category actions, list URL, overrides, export/import, on/off switch
- Unconfirmed ("proposed") entries only ever tag; they never hide or auto-click
- Low-CPU detector (`extension/detector.js`): metadata-only heuristics (templated titles, generic channel names, YouTube's "altered or synthetic" label, AI disclosures in descriptions). About 2 microseconds per title, scored during browser idle time. It only suggests; you review suspects in settings. Test with `node tools/test-detector.js`

## Layout

- `extension/` MV3 extension (`content.js` does the work, `background.js` fetches the list, `popup.*` and `options.*` are the UIs)
- `list/list.json` source of truth for the community list; `node tools/sync-list.js` validates it and copies it to `extension/list.json` (bundled fallback)
- `tools/` list validator, list sync, icon generator
- `.github/` CI that validates the list, plus issue templates to propose or dispute a channel
- `GOVERNANCE.md` how the list stays accurate, `CONTRIBUTING.md` how to take part
- Set the real list URL in `extension/shared.js` (`DEFAULT_LIST_URL` and `DEFAULT_SETTINGS.listUrl`)

## Known fragile bit

"Don't recommend" works by finding the three-dot menu and clicking an item whose text matches *Don't recommend channel*.
YouTube changes its DOM often and the item is English-only and may not appear in every surface (e.g. search results).
After 3 failures in a session it falls back to hide-only. Selectors are in `content.js` (`dontRecommend`, `findMenuItem`).
