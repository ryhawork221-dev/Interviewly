/**
 * Re-sort job JSON filenames in data/job-json so Avraham files come first,
 * then William files, each group ordered by current timestamp with +1s steps
 * starting from 1779854802931.
 *
 * Usage:
 *   npm run resort-job-json           # apply renames
 *   npm run resort-job-json -- --dry-run   # preview only
 */
import { promises as fs } from "fs";
import path from "path";

const JOB_JSON_DIR = process.env.EXTENSION_STORAGE_DIR || "data/job-json";
const START_TIMESTAMP = 1779854802931;
const TIMESTAMP_STEP_MS = 1000;

interface JobFileEntry {
  sourceName: string;
  oldTimestamp: number;
  companySuffix: string;
  profileName: string;
}

interface RenamePlan extends JobFileEntry {
  newTimestamp: number;
  newName: string;
  newStoredAt: string;
}

function getJobJsonDir(): string {
  return path.isAbsolute(JOB_JSON_DIR)
    ? JOB_JSON_DIR
    : path.join(process.cwd(), JOB_JSON_DIR);
}

function parseFilename(name: string): { timestamp: number; companySuffix: string } | null {
  const match = name.match(/^(\d+)_(.+)\.json$/);
  if (!match) return null;
  return { timestamp: Number(match[1]), companySuffix: match[2] };
}

function profileGroup(profileName: string): number {
  if (profileName.includes("Avraham")) return 0;
  if (profileName.includes("William")) return 1;
  return 2;
}

async function readJobEntries(dir: string): Promise<JobFileEntry[]> {
  const names = await fs.readdir(dir);
  const entries: JobFileEntry[] = [];

  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const parsed = parseFilename(name);
    if (!parsed) {
      console.warn("Skip (unexpected filename):", name);
      continue;
    }

    const filePath = path.join(dir, name);
    let profileName = "unknown";
    try {
      const raw = await fs.readFile(filePath, "utf8");
      const job = JSON.parse(raw) as { profile?: { info?: { name?: string } } };
      profileName = String(job.profile?.info?.name ?? "unknown").trim() || "unknown";
    } catch (e) {
      console.warn("Skip (invalid JSON):", name, e);
      continue;
    }

    entries.push({
      sourceName: name,
      oldTimestamp: parsed.timestamp,
      companySuffix: parsed.companySuffix,
      profileName,
    });
  }

  return entries;
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const jobDir = getJobJsonDir();

  const entries = await readJobEntries(jobDir);
  if (entries.length === 0) {
    console.log("No JSON files in", jobDir);
    return;
  }

  entries.sort((a, b) => {
    const groupDiff = profileGroup(a.profileName) - profileGroup(b.profileName);
    if (groupDiff !== 0) return groupDiff;
    if (a.oldTimestamp !== b.oldTimestamp) return a.oldTimestamp - b.oldTimestamp;
    return a.sourceName.localeCompare(b.sourceName);
  });

  const avrahamCount = entries.filter((e) => profileGroup(e.profileName) === 0).length;
  const williamCount = entries.filter((e) => profileGroup(e.profileName) === 1).length;
  const otherCount = entries.length - avrahamCount - williamCount;

  const plan: RenamePlan[] = entries.map((entry, index) => {
    const newTimestamp = START_TIMESTAMP + index * TIMESTAMP_STEP_MS;
    return {
      ...entry,
      newTimestamp,
      newName: `${newTimestamp}_${entry.companySuffix}.json`,
      newStoredAt: new Date(newTimestamp).toISOString(),
    };
  });

  const renames = plan.filter((p) => p.sourceName !== p.newName);

  console.log(`Directory: ${jobDir}`);
  console.log(
    `Files: ${entries.length} (Avraham: ${avrahamCount}, William: ${williamCount}, other: ${otherCount})`
  );
  console.log(
    `Timestamp range: ${START_TIMESTAMP} .. ${START_TIMESTAMP + (entries.length - 1) * TIMESTAMP_STEP_MS}`
  );
  console.log(`Renames needed: ${renames.length}`);

  if (dryRun) {
    console.log("\nDry run — first 10 planned renames:");
    for (const p of renames.slice(0, 10)) {
      console.log(`  ${p.sourceName} -> ${p.newName} (${p.profileName})`);
    }
    if (renames.length > 10) {
      console.log(`  ... and ${renames.length - 10} more`);
    }
    console.log("\nDry run — boundary (last Avraham / first William):");
    if (avrahamCount > 0) {
      const lastAvraham = plan[avrahamCount - 1];
      console.log(`  last Avraham: ${lastAvraham.sourceName} -> ${lastAvraham.newName}`);
    }
    if (williamCount > 0) {
      const firstWilliam = plan[avrahamCount];
      console.log(`  first William: ${firstWilliam.sourceName} -> ${firstWilliam.newName}`);
    }
    return;
  }

  if (renames.length === 0) {
    console.log("Already sorted; nothing to do.");
    return;
  }

  // Phase 1: unique temp names to avoid collisions
  const tempBySource = new Map<string, string>();
  for (let i = 0; i < renames.length; i++) {
    const p = renames[i];
    const tempName = `__resort_tmp_${i}.json`;
    await fs.rename(path.join(jobDir, p.sourceName), path.join(jobDir, tempName));
    tempBySource.set(p.sourceName, tempName);
  }

  // Phase 2: final names and sync _storedAt
  for (const p of plan) {
    if (p.sourceName === p.newName) continue;

    const tempName = tempBySource.get(p.sourceName);
    if (!tempName) continue;

    const tempPath = path.join(jobDir, tempName);
    const raw = await fs.readFile(tempPath, "utf8");
    const job = JSON.parse(raw) as Record<string, unknown>;
    if ("_storedAt" in job) {
      job._storedAt = p.newStoredAt;
      await fs.writeFile(tempPath, JSON.stringify(job, null, 2) + "\n", "utf8");
    }
    await fs.rename(tempPath, path.join(jobDir, p.newName));
  }

  console.log("Done. Renamed", renames.length, "file(s).");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
