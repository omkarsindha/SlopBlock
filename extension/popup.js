const $ = (id) => document.getElementById(id);
let channel = null;
let tabId = null;

const sameChannel = (o) =>
  (channel.id && o.id === channel.id) || (channel.handle && o.handle === channel.handle);

async function getOverrides() {
  const { overrides } = await chrome.storage.local.get("overrides");
  return overrides || [];
}

async function setCategory(cat) {
  const next = (await getOverrides()).filter((o) => !sameChannel(o));
  if (cat) {
    next.push({
      id: channel.id || undefined,
      handle: channel.handle || undefined,
      name: channel.name || undefined,
      category: cat,
    });
  }
  await chrome.storage.local.set({ overrides: next });
  await refresh();
}

async function refresh() {
  try {
    channel = await chrome.tabs.sendMessage(tabId, { type: "getChannel" });
  } catch (_) {
    channel = null;
  }
  $("none").hidden = !!channel;
  $("chan").hidden = !channel;
  if (!channel) return;
  $("name").textContent = channel.name || (channel.handle ? "@" + channel.handle : channel.id);
  const cur = channel.current;
  $("statusDot").className = "dot " + (cur ? cur.category : "none");
  if (!cur) $("status").textContent = "Not listed";
  else {
    const label = cur.category === "none" ? "Never touch" : SB.CATEGORIES[cur.category].label;
    const src = cur.source === "override" ? "your override" : "community list, " + cur.status;
    $("status").textContent = `${label} · ${src}`;
  }
  const sus = channel.suspect;
  $("suspect").hidden = !sus || !!cur;
  if (sus && !cur) {
    $("suspect").textContent =
      `Detector: ${sus.level === "high" ? "likely" : "possibly"} AI (suggestion only). ` +
      sus.signals.join("; ") + ".";
  }
  document.querySelectorAll("button[data-cat]").forEach((b) => {
    const mine = cur && cur.source === "override" && cur.category === b.dataset.cat;
    b.classList.toggle("on", !!mine);
  });
}

async function init() {
  const s = await chrome.storage.local.get("settings");
  const settings = SB.mergeSettings(s.settings);
  $("enabled").checked = settings.enabled;
  $("enabled").onchange = async () => {
    settings.enabled = $("enabled").checked;
    await chrome.storage.local.set({ settings });
  };
  $("opts").onclick = () => chrome.runtime.openOptionsPage();

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  tabId = tab && tab.id;
  if (tabId == null) return refresh();

  document.querySelectorAll("button[data-cat]").forEach((b) => {
    b.onclick = () => setCategory(b.dataset.cat);
  });
  $("clear").onclick = () => setCategory(null);
  $("copy").onclick = async () => {
    const cur = channel && channel.current;
    if (!cur || cur.category === "none") {
      $("msg").textContent = "Classify the channel first.";
      return;
    }
    const entry = {
      id: channel.id || "",
      handle: channel.handle ? "@" + channel.handle : "",
      name: channel.name || "",
      category: cur.category,
      status: "proposed",
      evidence: [],
      added: new Date().toISOString().slice(0, 10),
    };
    await navigator.clipboard.writeText(JSON.stringify(entry, null, 2));
    $("msg").textContent = "Copied. Add evidence links, then open a proposal (see CONTRIBUTING.md).";
  };
  await refresh();
}

init();
