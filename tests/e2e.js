// End-to-end tests in a real browser with the extension installed, against mock YouTube pages.
// Run: node tests/e2e.js chrome|firefox   (HEADED=1 to watch)
const assert = require("assert");
const { testExtension, launch, until, sleep } = require("./harness");
const { LIST, route } = require("./fixtures");

const browserName = process.argv[2] || "chrome";

async function openMock(browser, path) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 800 });
  page.pageErrors = [];
  page.on("pageerror", (e) => page.pageErrors.push(e.message));
  await page.setRequestInterception(true);
  page.on("request", (req) => {
    if (req.url().startsWith("https://www.youtube.com/"))
      req.respond({ status: 200, contentType: "text/html; charset=utf-8", body: route(req.url()) });
    else req.continue();
  });
  await page.goto("https://www.youtube.com" + path, { waitUntil: "load" });
  return page;
}

// state of a card: "hide" | "tag:<text>" | "pending" | "" (untouched)
const state = (page, cardId) =>
  page.evaluate((i) => {
    const el = document.getElementById(i);
    if (!el) return "missing";
    const s = el.dataset.sbState || "";
    return s === "tag" ? "tag:" + el.querySelector(".sb-tag").textContent : s;
  }, cardId);

const expectState = (page, cardId, want, timeout) =>
  until(async () => (await state(page, cardId)) === want, `${cardId} to be "${want}"`, timeout);

const tests = {
  async "home feed: tags, hides, and clicks 'Don't recommend' exactly once"(browser) {
    const page = await openMock(browser, "/");
    await expectState(page, "slopfactory-1", "hide");
    await expectState(page, "slopfactory-2", "hide");
    await expectState(page, "helperchan-1", "tag:AI-assisted");
    await expectState(page, "realperson-1", "tag:100% AI-free");
    await until(() => page.evaluate(() => document.body.dataset.dnr), "the Don't recommend click");
    assert.strictEqual(await page.evaluate(() => document.body.dataset.dnr), "slopfactory");
    assert.strictEqual(await page.evaluate(() => getComputedStyle(document.getElementById("slopfactory-1")).display), "none");
    // unconfirmed, disputed and unlisted channels are left visible
    assert.strictEqual(await state(page, "maybeslop-1"), "");
    assert.strictEqual(await state(page, "disputed-1"), "");
    assert.strictEqual(await state(page, "unknownchan-1"), "");
    assert.deepStrictEqual(page.pageErrors, []);
    await page.close();

    // the click is remembered: a new visit hides without clicking again
    const again = await openMock(browser, "/");
    await expectState(again, "slopfactory-1", "hide");
    await sleep(1500);
    assert.strictEqual(await again.evaluate(() => document.body.dataset.dnr || ""), "");
    await again.close();
  },

  async "search results: hides without touching menus"(browser) {
    const page = await openMock(browser, "/results?search_query=x");
    await expectState(page, "slopfactory-1", "hide");
    await expectState(page, "helperchan-1", "tag:AI-assisted");
    await sleep(1000);
    assert.strictEqual(await page.evaluate(() => document.body.dataset.dnr || ""), "");
    await page.close();
  },

  async "three-dot menu: marking a channel applies at once and persists"(browser) {
    const page = await openMock(browser, "/results?search_query=m");
    const openMenu = async (cardId) => {
      await page.click(`[id="${cardId}"] button[aria-label="More actions"]`);
      await until(() => page.$("#sb-menu"), "the SlopBlock menu section");
    };
    await expectState(page, "slopfactory-1", "hide"); // the extension is up
    await openMenu("unknownchan-1");
    assert.strictEqual(await page.$$eval("#sb-menu button", (b) => b.length), 4);
    await page.click('#sb-menu [data-sb-mark="slop"]');
    await expectState(page, "unknownchan-1", "hide");

    // re-mark a listed channel; the current mark is ticked and can be removed
    await openMenu("helperchan-1");
    await page.click('#sb-menu [data-sb-mark="none"]');
    await expectState(page, "helperchan-1", "");
    await openMenu("helperchan-1");
    assert.strictEqual(await page.$eval("#sb-menu .sb-check", (e) => e.parentElement.dataset.sbMark), "none");
    await page.click('#sb-menu [data-sb-mark="clear"]');
    await expectState(page, "helperchan-1", "tag:AI-assisted");

    // menus that aren't about a video get nothing
    await page.click("#comment-menu");
    await sleep(800);
    assert.strictEqual(await page.$("#sb-menu"), null);
    assert.deepStrictEqual(page.pageErrors, []);
    await page.close();

    const again = await openMock(browser, "/results?search_query=m2");
    await expectState(again, "unknownchan-1", "hide");
    await again.close();
  },

  async "cards are still processed while the page never stops changing"(browser) {
    const page = await openMock(browser, "/results?search_query=busy");
    await expectState(page, "slopfactory-1", "hide");
    await page.evaluate(() => {
      setInterval(() => document.body.append(document.createElement("i")), 100);
      const late = document.getElementById("slopfactory-1").cloneNode(true);
      late.id = "late";
      delete late.dataset.sbKey;
      delete late.dataset.sbState;
      document.body.append(late);
    });
    await expectState(page, "late", "hide", 5000);
    await page.close();
  },

  async "watch sidebar: cards without channel links are matched through the page bridge"(browser) {
    const page = await openMock(browser, "/watch?v=abc");
    await expectState(page, "bridged", "hide");
    assert.strictEqual(await state(page, "bridged-other"), "");
    await page.close();
  },

  async "recycled card is re-evaluated"(browser) {
    const page = await openMock(browser, "/results?search_query=y");
    await expectState(page, "slopfactory-1", "hide");
    await page.evaluate(() => {
      const card = document.getElementById("slopfactory-1");
      card.querySelector("ytd-channel-name a").setAttribute("href", "/@unknownchan");
      card.append(document.createElement("i")); // a DOM change, as YouTube re-rendering would cause
    });
    await expectState(page, "slopfactory-1", "");
    await page.close();
  },

  async "shorts: skips a listed channel and stops at an unlisted one"(browser) {
    const page = await openMock(browser, "/shorts/first");
    await until(() => page.evaluate(() => location.pathname === "/shorts/second"), "the Short to be skipped");
    await sleep(2500);
    assert.strictEqual(await page.evaluate(() => location.pathname), "/shorts/second");
    // one click only: the old reel still being on screen must not skip the next channel too
    assert.strictEqual(await page.evaluate(() => document.body.dataset.clicks), "1");
    await page.close();
  },

  async "channel page: banner for listed channels only"(browser) {
    const banner = (p) => p.evaluate(() => document.getElementById("sb-banner")?.textContent || "");
    const listed = await openMock(browser, "/@slopfactory");
    await until(async () => (await banner(listed)) === "AI slop", "banner");
    const other = await openMock(browser, "/@unknownchan");
    await sleep(1500);
    assert.strictEqual(await banner(other), "");
    await listed.close();
    await other.close();
  },
};

