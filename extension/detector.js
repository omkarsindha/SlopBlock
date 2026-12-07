// Cheap, metadata-only "possibly AI slop" heuristics. No models, no network, no video/audio analysis.
// Output is a SUGGESTION for a human to review. It never hides or auto-blocks anything.
// Works in the content script and in node (see tools/test-detector.js).
const SBDetect = (() => {
  const TITLE_PATTERNS = [
    [/\b(top\s*\d+|\d+\s+(facts|reasons|things|secrets|signs|lessons|rules|habits|mistakes))\b/i, 1],
    [
      /\b(you\s+(won'?t|will\s*not|wouldn'?t)\s+believe|nobody\s+(tells|talks|knows)|what\s+(they|nobody)\s+(don'?t|doesn'?t)\s+want|the\s+(shocking|dark|untold|hidden|real)\s+(truth|story|secret|history)|will\s+shock\s+you)\b/i,
      1,
    ],
    [
      /\b(ai[- ]generated|made\s+(with|by|using)\s+ai|ai\s+(voice|narrat\w*)|chatgpt|midjourney|elevenlabs)\b/i,
      1.5,
    ],
  ];
  const EMOJI = /\p{Extended_Pictographic}/gu;
  const GENERIC_NAME =
    /(facts?|stor(y|ies)|tales?|vault|daily|mysteries|explained|insights?|chronicles?|hub|central|zone|nation|universe|files?)\s*$/i;
  const DESC_AI =
    /\b(ai[- ]generated|generated\s+(by|with|using)\s+ai|ai[- ]voice|ai[- ]narrat\w+|text[- ]to[- ]speech|elevenlabs|(created|made|produced)\s+(with|using|by)\s+(ai|chatgpt|sora|veo|midjourney))\b/i;

  function scoreTitle(title) {
    if (!title) return 0;
    let s = 0;
    for (const [re, w] of TITLE_PATTERNS) if (re.test(title)) s += w;
    const letters = title.replace(/[^A-Za-z]/g, "");
    if (letters.length >= 12) {
      const upper = letters.replace(/[^A-Z]/g, "").length;
      if (upper / letters.length > 0.7) s += 0.5;
    }
    const emoji = title.match(EMOJI);
    if (emoji && emoji.length >= 3) s += 0.5;
    return Math.min(3, s);
  }

  function scoreName(name, handle) {
    let s = 0;
    if (name && GENERIC_NAME.test(name)) s += 1;
    if (handle && /\d{4,}$/.test(handle)) s += 1;
    return s;
  }

  // Watch-page evidence: YouTube's own synthetic-content label and AI disclosures in the description.
  function scoreWatch(description, pageText) {
    const signals = [];
    let score = 0;
    if (/altered or synthetic content/i.test(pageText || "")) {
      score += 4;
      signals.push("YouTube 'altered or synthetic content' label");
    }
    if (DESC_AI.test(description || "")) {
      score += 3;
      signals.push("Description mentions AI-generated content or voice");
    }
    return { score, signals };
  }

  // stat: { seen, tsum, nameScore, watchScore }
  function channelScore(stat) {
    const titlePart = stat.seen >= 3 ? Math.min(4, (stat.tsum / stat.seen) * 3) : 0;
    const score = Math.min(10, titlePart + (stat.nameScore || 0) + (stat.watchScore || 0));
    return { score, level: score >= 6 ? "high" : score >= 3.5 ? "medium" : null };
  }

  function explain(stat) {
    const out = [];
    if (stat.seen >= 3 && stat.hits / stat.seen >= 0.4)
      out.push(`${stat.hits} of ${stat.seen} sampled titles use templated or clickbait phrasing`);
    if (stat.nameScore) out.push("Channel name or handle looks generic or auto-generated");
    for (const s of stat.watchSignals || []) out.push(s);
    return out;
  }

  return { scoreTitle, scoreName, scoreWatch, channelScore, explain };
})();

if (typeof module !== "undefined") module.exports = SBDetect;
