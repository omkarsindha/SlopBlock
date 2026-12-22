// Runs in the page's own JS world (manifest "world": "MAIN").
// Some YouTube cards (watch-page sidebar, parts of the home feed) have no channel link in the HTML;
// the channel only exists in the card's data object. This copies it onto data- attributes so the
// isolated content script can read it. It reads nothing else and sends nothing anywhere.
(() => {
  const CARD = "yt-lockup-view-model, ytd-rich-item-renderer, ytd-compact-video-renderer";
  const LINK = 'a[href^="/@"], a[href^="/channel/"]';
  const seen = new WeakMap(); // card -> data object already processed

  function dataOf(card) {
    try {
      if (card.data && typeof card.data === "object") return card.data;
      const d = card.rawProps && card.rawProps.data;
      return typeof d === "function" ? d() : d || null;
    } catch (_) {
      return null;
    }
  }

  // Depth-limited search for the first channel browseEndpoint.
  function findEndpoint(obj, depth) {
    if (!obj || typeof obj !== "object" || depth > 14) return null;
    const b = obj.browseEndpoint;
    if (b && typeof b.browseId === "string" && b.browseId.startsWith("UC")) return b;
    for (const k of Object.keys(obj)) {
      const found = findEndpoint(obj[k], depth + 1);
      if (found) return found;
    }
    return null;
  }

  function channelFrom(data) {
    const content = data.content || data;
    const lockup = content.lockupViewModel || (content.metadata && content);
    const meta = lockup && lockup.metadata && lockup.metadata.lockupMetadataViewModel;
    if (meta) {
      const ep = findEndpoint(meta.image, 0) || findEndpoint(meta.metadata, 0);
      if (!ep) return null;
      let name = "";
      try {
        name = meta.metadata.contentMetadataViewModel.metadataRows[0].metadataParts[0].text.content;
      } catch (_) {}
      return { ep, name };
    }
    const video = content.videoRenderer || content;
    const byline = video.shortBylineText || video.longBylineText || video.ownerText;
    const run = byline && byline.runs && byline.runs[0];
    const ep = run && run.navigationEndpoint && run.navigationEndpoint.browseEndpoint;
    return ep && ep.browseId ? { ep, name: run.text } : null;
  }

  function set(card, key, value) {
    if (value) {
      if (card.getAttribute(key) !== value) card.setAttribute(key, value);
    } else if (card.hasAttribute(key)) card.removeAttribute(key);
  }

  function run() {
    let changed = false;
    document.querySelectorAll(CARD).forEach((card) => {
      if (card.querySelector(LINK)) return;
      const data = dataOf(card);
      if (!data || seen.get(card) === data) return;
      seen.set(card, data);
      const ch = channelFrom(data);
      const before = card.getAttribute("data-sb-cid");
      set(card, "data-sb-cid", ch && ch.ep.browseId);
      set(card, "data-sb-chandle", ch && ch.ep.canonicalBaseUrl);
      set(card, "data-sb-cname", ch && ch.name);
      if (before !== card.getAttribute("data-sb-cid")) changed = true;
    });
    if (changed) document.dispatchEvent(new CustomEvent("slopblock-bridge"));
  }

  let timer = null;
  const schedule = () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      run();
    }, 300);
  };
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener("yt-navigate-finish", schedule);
  schedule();
})();
