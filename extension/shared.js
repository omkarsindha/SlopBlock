// Shared by background (importScripts), content script, popup and options page.
const SB = {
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

  // The list is downloaded data: accept only well-formed entries.
  isEntry(c) {
    return !!(
      c &&
      typeof c === "object" &&
      (c.id || c.handle) &&
      (c.category === "none" || Object.prototype.hasOwnProperty.call(SB.CATEGORIES, c.category))
    );
  },

  // Index entries by channel id (stable) and handle (what the feed usually exposes).
  buildIndex(channels) {
    const byId = Object.create(null);
    const byHandle = Object.create(null);
    for (const c of channels || []) {
      if (!SB.isEntry(c)) continue;
      if (c.id) byId[c.id] = c;
      if (c.handle) byHandle[SB.normHandle(c.handle)] = c;
    }
    return { byId, byHandle };
  },

  // New overrides array with this channel's entry replaced (category null = remove it).
  withOverride(overrides, channel, category) {
    const next = (overrides || []).filter(
      (o) => !((channel.id && o.id === channel.id) || (channel.handle && o.handle === channel.handle))
    );
    if (category) {
      next.push({
        id: channel.id || undefined,
        handle: channel.handle || undefined,
        name: channel.name || undefined,
        category,
      });
    }
    return next;
  },

  mergeSettings(saved) {
    const s = { ...(saved || {}) };
    if (String(s.listUrl || "").includes("YOUR_ORG")) delete s.listUrl;
    return {
      ...SB.DEFAULT_SETTINGS,
      ...s,
      actions: { ...SB.DEFAULT_SETTINGS.actions, ...(s.actions || {}) },
    };
  },
};
