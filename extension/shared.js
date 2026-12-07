// Shared by background (importScripts), content script, popup and options page.
const SB = {
  // Replace with the real community list repo once it exists.
  DEFAULT_LIST_URL: "https://raw.githubusercontent.com/omkarsindha/SlopBlock/main/list/list.json",

  CATEGORIES: {
    human: { label: "100% AI-free", color: "#2e9e5b" },
    assist: { label: "AI-assisted", color: "#c98a12" },
    slop: { label: "AI slop", color: "#d64545" },
  },

  // none = ignore, tag = show badge, hide = remove from page,
  // dontRecommend = click YouTube's "Don't recommend channel" (syncs to your account/phone) then hide
  ACTIONS: ["none", "tag", "hide", "dontRecommend"],

  DEFAULT_SETTINGS: {
    enabled: true,
    // off | suggest (collect quietly, review in popup/settings) | tag (also show "Possibly AI" badges)
    detector: "suggest",
    listUrl: "https://raw.githubusercontent.com/omkarsindha/SlopBlock/main/list/list.json",
    actions: { human: "tag", assist: "tag", slop: "dontRecommend" },
    includeProposed: false, // proposed (unconfirmed) entries are always tag-only
    dnrDelayMs: 4000,
  },

  normHandle(h) {
    let s = String(h || "");
    try { s = decodeURIComponent(s); } catch (_) {}
    return s.replace(/^@/, "").trim().toLowerCase();
  },

  // "/@handle/..." or "/channel/UC..." (relative or absolute) -> { id, handle }
  parseChannelHref(href) {
    const s = String(href || "");
    let m = s.match(/\/channel\/(UC[\w-]{22})/);
    if (m) return { id: m[1], handle: null };
    m = s.match(/\/@([^/?#]+)/);
    if (m) return { id: null, handle: SB.normHandle(m[1]) };
    return null;
  },

  // Index entries by channel id (stable) and handle (what the feed usually exposes).
  buildIndex(channels) {
    const byId = {};
    const byHandle = {};
    for (const c of channels || []) {
      if (c.id) byId[c.id] = c;
      if (c.handle) byHandle[SB.normHandle(c.handle)] = c;
    }
    return { byId, byHandle };
  },

  mergeSettings(saved) {
    const s = saved || {};
    return {
      ...SB.DEFAULT_SETTINGS,
      ...s,
      actions: { ...SB.DEFAULT_SETTINGS.actions, ...(s.actions || {}) },
    };
  },
};
