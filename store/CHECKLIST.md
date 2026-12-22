# Release checklist

## Before submitting
- [ ] Used it for about a week; tags, hide and "Don't recommend" verified on home feed, search and sidebar
- [ ] List seeded with real, evidenced channels (aim for 100+); `node tools/validate-list.js` passes
- [ ] `node tools/sync-list.js` run so the bundled `extension/list.json` is current
- [ ] `npm test` passes and `npm run test:live` passes in both browsers
- [ ] Signed in: "Don't recommend channel" confirmed on the home feed
- [ ] `git push` done; the privacy policy URL in `store/LISTING.md` opens in a browser
- [ ] Version bumped in `extension/manifest.json`
- [ ] `node tools/build-packages.js` run; zips are in `dist/`

## Screenshots (Chrome: 1280x800 or 640x400, up to 5; Firefox: any size)
Take them on youtube.com in a clean profile, with the list or your overrides filled in:
1. Home feed with colour-coded tags on several thumbnails (caption: "See which channels are AI-free, AI-assisted or AI slop")
2. Same feed after setting AI slop to Hide (caption: "Hide what you don't want")
3. Popup on a channel page showing the four category chips
4. Settings page with per-category action chips
5. Channel page with the category banner
Optional: a small promo tile (440x280) using the icon on a plain background. Do not use YouTube's logo or other trademarked artwork in any image.

## Chrome Web Store
1. Create a developer account at https://chrome.google.com/webstore/devconsole (one-time $5 fee, 2-step verification required)
2. New item > upload `dist/slopblock-chrome-<version>.zip`
3. Fill Store listing, Privacy practices and Distribution from `store/LISTING.md`; visibility: start with "Unlisted" for the beta, switch to "Public" later
4. Submit for review (usually a few days)

## Edge Add-ons
1. Partner Center: https://partner.microsoft.com/dashboard/microsoftedge (free)
2. Upload the same Chrome zip; reuse the listing text

## Firefox AMO
1. Account at https://addons.mozilla.org/developers/ (free)
2. Upload `dist/slopblock-firefox-<version>.zip` as "On this site" (listed)
3. Answer the source-code question: no build step, the zip is the source
4. Test on desktop Firefox first: `about:debugging` > This Firefox > Load Temporary Add-on > pick the zip. Note that Firefox asks the user to grant YouTube site access after install.

## After launch
- Watch the GitHub issues for breakage after YouTube layout changes
- Keep the reviewer instructions in `store/LISTING.md` accurate
