// Shared helpers: build a throwaway copy of the extension with a fixture list, launch Chrome/Firefox with it.
const fs = require("fs");
const os = require("os");
const path = require("path");
const puppeteer = require("puppeteer");
const { firefoxManifest } = require("../tools/build-packages.js");

const EXT = path.join(__dirname, "..", "extension");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The copy can't reach a list URL, so the background script falls back to the bundled fixture list.
function testExtension(browserName, channels) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `slopblock-${browserName}-`));
  fs.cpSync(EXT, dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "list.json"), JSON.stringify({ schema: 1, channels }));
  const shared = path.join(dir, "shared.js");
  fs.writeFileSync(
    shared,
    fs.readFileSync(shared, "utf8").replace(/https:\/\/raw\.githubusercontent\.com\/[^"]+/g, "https://list.invalid/list.json")
  );
  if (browserName === "firefox") {
    const file = path.join(dir, "manifest.json");
    fs.writeFileSync(file, JSON.stringify(firefoxManifest(JSON.parse(fs.readFileSync(file, "utf8"))), null, 2));
  }
  return dir;
}

async function launch(browserName, extDir) {
  const ci = process.env.CI ? ["--no-sandbox"] : [];
  const headless = process.env.HEADED ? false : true;
  if (browserName === "firefox") {
    const browser = await puppeteer.launch({ browser: "firefox", headless });
    await browser.installExtension(extDir);
    return browser;
  }
  return puppeteer.launch({ headless, pipe: true, enableExtensions: [extDir], args: ["--lang=en-US", ...ci] });
}

async function until(fn, what, timeout = 20000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      last = await fn();
      if (last) return last;
    } catch (e) {
      last = e.message;
    }
    await sleep(250);
  }
  throw new Error(`timed out waiting for ${what} (last: ${JSON.stringify(last)})`);
}

module.exports = { testExtension, launch, until, sleep };
