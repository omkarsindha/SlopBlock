# Contributing

## Propose a channel
1. In the extension popup, classify the channel, then click **Copy list entry**.
2. Open a **Propose a channel** issue (or a PR editing `list/list.json`) with evidence links.
3. Two other reviewers confirm it (see [GOVERNANCE.md](GOVERNANCE.md)). Only then does it hide / "Don't recommend" for users.

## Dispute a listing
Open a **Dispute a listing** issue. A disputed entry stops being enforced immediately while it is reviewed.

## Working on the extension
```powershell
node tools/validate-list.js   # check list/list.json against the rules
node tools/sync-list.js       # validate, then copy the list into extension/list.json
node tools/make-icons.js      # regenerate icons
```
Run `npm test` before opening a pull request. Load `extension/` via `chrome://extensions` → Developer mode → Load unpacked.
