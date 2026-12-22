// Chrome runs this as a service worker (needs importScripts); Firefox loads shared.js via manifest "scripts".
if (typeof importScripts === "function") importScripts("shared.js");

async function refreshList() {
  const { settings } = await chrome.storage.local.get("settings");
  const url = SB.mergeSettings(settings).listUrl;
  try {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const list = await res.json();
    if (list.schema !== 1 || !Array.isArray(list.channels)) throw new Error("bad list format");
    await chrome.storage.local.set({ list: { ...list, fetchedAt: Date.now(), source: url } });
    return { ok: true, count: list.channels.length };
  } catch (e) {
    // Fall back to the bundled list only if nothing is cached yet.
    const { list } = await chrome.storage.local.get("list");
    if (!list) {
      const bundled = await (await fetch(chrome.runtime.getURL("list.json"))).json();
      await chrome.storage.local.set({ list: { ...bundled, fetchedAt: Date.now(), source: "bundled" } });
    }
    return { ok: false, error: String(e) };
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create("refresh", { periodInMinutes: 720 });
  chrome.action.setBadgeBackgroundColor({ color: "#d64545" });
  refreshList();
});
chrome.runtime.onStartup.addListener(refreshList);
chrome.alarms.onAlarm.addListener((a) => a.name === "refresh" && refreshList());

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return;
  if (msg.type === "refresh") {
    refreshList().then(sendResponse);
    return true;
  }
  if (msg.type === "count" && sender.tab) {
    chrome.action.setBadgeText({ tabId: sender.tab.id, text: msg.n ? String(msg.n) : "" });
  }
});
