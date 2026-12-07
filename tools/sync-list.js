// Validates list/list.json, then copies it into the extension as the bundled fallback.
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
execFileSync(process.execPath, [path.join(__dirname, "validate-list.js")], { stdio: "inherit" });
fs.copyFileSync(path.join(root, "list", "list.json"), path.join(root, "extension", "list.json"));
console.log("Copied list/list.json -> extension/list.json");
