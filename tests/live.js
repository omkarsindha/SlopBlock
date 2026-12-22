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
      return {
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
  const searchHandle = await page.evaluate(() =>
    document.querySelector('ytd-video-renderer a[href^="/@"]').getAttribute("href").slice(2)
  );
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

  const list = [{ handle: "@" + searchHandle, category: "slop", status: "confirmed" }];
  for (const id of sidebarIds) list.push({ id, category: "slop", status: "confirmed" });
  list.push({ handle: "@NASA", category: "slop", status: "confirmed" });

  browser = await launch(browserName, testExtension(browserName, list));
  page = await browser.newPage();
  await page.setViewport({ width: 1400, height: 900 });

  await open(page, "https://www.youtube.com/results?search_query=space+facts");
  let s = await stats(page);
  check(s.hidden > 0, "search results: listed channel hidden", JSON.stringify(s));

  await open(page, "https://www.youtube.com/watch?v=aqz-KE-bpKQ");
  s = await stats(page);
  check(s.matched >= s.total * 0.8, "watch sidebar: cards matched to channels", JSON.stringify(s));
  check(s.hidden > 0, "watch sidebar: listed channel hidden", JSON.stringify(s));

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
  check(!!skipped, "shorts: listed channel skipped", `${href} -> ${new URL(page.url()).pathname}`);

  await browser.close();
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
