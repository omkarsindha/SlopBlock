// Minimal stand-ins for YouTube pages, mirroring the DOM shapes the extension relies on
// (checked against the real site; see tests/live.js).
const id = (c) => "UC" + c.repeat(22);

const LIST = [
  { handle: "@slopfactory", id: id("s"), category: "slop", status: "confirmed" },
  { handle: "@helperchan", category: "assist", status: "confirmed" },
  { handle: "@realperson", category: "human", status: "confirmed" },
  { handle: "@maybeslop", category: "slop", status: "proposed" },
  { handle: "@disputed", category: "slop", status: "disputed" },
  { id: id("s"), category: "slop", status: "confirmed" },
];

const page = (body) => `<!doctype html><html><head><meta charset="utf-8"><title>mock</title></head><body>${body}</body></html>`;

// Cards with a channel link (home feed, search). The menu mimics YouTube's popup.
const card = (tag, handle, n = 1) => `
<${tag} id="${handle}-${n}">
  <a href="/watch?v=${handle}${n}"><span id="video-title" title="Video ${n} by ${handle}">Video ${n} by ${handle}</span></a>
  <ytd-channel-name><a href="/@${handle}">${handle}</a></ytd-channel-name>
  <button aria-label="More actions" data-menu="${handle}">menu</button>
</${tag}>`;

const menuScript = `
<script>
  addEventListener("click", (e) => {
    const b = e.target.closest("[data-menu]");
    if (!b) return;
    document.querySelector("ytd-popup-container")?.remove();
    const pop = document.createElement("ytd-popup-container");
    const dropdown = document.createElement("tp-yt-iron-dropdown");
    dropdown.style.cssText = "display:block;position:fixed;top:20px;right:20px";
    const list = document.createElement("ytd-menu-popup-renderer");
    list.style.display = "block";
    const item = document.createElement("yt-list-item-view-model");
    item.textContent = "Don\\u2019t recommend channel";
    item.onclick = () => {
      document.body.dataset.dnr = [document.body.dataset.dnr, b.dataset.menu].filter(Boolean).join(",");
      pop.remove();
    };
    list.append(item);
    dropdown.append(list);
    pop.append(dropdown);
    document.body.append(pop);
  });
  addEventListener("keydown", (e) => e.key === "Escape" && document.querySelector("ytd-popup-container")?.remove());
</script>`;

const HANDLES = ["slopfactory", "helperchan", "realperson", "maybeslop", "disputed", "unknownchan"];
// a comment's menu: same kind of button, but not about a video
const comment = '<ytd-comment-view-model><button aria-label="Action menu" data-menu="comment" id="comment-menu">menu</button></ytd-comment-view-model>';
const home = page(HANDLES.map((h) => card("ytd-rich-item-renderer", h)).join("") + card("ytd-rich-item-renderer", "slopfactory", 2) + menuScript);
const results = page(HANDLES.map((h) => card("ytd-video-renderer", h)).join("") + comment + menuScript);

// Watch sidebar: no channel link in the HTML; the channel only exists in the card's data object.
const watch = page(`
<yt-lockup-view-model id="bridged"><a href="/watch?v=x">Bridged video</a></yt-lockup-view-model>
<yt-lockup-view-model id="bridged-other"><a href="/watch?v=y">Other video</a></yt-lockup-view-model>
<script>
  const data = (cid, base) => ({ metadata: { lockupMetadataViewModel: {
    image: { decoratedAvatarViewModel: { rendererContext: { commandContext: { onTap: { innertubeCommand: {
      browseEndpoint: { browseId: cid, canonicalBaseUrl: base } } } } } } },
    metadata: { contentMetadataViewModel: { metadataRows: [{ metadataParts: [{ text: { content: "Chan" } }] }] } },
  } } });
  const set = (sel, d) => (document.querySelector(sel).rawProps = { data: () => d });
  set("#bridged", data("${id("s")}", "/@slopfactory"));
  set("#bridged-other", data("${id("o")}", "/@someoneelse"));
  document.body.append(document.createElement("div")); // wake the observers
</script>`);

// Shorts player: "Next video" moves from a listed channel to an unlisted one.
const shorts = page(`
<ytd-reel-video-renderer style="display:block;height:100vh">
  <a href="/@slopfactory/shorts" id="who">slopfactory</a>
</ytd-reel-video-renderer>
<button aria-label="Next video" style="position:fixed;bottom:0;right:0">next</button>
<script>
  document.querySelector("button").onclick = () => {
    document.body.dataset.clicks = Number(document.body.dataset.clicks || 0) + 1;
    history.pushState({}, "", "/shorts/second");
    setTimeout(() => {
      const a = document.querySelector("#who");
      a.href = "/@unknownchan/shorts";
      a.textContent = "unknownchan";
    }, 900);
  };
</script>`);

const channel = page(`<div>channel page</div>`);

function route(url) {
  const { pathname } = new URL(url);
  if (pathname === "/") return home;
  if (pathname === "/results") return results;
  if (pathname === "/watch") return watch;
  if (pathname.startsWith("/shorts/")) return shorts;
  if (pathname.startsWith("/@")) return channel;
  return page("");
}

module.exports = { LIST, route };
