/**
 * Count applications with status=accepted, grouped by the domain (hostname)
 * of associatedJob.originalLink (fallback: associatedJob.link).
 *
 * Usage: npx tsx scripts/count-accepted-by-original-link-domain.ts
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

function domain(url: unknown): string {
  if (typeof url !== "string" || !url.trim()) return "(missing)";
  try {
    return new URL(url.trim()).hostname.toLowerCase() || "(invalid)";
  } catch {
    return "(invalid)";
  }
}

async function main() {
  const client = new MongoClient(MONGODB_URI!);
  await client.connect();
  const db = process.env.MONGODB_DB_NAME
    ? client.db(process.env.MONGODB_DB_NAME)
    : client.db();
  const coll = db.collection(collections.applications);

  const filter = { status: "accepted" };

  const docs = await coll
    .find(filter, {
      projection: {
        "associatedJob.originalLink": 1,
        "associatedJob.link": 1,
      },
    })
    .toArray();

  const counts = new Map<string, number>();
  for (const doc of docs) {
    const job = (doc.associatedJob ?? {}) as {
      originalLink?: string;
      link?: string;
    };
    const host = domain(job.originalLink || job.link);
    counts.set(host, (counts.get(host) ?? 0) + 1);
  }

  const rows = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  console.log(`status=accepted — total: ${docs.length}`);
  console.log(`distinct domains: ${rows.length}`);
  console.log("");
  console.log("count\tdomain");
  console.log("-----\t------");
  for (const [host, count] of rows) {
    console.log(`${count}\t${host}`);
  }

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
