// Builds store zips into dist/: Chrome/Edge (as-is) and Firefox (patched manifest).
// Run: node tools/build-packages.js
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const root = path.join(__dirname, "..");
const extDir = path.join(root, "extension");
const distDir = path.join(root, "dist");

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

// Minimal zip writer (deflate, forward-slash paths, fixed timestamp for reproducible output).
function makeZip(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name);
    const comp = zlib.deflateRawSync(f.data);
    const crc = crc32(f.data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0x0800, 6);
    lh.writeUInt16LE(8, 8);
    lh.writeUInt16LE(0, 10);
    lh.writeUInt16LE(0x21, 12);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18);
    lh.writeUInt32LE(f.data.length, 22);
    lh.writeUInt16LE(name.length, 26);
    parts.push(lh, name, comp);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt16LE(8, 10);
    ch.writeUInt16LE(0, 12);
    ch.writeUInt16LE(0x21, 14);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20);
    ch.writeUInt32LE(f.data.length, 24);
    ch.writeUInt16LE(name.length, 28);
    ch.writeUInt32LE(offset, 42);
    central.push(ch, name);
    offset += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}

function walk(dir, base = "") {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const rel = base ? base + "/" + e.name : e.name;
    if (e.isDirectory()) out.push(...walk(path.join(dir, e.name), rel));
    else out.push({ name: rel, data: fs.readFileSync(path.join(dir, e.name)) });
  }
  return out;
}

// Firefox: event-page background instead of a service worker, plus add-on id and data declaration.
function firefoxManifest(manifest) {
  const ff = JSON.parse(JSON.stringify(manifest));
  delete ff.minimum_chrome_version;
  ff.background = { scripts: ["shared.js", "background.js"] };
  ff.browser_specific_settings = {
    gecko: {
      id: "slopblock@omkarsindha.github.io",
      strict_min_version: "140.0",
      data_collection_permissions: { required: ["none"] },
    },
    gecko_android: { strict_min_version: "142.0" },
  };
  return ff;
}

function build() {
  const manifest = JSON.parse(fs.readFileSync(path.join(extDir, "manifest.json"), "utf8"));
  const files = walk(extDir);
  const ffFiles = files.map((f) =>
    f.name === "manifest.json"
      ? { name: f.name, data: Buffer.from(JSON.stringify(firefoxManifest(manifest), null, 2) + "\n") }
      : f
  );
  fs.rmSync(distDir, { recursive: true, force: true });
  // unpacked Firefox copy, for web-ext lint and about:debugging
  for (const f of ffFiles) {
    const out = path.join(distDir, "firefox", f.name);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, f.data);
  }
  for (const [name, list] of [["chrome", files], ["firefox", ffFiles]]) {
    const zip = path.join(distDir, `slopblock-${name}-${manifest.version}.zip`);
    fs.writeFileSync(zip, makeZip(list));
    console.log(`Built ${path.relative(root, zip)} (${list.length} files)`);
  }
}

module.exports = { firefoxManifest };
if (require.main === module) build();
