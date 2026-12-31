// Smoke test against the REAL youtube.com, signed out. Not run in CI (YouTube varies and may rate-limit).
// Run: npm run test:live            (Chrome)
//      npm run test:live -- firefox
// It can't check the signed-in home feed or "Don't recommend channel".
const { testExtension, launch, until, sleep } = require("./harness");

const browserName = process.argv[2] || "chrome";

(async () => {
  const results = [];
  const check = (ok, name, detail) => {
    results.push(ok);
    console.log(`${ok ? "PASS" : "FAIL"} [${browserName}] ${name} ${detail || ""}`);
  };
  const stats = (page) =>
    page.evaluate(() => {
      const CARD = "ytd-rich-item-renderer, ytd-video-renderer, yt-lockup-view-model";
      const cards = [...document.querySelectorAll(CARD)].filter((c) => !c.parentElement.closest(CARD));
      const organic = cards.filter((c) => !c.querySelector('a[href*="googleadservices"]') && !/Sponsored/.test(c.textContent));
      return {
        organic: organic.length,
        organicMatched: organic.filter((c) => c.dataset.sbKey).length,
        total: cards.length,
        matched: cards.filter((c) => c.dataset.sbKey).length,
        hidden: cards.filter((c) => c.dataset.sbState === "hide").length,
      };
    });
  const open = async (page, url) => {
    await page.goto(url, { waitUntil: "load", timeout: 60000 });
    await sleep(6000);
  };

  // Pick real channels from a first visit, without the extension knowing them yet.
  let browser = await launch(browserName, testExtension(browserName, []));
  let page = await browser.newPage();
  await page.setViewport({ width: 1400, height: 900 });
  await open(page, "https://www.youtube.com/results?search_query=space+facts");
  const searchHandles = await page.evaluate(() => [
    ...new Set([...document.querySelectorAll('ytd-video-renderer a[href^="/@"]')].map((a) => a.getAttribute("href").slice(2))),
  ]);
  await open(page, "https://www.youtube.com/watch?v=aqz-KE-bpKQ");
  // Sidebar picks change between loads, so list every channel seen there.
  const sidebarIds = await until(
    () =>
      page.evaluate(() => {
        const ids = [...document.querySelectorAll("[data-sb-cid]")].map((e) => e.getAttribute("data-sb-cid"));
        return ids.length > 5 ? [...new Set(ids)] : null;
      }),
    "bridge.js to label the sidebar cards"
  ).catch(() => []);
  await browser.close();

  const list = searchHandles.map((h) => ({ handle: "@" + h, category: "slop", status: "confirmed" }));
  for (const id of sidebarIds) list.push({ id, category: "slop", status: "confirmed" });
  list.push({ handle: "@NASA", category: "slop", status: "confirmed" });

  browser = await launch(browserName, testExtension(browserName, list));
  page = await browser.newPage();
  await page.setViewport({ width: 1400, height: 900 });

  await open(page, "https://www.youtube.com/results?search_query=space+facts");
  let s = await stats(page);
  check(s.organicMatched >= s.organic * 0.8, "search results: cards matched to channels", JSON.stringify(s));
  check(s.hidden > 0, "search results: listed channel hidden", JSON.stringify(s));

  await open(page, "https://www.youtube.com/watch?v=aqz-KE-bpKQ");
  s = await stats(page);
  check(s.organicMatched >= s.organic * 0.8, "watch sidebar: cards matched to channels", JSON.stringify(s));
  check(s.hidden > 0, "watch sidebar: listed channel hidden", JSON.stringify(s));

  // the SlopBlock section inside YouTube's real menus (both menu styles)
  for (const [where, url, button] of [
    ["search", "https://www.youtube.com/results?search_query=cooking", "ytd-video-renderer button[aria-label='Action menu']"],
    ["sidebar", "https://www.youtube.com/watch?v=aqz-KE-bpKQ", "yt-lockup-view-model button[aria-label='More actions']"],
  ]) {
    await open(page, url);
    let handle = null;
    for (const h of await page.$$(button)) {
      if (await h.evaluate((e) => e.getClientRects().length > 0 && !e.closest('[data-sb-state="hide"]'))) {
        handle = h;
        break;
      }
    }
    await handle.click();
    const shown = await until(
      () => page.evaluate(() => {
        const items = [...document.querySelectorAll("#sb-menu button")];
        const box = document.getElementById("sb-menu");
        if (!box || /rgba\(.*, 0\)$|transparent/.test(getComputedStyle(box).backgroundColor)) return false;
        return items.length >= 4 && items.every((b) => {
          const r = b.getBoundingClientRect();
          return r.height > 0 && r.bottom <= innerHeight && b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        });
      }),
      "menu section fully visible"
    ).catch(() => false);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/menu-${browserName}-${where}.png` });
    check(!!shown, `${where}: SlopBlock options visible and clickable in the three-dot menu`);
    await page.keyboard.press("Escape");
  }

  await open(page, "https://www.youtube.com/@NASA/videos");
  const banner = await page.evaluate(() => document.getElementById("sb-banner")?.textContent);
  check(banner === "AI slop", "channel page: banner shown", JSON.stringify(banner));

  await open(page, "https://www.youtube.com/@NASA/shorts");
  const href = await page.evaluate(() => document.querySelector('a[href^="/shorts/"]')?.getAttribute("href"));
  // YouTube sometimes renders an empty player in headless browsers (with or without extensions): reload then.
  let skipped = false;
  for (let attempt = 0; attempt < 4 && !skipped; attempt++) {
    await page.goto("https://www.youtube.com" + href, { waitUntil: "load", timeout: 60000 });
    skipped = await until(() => page.evaluate((h) => location.pathname !== h, href), "Short to be skipped", 12000).catch(
      () => false
    );
    if (!skipped && (await page.evaluate(() => !!document.querySelector("ytd-reel-video-renderer")))) break;
  }
  const player = await page.evaluate(() =>
    JSON.stringify({
      clicks: document.documentElement.dataset.sbSkips || "0",
      banner: document.getElementById("sb-banner")?.textContent,
      reels: [...document.querySelectorAll("ytd-reel-video-renderer")].map((r) => [
        Math.round(r.getBoundingClientRect().top),
        r.querySelector('a[href^="/@"], a[href^="/channel/"]')?.getAttribute("href"),
      ]),
    })
  );
  const empty = !skipped && JSON.parse(player).reels.length === 0;
  if (empty) console.log(`SKIP [${browserName}] shorts: YouTube rendered an empty player, nothing to test`);
  else check(!!skipped, "shorts: listed channel skipped", `${href} -> ${new URL(page.url()).pathname} ${player}`);

  await browser.close();
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
