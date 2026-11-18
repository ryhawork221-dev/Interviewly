/**
 * Delete applications whose associatedJob.originalLink hostname is ziprecruiter.com
 * (including www.ziprecruiter.com and other subdomains).
 *
 * Also deletes interviews linked via associatedApplication (same as the
 * GraphQL deleteApplications mutation).
 *
 * Usage:
 *   npx tsx scripts/delete-ziprecruiter-original-link.ts           # dry-run
 *   npx tsx scripts/delete-ziprecruiter-original-link.ts --apply   # delete
 *
 * Env: MONGODB_URI (required), MONGODB_DB_NAME (optional)
 */
import "dotenv/config";
import { MongoClient, ObjectId } from "mongodb";
import { collections } from "../lib/db";

const MONGODB_URI = process.env.MONGODB_URI;
if (!MONGODB_URI) {
  console.error("Missing MONGODB_URI in environment");
  process.exit(1);
}

const apply = process.argv.includes("--apply");

function hostnameOf(url: unknown): string | null {
  if (typeof url !== "string" || !url.trim()) return null;
  try {
    return new URL(url.trim()).hostname.toLowerCase() || null;
  } catch {
    return null;
  }
}

function isZipRecruiterHost(host: string | null): boolean {
  return !!host && host.includes("ziprecruiter.com");
}

async function main() {
  const client = new MongoClient(MONGODB_URI!);
  await client.connect();
  const db = process.env.MONGODB_DB_NAME
    ? client.db(process.env.MONGODB_DB_NAME)
    : client.db();
  const apps = db.collection(collections.applications);
  const interviews = db.collection(collections.interviews);

  const docs = await apps
    .find(
      { "associatedJob.originalLink": { $regex: /ziprecruiter\.com/i } },
      {
        projection: {
          status: 1,
          "associatedJob.company": 1,
          "associatedJob.title": 1,
          "associatedJob.originalLink": 1,
        },
      }
    )
    .toArray();

  const matches: {
    id: ObjectId;
    status: string;
    company: string;
    title: string;
    originalLink: string;
  }[] = [];

  for (const doc of docs) {
    const job = (doc.associatedJob ?? {}) as {
      company?: string;
      title?: string;
      originalLink?: string;
    };
    const originalLink = (job.originalLink || "").trim();
    if (!isZipRecruiterHost(hostnameOf(originalLink))) continue;

    matches.push({
      id: doc._id as ObjectId,
      status: typeof doc.status === "string" ? doc.status : "(unknown)",
      company: (job.company || "").trim() || "(no company)",
      title: (job.title || "").trim() || "(no title)",
      originalLink,
    });
  }

  console.log(`originalLink hostname contains ziprecruiter.com: ${matches.length}`);
  console.log("");

  if (matches.length > 0) {
    console.log("id\tstatus\tcompany\ttitle\toriginalLink");
    console.log("--\t------\t-------\t-----\t------------");
    for (const row of matches) {
      console.log(
        `${row.id}\t${row.status}\t${row.company}\t${row.title}\t${row.originalLink}`
      );
    }
    console.log("");
  }

  if (!apply) {
    console.log("Dry-run only. Re-run with --apply to delete these applications.");
    await client.close();
    return;
  }

  if (matches.length === 0) {
    console.log("Nothing to delete.");
    await client.close();
    return;
  }

  const ids = matches.map((row) => row.id);
  const interviewResult = await interviews.deleteMany({
    associatedApplication: { $in: ids },
  });
  const appResult = await apps.deleteMany({ _id: { $in: ids } });

  console.log(`Interviews deleted: ${interviewResult.deletedCount}`);
  console.log(`Applications deleted: ${appResult.deletedCount}`);

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
