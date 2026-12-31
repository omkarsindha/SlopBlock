# Store listing (copy/paste into the Chrome Web Store, Edge Add-ons and Firefox AMO forms)

## Name
SlopBlock

## Short description (Chrome limit: 132 characters)
Tag, hide or "Don't recommend" AI-slop YouTube channels. Community list: AI-free, AI-assisted, AI slop. You choose.

## Category
Chrome: Productivity (or "Social & Communication"). Firefox: Social & Communication.

## Detailed description
Like AI, hate AI slop? SlopBlock lets you decide what shows up in your YouTube feed.

Channels on a community-maintained list are sorted into three categories:
- 100% AI-free: human-made, no generative AI in the final video.
- AI-assisted: a human-led channel that uses AI as a tool.
- AI slop: mass-produced, essentially fully generated content.

For each category you choose what happens: do nothing, show a tag, hide the video, or use YouTube's own "Don't recommend channel" option. That option is saved to your YouTube account, so it also applies on your phone.

Features
- Tags on thumbnails, and a banner on channel and watch pages
- Hide videos from listed channels in the home feed, search results and the sidebar, and skip past their Shorts
- One-click "Don't recommend channel" for channels in the category you pick
- Mark any channel from YouTube's own three-dot menu: AI-free, AI-assisted, AI slop or Always allow
- Popup to classify the channel you're looking at with one click; your own choices always win over the list, including "Never touch"
- Optional low-CPU detector that only suggests suspect channels for you to review. It never hides anything on its own
- Export and import your own overrides

How the list stays accurate
Every listing needs evidence links and two reviewers. Unconfirmed entries can only show a tag, never hide or block. Anyone can dispute a listing, and a disputed entry stops being enforced immediately. All changes are public on GitHub.

Privacy
SlopBlock collects nothing. Your settings stay in your browser. The only network request is downloading the public list file from GitHub.

Not affiliated with or endorsed by YouTube or Google.

Open source: https://github.com/omkarsindha/SlopBlock

## Single purpose (Chrome form)
Filter YouTube video recommendations and search results by marking channels as AI-free, AI-assisted or AI-generated, using a community list and the user's own choices.

## Permission justifications (Chrome form)
- `storage`: saves the user's settings, personal overrides and the downloaded list in the browser.
- `alarms`: refreshes the community list every 12 hours.
- Host permission `https://www.youtube.com/*`: the content script reads video cards and channel links on YouTube pages to match them against the list, and adds tags or hides cards. It also clicks YouTube's own "Don't recommend channel" menu item when the user chooses that action.
- `bridge.js` runs in the page's own JavaScript context (`world: "MAIN"`) because some video cards carry the channel only in their data object, not in the HTML. It copies the channel ID, handle and name into `data-` attributes and does nothing else.
- Host permission `https://raw.githubusercontent.com/*`: downloads the public list file (`list.json`). Only data is downloaded, never code.

## Chrome "Privacy practices" answers
- Does the extension collect or transmit user data? No.
- Remote code? No. The list is JSON data only and is never executed.
- Data sold, used for unrelated purposes, or used for creditworthiness? No to all.
- Privacy policy URL: https://github.com/omkarsindha/SlopBlock/blob/main/store/PRIVACY.md

## Notes for reviewers
1. Open https://www.youtube.com and click the toolbar icon on any channel page or video page.
2. Click "AI slop" to set a personal override for that channel, then reload the page.
3. Videos from that channel will be hidden, and YouTube's "Don't recommend channel" option is clicked once (default action for the AI slop category).
4. Settings (toolbar popup > Settings) show per-category actions: Nothing, Tag, Hide, Don't recommend.
The community list is empty at first; the personal override above is the quickest way to see the extension work.

## Firefox AMO extras
- Source code: the package is plain JavaScript with no build step or minification, so the submitted zip is the source.
- Data collection: none (declared in the manifest as `data_collection_permissions: none`).
