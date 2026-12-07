// Validates list/list.json against GOVERNANCE.md rules. Run: node tools/validate-list.js [path]
const fs = require("fs");
const path = require("path");

const file = process.argv[2] || path.join(__dirname, "..", "list", "list.json");
const CATS = ["human", "assist", "slop"];
const STATUSES = ["proposed", "confirmed", "disputed"];
const errors = [];
const err = (i, msg) => errors.push(`channels[${i}]: ${msg}`);

let data;
try {
  data = JSON.parse(fs.readFileSync(file, "utf8"));
} catch (e) {
  console.error("Cannot read/parse", file, e.message);
  process.exit(1);
}
if (data.schema !== 1) errors.push("schema must be 1");
if (!Array.isArray(data.channels)) errors.push("channels must be an array");

const seenIds = new Map();
const seenHandles = new Map();
(data.channels || []).forEach((c, i) => {
  if (!/^UC[\w-]{22}$/.test(c.id || "")) err(i, "id must look like UC + 22 chars");
  if (!/^@[\w.\-]{3,}$/.test(c.handle || "")) err(i, "handle must start with @");
  if (!CATS.includes(c.category)) err(i, `category must be one of ${CATS}`);
  if (!STATUSES.includes(c.status)) err(i, `status must be one of ${STATUSES}`);
  if (!c.name) err(i, "name is required");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.added || "")) err(i, "added must be YYYY-MM-DD");
  const ev = Array.isArray(c.evidence) ? c.evidence : [];
  if (!ev.length) err(i, "evidence is required");
  if (ev.some((u) => !/^https?:\/\//.test(u))) err(i, "evidence entries must be http(s) URLs");
  if (c.category === "slop" && c.status === "confirmed" && ev.length < 2)
    err(i, "confirmed slop needs at least 2 evidence links");
  if (c.status === "confirmed") {
    const r = Array.isArray(c.reviewed_by) ? c.reviewed_by : [];
    if (new Set(r).size < 2) err(i, "confirmed needs 2 distinct reviewed_by entries");
  }
  const h = (c.handle || "").toLowerCase();
  if (c.id && seenIds.has(c.id)) err(i, `duplicate id (also #${seenIds.get(c.id)})`);
  if (h && seenHandles.has(h)) err(i, `duplicate handle (also #${seenHandles.get(h)})`);
  seenIds.set(c.id, i);
  seenHandles.set(h, i);
});

if (errors.length) {
  console.error(errors.join("\n"));
  console.error(`\n${errors.length} problem(s)`);
  process.exit(1);
}
console.log(`OK: ${(data.channels || []).length} channel(s)`);
