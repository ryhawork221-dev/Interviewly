import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const cacheDir = path.join(os.homedir(), ".cache", "puppeteer");
const chromeRoot = path.join(cacheDir, "chrome");

function hasInstalledChrome() {
  if (!fs.existsSync(chromeRoot)) return false;
  for (const entry of fs.readdirSync(chromeRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const win = path.join(chromeRoot, entry.name, "chrome-win64", "chrome.exe");
    const linux = path.join(chromeRoot, entry.name, "chrome-linux64", "chrome");
    const mac = path.join(
      chromeRoot,
      entry.name,
      "chrome-mac-arm64",
      "Google Chrome for Testing.app",
      "Contents",
      "MacOS",
      "Google Chrome for Testing"
    );
    if (fs.existsSync(win) || fs.existsSync(linux) || fs.existsSync(mac)) return true;
  }
  return false;
}

if (hasInstalledChrome()) {
  console.log("Puppeteer Chrome already installed.");
  process.exit(0);
}

console.log("Installing Puppeteer Chrome…");
execSync("npx puppeteer browsers install chrome", {
  stdio: "inherit",
  env: { ...process.env, PUPPETEER_CACHE_DIR: cacheDir },
});
