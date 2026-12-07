# SlopBlock list governance

The list is the product. The extension is a thin client; trust in the list is what matters.
Model: Wikipedia's "verifiability, not truth", plus git for revision history.

## Categories (channel-level, never video-level)

| Category | Meaning |
|---|---|
| `human` (100% AI-free) | Human-made script, voice and footage/visuals. No generative AI in the final output. |
| `assist` (AI-assisted) | Human-led, AI used as a tool (editing, captions, thumbnails, research, partial voiceover), and the human is the creative driver. |
| `slop` (AI slop) | Essentially fully generated, mass-produced content: AI script + AI voice + AI/stock visuals, no distinct human creative input, templated output at high volume. |

A `slop` listing needs **at least 3 of**: undisclosed synthetic voice, generated visuals/footage, generated/templated script,
no on-camera or identifiable human, abnormal upload cadence, near-identical formats across videos, copy-pasted descriptions,
recycled content across sibling channels. Disclosure by the channel itself (YouTube "altered or synthetic" label,
or the creator saying so) counts as strong evidence.

## Entry format (`list.json`)

```json
{
  "id": "UCxxxxxxxxxxxxxxxxxxxxxx",
  "handle": "@example",
  "name": "Example Channel",
  "category": "slop",
  "status": "confirmed",
  "evidence": ["https://youtube.com/watch?v=...", "https://..."],
  "added": "2026-12-06",
  "reviewed_by": ["gh-user-a", "gh-user-b"]
}
```

`id` and `handle` should both be present: ids are stable, handles are what the YouTube feed exposes and can change.

## Lifecycle

1. **proposed**: anyone opens a PR (or fills the issue template) adding/changing an entry. Evidence links are mandatory; no evidence, no merge.
   Proposed entries are ignored by default. Users can opt in to see them as tags only.
2. **confirmed**: needs two reviewers who are not the proposer, each ticking the criteria checklist. Only confirmed entries drive hiding / "Don't recommend".
3. **disputed**: the channel owner or anyone with new evidence opens a dispute. The entry stays visible in the list but the extension stops acting on it
   until resolved (benefit of the doubt goes to the channel).
4. **removed / reclassified**: reversals are normal. Channels change (a slop channel hires a human; a good one sells out). Every entry is re-reviewed after 12 months or when disputed.

## Anti-abuse

- New contributors can only propose; reviewing rights come after a track record of accepted proposals (like Wikipedia autoconfirmed / patrollers).
- Brigading protection: reviewers can't be affiliated with the channel or its direct competitors, and must disclose it.
- Mass additions (more than ~10 per PR) get extra scrutiny and can't be self-merged.
- The extension never reports your browsing. Submitting a channel is always a manual action by you.
- Tags are claims about content, not about people. Wording stays factual ("AI slop" means the content pattern, not a judgement of the owner).
- Public history: all changes are git commits and PRs, so every classification has an author, a reason and a diff.

## Why this should stay accurate

- Evidence-first, with two-person confirmation, so one angry user can't blacklist a channel.
- Default to the least destructive action: tag before hide, hide before "Don't recommend".
- Local overrides ("Never touch" / reclassify) so a user is never stuck with a bad entry.
- Dispute state removes enforcement immediately, before a resolution.
- Later: an automated detector may *suggest* candidates (flagging proposals), but never merges or confirms on its own.
