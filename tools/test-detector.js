// Sanity tests + CPU benchmark for the detector. Run: node tools/test-detector.js
const D = require("../extension/detector.js");
let failed = 0;
const ok = (cond, msg) => {
  if (!cond) { failed++; console.error("FAIL:", msg); } else console.log("ok:", msg);
};

const slopTitles = [
  "10 Facts About Space You Won't Believe",
  "The Untold Truth About Ancient Egypt",
  "TOP 10 SECRETS NOBODY TELLS YOU ABOUT SLEEP",
  "7 Reasons Life Changes Everything After 30 🔥🔥🔥",
];
const humanTitles = [
  "I rebuilt my garage workbench (day 3)",
  "Review: the 2026 Framework laptop after 6 months",
  "Why my sourdough keeps collapsing",
  "Live Q&A and chill",
];

const stat = (titles, name, handle, extra = {}) => {
  const s = { seen: 0, tsum: 0, hits: 0, nameScore: D.scoreName(name, handle), watchScore: 0, watchSignals: [], ...extra };
  for (const t of titles) { const sc = D.scoreTitle(t); s.seen++; s.tsum += sc; if (sc >= 1) s.hits++; }
  return s;
};

const slop = D.channelScore(stat(slopTitles, "Space Facts Daily", "spacefacts84729"));
const human = D.channelScore(stat(humanTitles, "Mara Builds", "marabuilds"));
ok(slop.level === "high" || slop.level === "medium", `templated channel flagged (score ${slop.score.toFixed(1)})`);
ok(human.level === null, `normal channel not flagged (score ${human.score.toFixed(1)})`);

const w = D.scoreWatch("This video was made using AI voice.", "Altered or synthetic content Sound or visuals were significantly edited");
ok(w.score === 7 && w.signals.length === 2, "watch-page signals detected");
ok(D.channelScore({ seen: 1, tsum: 0, nameScore: 0, watchScore: 4 }).level === "medium", "synthetic label alone gives medium, not high");
ok(D.channelScore({ seen: 2, tsum: 6, nameScore: 0, watchScore: 0 }).level === null, "fewer than 3 samples gives no title-based flag");

// CPU cost: scoring a title is a handful of regex tests.
const N = 100000;
const t0 = process.hrtime.bigint();
for (let i = 0; i < N; i++) D.scoreTitle(slopTitles[i % 4] + " " + i);
const ms = Number(process.hrtime.bigint() - t0) / 1e6;
console.log(`benchmark: ${N} titles in ${ms.toFixed(0)} ms (${((ms * 1000) / N).toFixed(2)} us each)`);

process.exit(failed ? 1 : 0);
