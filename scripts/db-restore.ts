/**
 * Restore MongoDB using mongorestore and MONGODB_URI from .env
 *
 * Usage:
 *   npm run db:restore
 *   npm run db:restore -- ./backup-20260228-091535
 *
 * Env:
 *   MONGODB_URI — required connection string
 */
import "dotenv/config";
import { spawnSync } from "child_process";
import fs from "fs";
import path from "path";

const uri = process.env.MONGODB_URI?.trim();
if (!uri) {
  console.error("Missing MONGODB_URI in environment");
  process.exit(1);
}

const argDir = process.argv[2]?.trim();
const dir = argDir || path.join(process.cwd(), "backup");

if (!fs.existsSync(dir)) {
  console.error(`Backup directory not found: ${dir}`);
  process.exit(1);
}

console.log(`Restoring from ${dir}…`);

const result = spawnSync("mongorestore", ["--uri", uri, "--drop", dir], {
  stdio: "inherit",
  shell: process.platform === "win32",
});

if (result.error) {
  console.error(result.error.message);
  console.error(
    "mongorestore not found. Install MongoDB Database Tools: https://www.mongodb.com/try/download/database-tools"
  );
  process.exit(1);
}

process.exit(result.status === 0 ? 0 : result.status ?? 1);
