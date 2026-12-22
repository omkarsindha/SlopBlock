const $ = (id) => document.getElementById(id);
const ACTION_LABELS = {
  none: "Nothing",
  tag: "Tag",
  hide: "Hide",
  dontRecommend: "Don't recommend",
};

let settings = SB.mergeSettings();
let overrides = [];

async function save() {
  await chrome.storage.local.set({ settings, overrides });
}

function renderActions() {
  const box = $("actions");
  box.replaceChildren();
  for (const [cat, info] of Object.entries(SB.CATEGORIES)) {
    const row = document.createElement("div");
    row.className = "cat-row";
    const name = document.createElement("div");
    name.className = "name";
    const dot = document.createElement("span");
    dot.className = "dot " + cat;
    name.append(dot, info.label);
    const chips = document.createElement("div");
    chips.className = "chips";
    for (const a of SB.ACTIONS) {
      const chip = document.createElement("button");
      chip.className = "chip" + (settings.actions[cat] === a ? " on" : "");
      chip.textContent = ACTION_LABELS[a];
      chip.onclick = () => {
        settings.actions[cat] = a;
        save();
        renderActions();
      };
      chips.append(chip);
    }
    row.append(name, chips);
    box.append(row);
  }
}

const DETECTOR_MODES = { off: "Off", suggest: "Suggest only", tag: "Tag possible AI" };

function renderDetectorChips() {
  const box = $("detectorChips");
  box.replaceChildren();
  for (const [mode, label] of Object.entries(DETECTOR_MODES)) {
    const chip = document.createElement("button");
    chip.className = "chip" + (settings.detector === mode ? " on" : "");
    chip.textContent = label;
    chip.onclick = () => {
      settings.detector = mode;
      save();
      renderDetectorChips();
    };
    box.append(chip);
  }
}

async function renderSuspects() {
  const { suspects = {}, dismissed = {} } = await chrome.storage.local.get(["suspects", "dismissed"]);
  const t = $("suspectTable");
  const rows = Object.values(suspects).sort((a, b) => b.score - a.score).slice(0, 25);
  t.replaceChildren(row("th", ["Suspected channel", "Why", ""]));
  if (!rows.length) {
    t.append(row("td", ["Nothing flagged yet. Browse YouTube for a while.", "", ""]));
    return;
  }
  for (const s of rows) {
    const tr = row("td", [`${s.name || "@" + s.handle} (${s.level})`, (s.signals || []).join("; "), ""]);
    tr.children[1].className = "muted";
    tr.children[2].className = "chips";
    const act = (label, fn) => {
      const b = document.createElement("button");
      b.className = "chip";
      b.textContent = label;
      b.onclick = async () => {
        await fn();
        const cur = await chrome.storage.local.get(["suspects"]);
        delete cur.suspects[s.key];
        await chrome.storage.local.set({ suspects: cur.suspects });
        renderSuspects();
        renderOverrides();
      };
      tr.children[2].append(b);
    };
    const addOverride = (category) => async () => {
      overrides.push({ id: s.id || undefined, handle: s.handle || undefined, name: s.name || undefined, category });
      await save();
    };
    act("AI slop", addOverride("slop"));
    act("AI-assisted", addOverride("assist"));
    act("Not AI", async () => {
      dismissed[s.key] = Date.now();
      await chrome.storage.local.set({ dismissed });
    });
    t.append(tr);
  }
}

// <tr> of plain-text cells
function row(tag, texts) {
  const tr = document.createElement("tr");
  for (const text of texts) {
    const cell = document.createElement(tag);
    cell.textContent = text;
    tr.append(cell);
  }
  return tr;
}

function renderOverrides() {
  const t = $("ovTable");
  t.replaceChildren(row("th", ["Channel", "Category", ""]));
  overrides.forEach((o, i) => {
    const catLabel = o.category === "none" ? "Never touch" : SB.CATEGORIES[o.category].label;
    const who = o.name || (o.handle ? "@" + o.handle : o.id);
    const tr = row("td", [who, catLabel, ""]);
    const remove = document.createElement("button");
    remove.className = "chip";
    remove.textContent = "Remove";
    tr.children[2].append(remove);
    remove.onclick = () => {
      overrides.splice(i, 1);
      save();
      renderOverrides();
    };
    t.append(tr);
  });
}

async function renderStatus() {
  const { list } = await chrome.storage.local.get("list");
  $("listStatus").textContent = list
    ? `${list.channels.length} channels · ${list.source} · ${new Date(list.fetchedAt).toLocaleString()}`
    : "No list loaded yet";
}

async function init() {
  const s = await chrome.storage.local.get(["settings", "overrides"]);
  settings = SB.mergeSettings(s.settings);
  overrides = s.overrides || [];

  const sel = $("ovCat");
  for (const [k, v] of Object.entries(SB.CATEGORIES)) sel.add(new Option(v.label, k));
  sel.add(new Option("Never touch", "none"));

  $("listUrl").value = settings.listUrl;
  $("listUrl").onchange = () => {
    settings.listUrl = $("listUrl").value.trim() || SB.DEFAULT_SETTINGS.listUrl;
    save();
  };
  $("includeProposed").checked = settings.includeProposed;
  $("includeProposed").onchange = () => {
    settings.includeProposed = $("includeProposed").checked;
    save();
  };
  $("refresh").onclick = async () => {
    $("listStatus").textContent = "Refreshing…";
    const r = await chrome.runtime.sendMessage({ type: "refresh" });
    await renderStatus();
    if (!r.ok) $("listStatus").textContent += "  (fetch failed: " + r.error + ")";
  };
  $("ovAdd").onclick = () => {
    const raw = $("ovHandle").value.trim();
    if (!raw) return;
    const entry = { category: $("ovCat").value };
    if (/^UC[\w-]{22}$/.test(raw)) entry.id = raw;
    else entry.handle = SB.normHandle(raw);
    overrides.push(entry);
    $("ovHandle").value = "";
    save();
    renderOverrides();
  };
  $("enabled").checked = settings.enabled;
  $("enabled").onchange = () => {
    settings.enabled = $("enabled").checked;
    save();
  };
  $("export").onclick = () => {
    const blob = new Blob([JSON.stringify({ overrides }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "slopblock-overrides.json";
    a.click();
    URL.revokeObjectURL(a.href);
  };
  $("import").onclick = () => $("importFile").click();
  $("importFile").onchange = async () => {
    try {
      const data = JSON.parse(await $("importFile").files[0].text());
      const valid = (data.overrides || []).filter(
        (o) => (o.id || o.handle) && (o.category === "none" || SB.CATEGORIES[o.category])
      );
      overrides = overrides.concat(valid);
      await save();
      renderOverrides();
      $("backupMsg").textContent = `Imported ${valid.length}.`;
    } catch (e) {
      $("backupMsg").textContent = "Import failed: " + e.message;
    }
  };
  $("resetDnr").onclick = async () => {
    await chrome.storage.local.set({ dnrDone: {} });
    $("resetDnr").textContent = "Done";
  };

  renderActions();
  renderDetectorChips();
  renderSuspects();
  renderOverrides();
  renderStatus();

  // the list downloads in the background, and the detector writes while you browse
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.list) renderStatus();
    if (changes.suspects) renderSuspects();
  });
}

init();