// Extension pages (settings, popup). Chrome only: Firefox automation can't open moz-extension:// pages.
const chromeTests = {
  async "settings page renders and a changed action takes effect"(browser) {
    const worker = await browser.waitForTarget((t) => t.type() === "service_worker");
    const base = worker.url().split("/").slice(0, 3).join("/");
    const options = await browser.newPage();
    const errors = [];
    options.on("pageerror", (e) => errors.push(e.message));
    await options.goto(base + "/options.html", { waitUntil: "load" });
    await until(() => options.evaluate(() => document.querySelectorAll("#actions .chip").length === 12), "action chips");
    await until(() => options.$eval("#listStatus", (e) => e.textContent.includes("6 channels")), "list status");
    // set "AI-assisted" to Hide
    await options.evaluate(() => [...document.querySelectorAll("#actions .cat-row")][1].querySelectorAll(".chip")[2].click());
    const page = await openMock(browser, "/results?search_query=z");
    await expectState(page, "helperchan-1", "hide");

    // personal override "never touch" beats the list, live
    await options.bringToFront();
    await options.type("#ovHandle", "@slopfactory");
    await options.select("#ovCat", "none");
    await options.click("#ovAdd");
    await page.bringToFront();
    await expectState(page, "slopfactory-1", "");

    // master switch
    await options.bringToFront();
    await options.click("#enabled");
    await page.bringToFront();
    await expectState(page, "helperchan-1", "");
    assert.deepStrictEqual(errors, []);
    await options.close();
    await page.close();
  },

  async "detector flags a templated channel but never hides it"(browser) {
    const worker = await browser.waitForTarget((t) => t.type() === "service_worker").then((t) => t.worker());
    const page = await openMock(browser, "/results?search_query=d");
    await page.evaluate(() => {
      const titles = ["10 Facts You Won't Believe", "Top 10 Secrets Nobody Tells You", "7 Reasons The Untold Truth Will Shock You"];
      for (const t of titles) {
        const el = document.createElement("ytd-video-renderer");
        el.innerHTML = '<a href="/watch?v=1"><span id="video-title"></span></a><a href="/@spacefacts84729">Space Facts Daily</a>';
        el.querySelector("span").textContent = t;
        el.id = "d" + t.length;
        document.body.append(el);
      }
    });
    const flagged = await until(
      () => worker.evaluate(async () => (await chrome.storage.local.get("suspects")).suspects?.spacefacts84729),
      "a stored suspect",
      30000
    );
    assert.ok(["medium", "high"].includes(flagged.level));
    assert.strictEqual(await page.evaluate(() => document.querySelector("[data-sb-key='spacefacts84729']").dataset.sbState || ""), "");
    await page.close();
  },

  async "popup renders without errors"(browser) {
    const worker = await browser.waitForTarget((t) => t.type() === "service_worker");
    const popup = await browser.newPage();
    const errors = [];
    popup.on("pageerror", (e) => errors.push(e.message));
    await popup.goto(worker.url().split("/").slice(0, 3).join("/") + "/popup.html", { waitUntil: "load" });
    await until(() => popup.evaluate(() => !document.getElementById("none").hidden), "popup empty state");
    assert.deepStrictEqual(errors, []);
    await popup.close();
  },
};

(async () => {
  const all = browserName === "chrome" ? { ...tests, ...chromeTests } : tests;
  let failed = 0;
  for (const [name, fn] of Object.entries(all)) {
    // fresh browser and profile per test, so stored state never leaks between them
    const browser = await launch(browserName, testExtension(browserName, LIST));
    try {
      await fn(browser);
      console.log(`PASS [${browserName}] ${name}`);
    } catch (e) {
      failed++;
      console.error(`FAIL [${browserName}] ${name}\n  ${e.stack.split("\n").slice(0, 4).join("\n  ")}`);
    } finally {
      await browser.close();
    }
  }
  console.log(`${Object.keys(all).length - failed}/${Object.keys(all).length} passed`);
  process.exit(failed ? 1 : 0);
})();
