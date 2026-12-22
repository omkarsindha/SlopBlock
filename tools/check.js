// Fast static checks: every script parses, JSON is valid, versions agree, the community list passes.
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const run = (...args) => execFileSync(process.execPath, args, { stdio: "inherit", cwd: root });

for (const dir of ["extension", "tools", "tests"])
  for (const f of fs.readdirSync(path.join(root, dir))) if (f.endsWith(".js")) run("--check", path.join(dir, f));

const json = (f) => JSON.parse(fs.readFileSync(path.join(root, f), "utf8"));
const versions = [json("package.json").version, json("extension/manifest.json").version];
if (versions[0] !== versions[1]) throw new Error("version mismatch: " + versions.join(" vs "));
json("extension/list.json");
run("tools/validate-list.js");
console.log("checks OK");
