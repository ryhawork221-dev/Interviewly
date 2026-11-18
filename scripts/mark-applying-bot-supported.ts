/**
 * Set bot=true on applications with status=applying whose job URL is supported
 * by the apply bot (`isBotSupportedJobUrl` from lib/botApplicationUrl.ts).
 *
 * Uses associatedJob.originalLink, falling back to associatedJob.link.
 * Skips docs that already have bot=true.
 *
 * Usage:
 *   npx tsx scripts/mark-applying-bot-supported.ts           # dry-run
 *   npx tsx scripts/mark-applying-bot-supported.ts --apply   # write
 *
 * Env: MONGODB_URI (required), MONGODB_DB_NAME (optional)
 */
import "dotenv/config";
import { MongoClient, ObjectId } from "mongodb";
import { isBotSupportedJobUrl } from "../lib/botApplicationUrl";
import { collections } from "../lib/db";

const MONGODB_URI = process.env.MONGODB_URI;
if (!MONGODB_URI) {
  console.error("Missing MONGODB_URI in environment");
  process.exit(1);
}

const apply = process.argv.includes("--apply");

async function main() {
  const client = new MongoClient(MONGODB_URI!);
  await client.connect();
  const db = process.env.MONGODB_DB_NAME
    ? client.db(process.env.MONGODB_DB_NAME)
    : client.db();
  const coll = db.collection(collections.applications);

  const filter = {
    status: "applying",
    bot: { $ne: true },
  };

  const docs = await coll
    .find(filter, {
      projection: {
        "associatedJob.originalLink": 1,
        "associatedJob.link": 1,
      },
    })
    .toArray();

  const ids: ObjectId[] = [];
  const hostCounts = new Map<string, number>();

  for (const doc of docs) {
    const job = (doc.associatedJob ?? {}) as {
      originalLink?: string;
      link?: string;
    };
    const url = (job.originalLink || job.link || "").trim();
    if (!isBotSupportedJobUrl(url)) continue;

    ids.push(doc._id as ObjectId);
    try {
      const host = new URL(url).hostname.toLowerCase();
      hostCounts.set(host, (hostCounts.get(host) ?? 0) + 1);
    } catch {
      hostCounts.set("(invalid)", (hostCounts.get("(invalid)") ?? 0) + 1);
    }
  }

  console.log(`status=applying, bot≠true — scanned: ${docs.length}`);
  console.log(`bot-supported URLs to mark bot=true: ${ids.length}`);
  console.log("");

  const rows = [...hostCounts.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0])
  );
  if (rows.length > 0) {
    console.log("count\thost");
    console.log("-----\t----");
    for (const [host, count] of rows) {
      console.log(`${count}\t${host}`);
    }
    console.log("");
  }

  if (!apply) {
    console.log("Dry-run only. Re-run with --apply to set bot=true.");
    await client.close();
    return;
  }

  if (ids.length === 0) {
    console.log("Nothing to update.");
    await client.close();
    return;
  }

  const result = await coll.updateMany(
    { _id: { $in: ids } },
    {
      $set: {
        bot: true,
        updatedAt: new Date(),
      },
    }
  );

  console.log(`Matched: ${result.matchedCount}`);
  console.log(`Modified: ${result.modifiedCount}`);

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
