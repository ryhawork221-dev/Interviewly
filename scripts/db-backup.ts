/**
 * Backup MongoDB using mongodump and MONGODB_URI from .env
 *
 * Usage:
 *   npm run db:backup
 *   npm run db:backup -- ./backup-20260228-091535
 *
 * Env:
 *   MONGODB_URI — required connection string
 */
import "dotenv/config";
import { spawnSync } from "child_process";
import path from "path";

const uri = process.env.MONGODB_URI?.trim();
if (!uri) {
  console.error("Missing MONGODB_URI in environment");
  process.exit(1);
}

const argDir = process.argv[2]?.trim();
const out = argDir || path.join(process.cwd(), "backup");

console.log(`Backing up to ${out}…`);

const result = spawnSync("mongodump", ["--uri", uri, "--out", out], {
  stdio: "inherit",
  shell: process.platform === "win32",
});

if (result.error) {
  console.error(result.error.message);
  console.error(
    "mongodump not found. Install MongoDB Database Tools: https://www.mongodb.com/try/download/database-tools"
  );
  process.exit(1);
}

process.exit(result.status === 0 ? 0 : result.status ?? 1);
