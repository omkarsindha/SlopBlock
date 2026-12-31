(() => {
  const CARD =
    "ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer, " +
    "ytd-grid-video-renderer, ytd-channel-renderer, yt-lockup-view-model";

  let settings = SB.mergeSettings();
  let index = { byId: {}, byHandle: {} };
  let overrides = { byId: {}, byHandle: {} };
  let dnrDone = {};
  let version = 0; // bumps when config changes so cards get re-evaluated
  let lastCount = -1;

  // detector state
  let suspects = {}; // persisted: channels the heuristics flagged
  let dismissed = {}; // persisted: channels the user said "not suspicious"
  let pending = {}; // suspects not yet written to storage
  const stats = new Map(); // in-memory per-channel sampling
  const detectQueue = [];
  const doneWatch = new Set();
  let detectScheduled = false;
  let flushTimer = null;
  let lastSuspectsJson = "";

  const queued = new Set();
  const queue = [];
  let running = false;
  let consecutiveFails = 0;
  const MAX_FAILS = 3; // YouTube UI probably changed; stop clicking menus this session

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function waitFor(fn, timeout) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const v = fn();
      if (v) return v;
      await sleep(100);
    }
    return null;
  }

  async function load() {
    const s = await chrome.storage.local.get([
      "settings", "list", "overrides", "dnrDone", "suspects", "dismissed",
    ]);
    suspects = { ...(s.suspects || {}), ...pending };
    dismissed = s.dismissed || {};
    settings = SB.mergeSettings(s.settings);
    const channels = ((s.list && s.list.channels) || []).filter(
      (c) => c.status === "confirmed" || (settings.includeProposed && c.status === "proposed")
    );
    index = SB.buildIndex(channels);
    overrides = SB.buildIndex(s.overrides || []);
    dnrDone = s.dnrDone || {};
    version++;
    scan();
  }

  // ---- identifying channels -------------------------------------------------

  // { id, handle, name } for the channel a video card belongs to
  function channelOf(card) {
    const links = card.querySelectorAll('a[href^="/@"], a[href^="/channel/"]');
    let ref = null;
    let name = "";
    for (const a of links) {
      const r = SB.parseChannelHref(a.getAttribute("href"));
      if (!r) continue;
      if (!ref) ref = r;
      const t = a.textContent.trim();
      if (t) {
        name = t;
        break;
      }
    }
    if (ref) return { ...ref, name };
    // No link in the HTML: use what bridge.js copied from the card's data.
    const src = card.matches("[data-sb-cid]") ? card : card.querySelector("[data-sb-cid]");
    if (!src) return null;
    const handle = SB.parseChannelHref(src.getAttribute("data-sb-chandle"));
    return {
      id: src.getAttribute("data-sb-cid"),
      handle: handle && handle.handle,
      name: src.getAttribute("data-sb-cname") || "",
    };
  }

  // The channel of the page you're on (channel page or watch page), best effort.
  function pageChannel() {
    const p = location.pathname;
    let ref = null;
    let name = null;
    if (p.startsWith("/shorts/")) {
      const a = activeShortLink();
      if (a) {
        ref = SB.parseChannelHref(a.getAttribute("href"));
        name = a.textContent.trim();
      }
    } else if (p.startsWith("/@") || p.startsWith("/channel/")) {
      ref = SB.parseChannelHref(p);
      const og = document.querySelector('meta[property="og:title"]');
      name = og ? og.content : null;
    } else if (p === "/watch") {
      const a = document.querySelector(
        "ytd-watch-metadata ytd-channel-name a, #owner ytd-channel-name a"
      );
      if (a) {
        ref = SB.parseChannelHref(a.getAttribute("href"));
        name = a.textContent.trim();
      }
    }
    if (!ref) return null;
    let id = ref.id;
    if (!id && !p.startsWith("/shorts/")) {
      const canon = document.querySelector('link[rel="canonical"]');
      const m = canon && canon.href.match(/\/channel\/(UC[\w-]{22})/);
      if (m) id = m[1];
      const meta = document.querySelector('meta[itemprop="channelId"]');
      if (!id && meta && /^UC[\w-]{22}$/.test(meta.content)) id = meta.content;
    }
    return { id, handle: ref.handle, name };
  }

  // Channel link of the Short currently on screen.
  function activeShortLink() {
    for (const reel of document.querySelectorAll("ytd-reel-video-renderer")) {
      const r = reel.getBoundingClientRect();
      if (r.height && r.top < innerHeight / 2 && r.bottom > innerHeight / 2) {
        return reel.querySelector('a[href^="/@"], a[href^="/channel/"]');
      }
    }
    return null;
  }

  function lookupFull(ref) {
    const ov =
      (ref.id && overrides.byId[ref.id]) || (ref.handle && overrides.byHandle[ref.handle]);
    if (ov) return ov.category === "none" ? null : { entry: ov, source: "override" };
    const e = (ref.id && index.byId[ref.id]) || (ref.handle && index.byHandle[ref.handle]);
    return e ? { entry: e, source: "list" } : null;
  }

  function effectiveAction(entry) {
    let action = settings.actions[entry.category] || "none";
    // Governance: unconfirmed entries may only ever tag.
    if (entry.status === "proposed" && action !== "none") action = "tag";
    return action;
  }

  // ---- applying actions -----------------------------------------------------

  function reset(card) {
    delete card.dataset.sbState;
    const old = card.querySelector(":scope > .sb-tag");
    if (old) old.remove();
  }

  function labelFor(entry) {
    const cat = SB.CATEGORIES[entry.category];
    if (!cat) return null;
    return { text: cat.label + (entry.status === "proposed" ? " (proposed)" : ""), color: cat.color };
  }

  function tag(card, entry) {
    const l = labelFor(entry);
    if (!l) return;
    card.dataset.sbState = "tag";
    const el = document.createElement("span");
    el.className = "sb-tag";
    el.textContent = l.text;
    el.style.setProperty("--sb-color", l.color);
    card.appendChild(el);
  }

  function apply(card, ref, key) {
    reset(card);
    card.dataset.sbKey = key;
    card.dataset.sbVer = String(version);
    const found = lookupFull(ref);
    if (!found) return suspectTag(card, detKey(ref));
    const action = effectiveAction(found.entry);
    if (action === "none") return;
    if (action === "tag") return tag(card, found.entry);
    if (action === "hide") {
      card.dataset.sbState = "hide";
      return;
    }
    // dontRecommend: only the home feed and watch page offer it; elsewhere just hide
    const offersIt = location.pathname === "/" || location.pathname === "/watch";
    if (!offersIt || dnrDone[key] || queued.has(key) || consecutiveFails >= MAX_FAILS) {
      card.dataset.sbState = "hide";
      return;
    }
    queued.add(key);
    card.dataset.sbState = "pending";
    queue.push({ card, key });
    pump();
  }

  function clearAll() {
    document.querySelectorAll("[data-sb-key]").forEach((c) => {
      reset(c);
      delete c.dataset.sbKey;
    });
    const b = document.getElementById("sb-banner");
    if (b) b.remove();
  }

  function updateBanner() {
    let el = document.getElementById("sb-banner");
    const ch = pageChannel();
    const found = ch && lookupFull(ch);
    const l = found && effectiveAction(found.entry) !== "none" && labelFor(found.entry);
    if (!l) {
      if (el) el.remove();
      return;
    }
    if (!el) {
      el = document.createElement("div");
      el.id = "sb-banner";
      el.className = "sb-banner";
      document.body.appendChild(el);
    }
    el.textContent = l.text;
    el.style.setProperty("--sb-color", l.color);
  }

  // Shorts can't be hidden without breaking the player, so skip past them.
  // The player can ignore a click while it's still loading, so retry a few times per video.
  const skips = new Map(); // pathname -> tries
  // Shared across videos: the address changes before the old reel has scrolled away, and acting on
  // that stale reel would skip a channel that isn't listed.
  let lastSkipAt = 0;
  function skipShort() {
    if (!location.pathname.startsWith("/shorts/")) return;
    const tries = skips.get(location.pathname) || 0;
    if (tries >= 12 || Date.now() - lastSkipAt < 1500) return;
    const ch = pageChannel();
    const found = ch && lookupFull(ch);
    if (!found) return;
    const action = effectiveAction(found.entry);
    if (action !== "hide" && action !== "dontRecommend") return;
    const next = document.querySelector('#navigation-button-down button, button[aria-label="Next video"]');
    if (!next) return;
    skips.set(location.pathname, tries + 1);
    lastSkipAt = Date.now();
    document.documentElement.dataset.sbSkips = String(Number(document.documentElement.dataset.sbSkips || 0) + 1);
    next.click();
  }

  function reportCount() {
    const n = document.querySelectorAll('[data-sb-state="hide"], [data-sb-state="pending"]').length;
    if (n === lastCount) return;
    lastCount = n;
    try {
      chrome.runtime.sendMessage({ type: "count", n }).catch(() => {});
    } catch (_) {}
  }

  function scan() {
    if (!settings.enabled) {
      clearAll();
      reportCount();
      return;
    }
    document.querySelectorAll(CARD).forEach((card) => {
      if (card.parentElement && card.parentElement.closest(CARD)) return; // outermost only
      const ref = channelOf(card);
      if (!ref) {
        if (card.dataset.sbKey) {
          reset(card); // recycled into something with no channel
          delete card.dataset.sbKey;
        }
        return;
      }
      const key = ref.id || ref.handle;
      if (!(card.dataset.sbKey === key && card.dataset.sbVer === String(version))) {
        apply(card, ref, key);
      }
      sampleForDetector(card, ref);
    });
    detectWatch();
    updateBanner();
    skipShort();
    reportCount();
  }

  // ---- "Don't recommend channel" -------------------------------------------

  function findMenuItem() {
    const items = document.querySelectorAll(
      'ytd-menu-service-item-renderer, yt-list-item-view-model, tp-yt-paper-item, [role="menuitem"]'
    );
    for (const el of items) {
      if (!el.getClientRects().length) continue; // left over from a closed menu
      if (/don.t recommend (this )?channel/i.test(el.textContent || "")) return el;
    }
    return null;
  }

  async function dontRecommend(card) {
    // In priority order: never fall back to "any button", it could be Watch later or Like.
    const btn = [
      'button[aria-label="Action menu"]',
      'button[aria-label="More actions"]',
      "ytd-menu-renderer yt-icon-button button",
    ].reduce((hit, sel) => hit || card.querySelector(sel), null);
    if (!btn) return false;
    autoClicking = true;
    btn.click();
    autoClicking = false;
    const item = await waitFor(findMenuItem, 2500);
    if (!item) {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      return false;
    }
    item.click();
    return true;
  }

  async function pump() {
    if (running) return;
    running = true;
    while (queue.length) {
      const { card, key } = queue.shift();
      if (!card.isConnected || card.dataset.sbKey !== key) {
        queued.delete(key); // card was recycled; will be re-evaluated when seen again
        continue;
      }
      const ok = await dontRecommend(card);
      if (ok) {
        consecutiveFails = 0;
        dnrDone[key] = Date.now();
        await chrome.storage.local.set({ dnrDone });
      } else {
        if (location.pathname === "/") consecutiveFails++;
        queued.delete(key);
        console.warn("[SlopBlock] couldn't find 'Don't recommend channel' for", key);
      }
      if (card.isConnected) card.dataset.sbState = "hide";
      await sleep(settings.dnrDelayMs);
    }
    running = false;
  }

  // ---- detector (suggestions only; low CPU) ---------------------------------
  // Per new card: read title + channel name (cheap), queue it, and score it during browser idle time.
  // A title costs ~2 microseconds to score; stats are flushed to storage at most every 10 s.

  const TITLE_SEL = "#video-title, h3 a[title], yt-lockup-metadata-view-model a[href^='/watch']";
  const detKey = (ref) => ref.handle || ref.id;
  // Call it on window: Firefox throws if requestIdleCallback is detached from it.
  const idle = window.requestIdleCallback
    ? (fn, opts) => window.requestIdleCallback(fn, opts)
    : (fn) => setTimeout(() => fn({ timeRemaining: () => 8 }), 200);

  function sampleForDetector(card, ref) {
    if (settings.detector === "off") return;
    const key = detKey(ref);
    if (dismissed[key] || lookupFull(ref)) return;
    const el = card.querySelector(TITLE_SEL);
    const title = el ? (el.getAttribute("title") || el.textContent || "").trim() : "";
    if (!title) return;
    const sig = key + "|" + title;
    if (card.dataset.sbDet === sig) return;
    card.dataset.sbDet = sig;
    detectQueue.push({ ref, title });
    scheduleDetect();
  }

  function scheduleDetect() {
    if (detectScheduled) return;
    detectScheduled = true;
    idle(runDetect, { timeout: 2000 });
  }

  function runDetect(deadline) {
    detectScheduled = false;
    while (detectQueue.length && deadline.timeRemaining() > 2) {
      const { ref, title } = detectQueue.shift();
      const st = getStat(ref, ref.name);
      if (!st) continue;
      if (!st.titles.has(title) && st.titles.size < 40 && st.seen < 60) {
        st.titles.add(title);
        const sc = SBDetect.scoreTitle(title);
        st.seen++;
        st.tsum += sc;
        if (sc >= 1) st.hits++;
      }
      finish(st);
    }
    if (detectQueue.length) scheduleDetect();
  }

  function getStat(ref, name) {
    const key = detKey(ref);
    if (dismissed[key]) return null;
    let st = stats.get(key);
    if (!st) {
      const prev = suspects[key] || {};
      st = {
        key,
        id: ref.id || prev.id || null,
        handle: ref.handle || prev.handle || null,
        name: name || prev.name || "",
        seen: prev.seen || 0,
        tsum: prev.tsum || 0,
        hits: prev.hits || 0,
        nameScore: SBDetect.scoreName(name || prev.name, ref.handle || prev.handle),
        watchScore: prev.watchScore || 0,
        watchSignals: prev.watchSignals || [],
        titles: new Set(),
      };
      stats.set(key, st);
      if (stats.size > 2000) stats.delete(stats.keys().next().value);
    }
    if (ref.id && !st.id) st.id = ref.id;
    if (name && !st.name) st.name = name;
    return st;
  }

  function finish(st) {
    const r = SBDetect.channelScore(st);
    if (!r.level) return;
    const prev = suspects[st.key];
    const entry = {
      key: st.key, id: st.id, handle: st.handle, name: st.name,
      seen: st.seen, tsum: st.tsum, hits: st.hits,
      nameScore: st.nameScore, watchScore: st.watchScore, watchSignals: st.watchSignals,
      score: r.score, level: r.level, signals: SBDetect.explain(st), last: Date.now(),
    };
    suspects[st.key] = entry;
    pending[st.key] = entry;
    if (!flushTimer) flushTimer = setTimeout(flush, 10000);
    if (settings.detector === "tag" && (!prev || prev.level !== r.level)) refreshKey(st.key);
  }

  async function flush() {
    flushTimer = null;
    const s = await chrome.storage.local.get("suspects");
    const merged = { ...(s.suspects || {}), ...pending };
    pending = {};
    const keys = Object.keys(merged);
    if (keys.length > 300) {
      keys.sort((a, b) => merged[a].score - merged[b].score)
        .slice(0, keys.length - 300)
        .forEach((k) => delete merged[k]);
    }
    lastSuspectsJson = JSON.stringify(merged);
    await chrome.storage.local.set({ suspects: merged });
  }

  function suspectTag(card, key) {
    if (settings.detector !== "tag" || dismissed[key]) return;
    const s = suspects[key];
    if (!s) return;
    card.dataset.sbState = "tag";
    const el = document.createElement("span");
    el.className = "sb-tag sb-suspect";
    el.textContent = s.level === "high" ? "Likely AI" : "Possibly AI";
    el.style.setProperty("--sb-color", "#9a9a9a");
    card.appendChild(el);
  }

  function refreshKey(key) {
    document.querySelectorAll("[data-sb-key]").forEach((c) => {
      if (c.dataset.sbKey !== key && detKey(channelOf(c) || {}) !== key) return;
      const ref = channelOf(c);
      if (ref) apply(c, ref, ref.id || ref.handle);
    });
  }

  // Watch page: YouTube's own "altered or synthetic" label and AI disclosures in the description.
  function detectWatch() {
    if (settings.detector === "off" || location.pathname !== "/watch") return;
    const v = new URLSearchParams(location.search).get("v");
    if (!v || doneWatch.has(v)) return;
    const root = document.querySelector("ytd-watch-metadata");
    if (!root) return;
    const desc = root.querySelector("#description");
    const text = (desc && desc.textContent) || "";
    const all = root.textContent || "";
    if (text.length < 20 && !/altered or synthetic/i.test(all)) return; // not loaded yet
    const ch = pageChannel();
    if (!ch) return;
    doneWatch.add(v);
    if (dismissed[detKey(ch)] || lookupFull(ch)) return;
    const res = SBDetect.scoreWatch(text, all);
    if (!res.score) return;
    const st = getStat(ch, ch.name);
    if (!st) return;
    st.watchScore = Math.max(st.watchScore, res.score);
    st.watchSignals = [...new Set([...st.watchSignals, ...res.signals])];
    finish(st);
  }

  // ---- "SlopBlock" section inside YouTube's three-dot menu ------------------

  const MENU_BUTTON =
    'button[aria-label="Action menu"], button[aria-label="More actions"], ytd-menu-renderer yt-icon-button button';
  const MARKS = [
    ["human", "100% AI-free"],
    ["assist", "AI-assisted"],
    ["slop", "AI slop"],
    ["none", "Always allow"],
  ];
  let autoClicking = false; // true while dontRecommend() opens a menu itself
  let menuRequest = 0;

  // Which channel is this three-dot button about? null for comment menus and the like.
  function channelForButton(btn) {
    let card = btn.closest(CARD);
    if (card) {
      while (card.parentElement && card.parentElement.closest(CARD)) card = card.parentElement.closest(CARD);
      const onChannelPage = /^\/(@|channel\/)/.test(location.pathname);
      return channelOf(card) || (onChannelPage ? pageChannel() : null);
    }
    // the video's own menu under the player, or the Shorts player
    return btn.closest("ytd-watch-metadata, ytd-reel-video-renderer") ? pageChannel() : null;
  }

  function removeMenuSection() {
    menuRequest++;
    const old = document.getElementById("sb-menu");
    if (old) old.remove();
  }

  const openMenu = () => {
    for (const dd of document.querySelectorAll("ytd-popup-container tp-yt-iron-dropdown")) {
      const host = dd.getClientRects().length && dd.querySelector("ytd-menu-popup-renderer, yt-sheet-view-model");
      if (host) return { dd, host };
    }
    return null;
  };

  function element(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  }

  async function mark(ref, category, label) {
    const { overrides: saved = [] } = await chrome.storage.local.get("overrides");
    await chrome.storage.local.set({ overrides: SB.withOverride(saved, ref, category) });
    const who = ref.name || "@" + ref.handle;
    toast(category ? `${who} marked: ${label}` : `Removed your mark for ${who}`);
  }

  function toast(message) {
    let el = document.getElementById("sb-toast");
    if (el) el.remove();
    el = element("div", "sb-toast", message);
    el.id = "sb-toast";
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3500);
  }

  async function showMenuSection(ref) {
    const request = ++menuRequest;
    await sleep(120); // let YouTube render its own items first
    const menu = await waitFor(openMenu, 2000);
    if (!menu || request !== menuRequest) return;

    const mine =
      (ref.id && overrides.byId[ref.id]) || (ref.handle && overrides.byHandle[ref.handle]) || null;
    const box = element("div");
    box.id = "sb-menu";
    box.appendChild(element("div", "sb-menu-title", "SlopBlock · mark this channel"));
    const item = (category, label) => {
      const b = element("button", "sb-menu-item");
      b.type = "button";
      b.dataset.sbMark = category || "clear";
      b.appendChild(element("span", "sb-dot sb-dot-" + (category || "clear")));
      b.appendChild(element("span", "sb-menu-label", label));
      if (mine && mine.category === category) b.appendChild(element("span", "sb-check", "✓"));
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", keyCode: 27, bubbles: true }));
        removeMenuSection();
        mark(ref, category, label);
      });
      box.appendChild(b);
    };
    for (const [category, label] of MARKS) item(category, label);
    if (mine) item(null, "Remove my mark");
    menu.host.appendChild(box);

    // YouTube sized the popup for its own items: let it grow, and keep it on screen.
    menu.host.style.maxHeight = "none";
    menu.host.style.maxWidth = "none";
    const r = menu.dd.getBoundingClientRect();
    const over = menu.host.getBoundingClientRect();
    if (over.bottom > innerHeight - 8) menu.dd.style.top = Math.max(8, r.top - (over.bottom - innerHeight + 8)) + "px";
    if (over.right > innerWidth - 8) menu.dd.style.left = Math.max(8, r.left - (over.right - innerWidth + 8)) + "px";
  }

  // Capture phase: YouTube stops propagation on many of its buttons.
  document.addEventListener(
    "click",
    (e) => {
      const target = e.target instanceof Element ? e.target : null;
      if (!target || target.closest("#sb-menu")) return;
      removeMenuSection(); // popups are reused, so never leave our section behind
      const btn = target.closest(MENU_BUTTON);
      if (!btn || autoClicking || !settings.enabled) return;
      const ref = channelForButton(btn);
      if (ref) showMenuSection(ref);
    },
    true
  );

  // ---- wiring ---------------------------------------------------------------

  let timer = null;
  // Throttle, don't debounce: a page that never stops changing must not postpone the scan forever.
  const observer = new MutationObserver(() => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      scan();
    }, 300);
  });
  observer.observe(document.body, { childList: true, subtree: true });
  window.addEventListener("yt-navigate-finish", scan);
  document.addEventListener("slopblock-bridge", scan);
  // Scrolling between Shorts doesn't always change the DOM.
  setInterval(() => location.pathname.startsWith("/shorts/") && scan(), 700);

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    // dnrDone is written by this script itself; ignore to avoid reload loops
    const keys = Object.keys(changes).filter(
      (k) =>
        k !== "dnrDone" &&
        !(k === "suspects" && JSON.stringify(changes.suspects.newValue) === lastSuspectsJson)
    );
    const dnrReset = changes.dnrDone && Object.keys(changes.dnrDone.newValue || {}).length === 0;
    if (keys.length || dnrReset) {
      if (dnrReset) queued.clear();
      load();
    }
  });

  // The popup asks which channel the current page belongs to.
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.type !== "getChannel") return;
    const ch = pageChannel();
    if (!ch) return sendResponse(null);
    const found = lookupFull(ch);
    const sus = suspects[detKey(ch)];
    sendResponse({
      ...ch,
      suspect: sus && !dismissed[sus.key] ? { level: sus.level, score: sus.score, signals: sus.signals } : null,
      current: found
        ? { category: found.entry.category, status: found.entry.status || "override", source: found.source }
        : null,
    });
  });

  load();
})();
