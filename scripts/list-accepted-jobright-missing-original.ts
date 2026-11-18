/**
 * List accepted applications whose job URL is on jobright.ai and that do not
 * yet have a real original (employer/ATS) link.
 *
 * "Missing original" means:
 * - associatedJob.originalLink is empty, OR
 * - originalLink hostname is also jobright.ai
 *
 * Usage: npx tsx scripts/list-accepted-jobright-missing-original.ts
 *
 * Prints a JSON array of { id, link } for the browser backfill console script.
 *
 * Env: MONGODB_URI (required), MONGODB_DB_NAME (optional)
 */
import "dotenv/config";
import { MongoClient } from "mongodb";
import { collections } from "../lib/db";

const MONGODB_URI = process.env.MONGODB_URI;
if (!MONGODB_URI) {
  console.error("Missing MONGODB_URI in environment");
  process.exit(1);
}

function hostnameOf(url: unknown): string | null {
  if (typeof url !== "string" || !url.trim()) return null;
  try {
    return new URL(url.trim()).hostname.toLowerCase() || null;
  } catch {
    return null;
  }
}

function isJobrightHost(host: string | null): boolean {
  if (!host) return false;
  return host === "jobright.ai" || host.endsWith(".jobright.ai");
}

function hasRealOriginalLink(originalLink: unknown): boolean {
  const originalHost = hostnameOf(originalLink);
  if (!originalHost) return false;
  if (isJobrightHost(originalHost)) return false;
  return true;
}

async function main() {
  const client = new MongoClient(MONGODB_URI!);
  await client.connect();
  const db = process.env.MONGODB_DB_NAME
    ? client.db(process.env.MONGODB_DB_NAME)
    : client.db();
  const coll = db.collection(collections.applications);

  const docs = await coll
    .find(
      { status: "accepted" },
      {
        projection: {
          "associatedJob.link": 1,
          "associatedJob.originalLink": 1,
        },
      }
    )
    .toArray();

  const rows: { id: string; link: string }[] = [];

  for (const doc of docs) {
    const job = (doc.associatedJob ?? {}) as {
      link?: string;
      originalLink?: string;
    };
    const link = (job.link || "").trim();
    const linkHost = hostnameOf(link);
    if (!isJobrightHost(linkHost)) continue;
    if (hasRealOriginalLink(job.originalLink)) continue;
    rows.push({ id: String(doc._id), link });
  }

  console.error(`status=accepted — scanned: ${docs.length}`);
  console.error(`jobright.ai link, missing real originalLink: ${rows.length}`);
  console.error("");
  // JSON on stdout so it can be piped / copied into the console script.
  console.log(JSON.stringify(rows, null, 2));

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
