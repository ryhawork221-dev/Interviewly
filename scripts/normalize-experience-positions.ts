/**
 * Soft-normalize experience on profiles and applications:
 * - Convert legacy `description` string → descriptionLines (without deleting data)
 * - Sort nested positions reverse-chronologically
 * - Sync parent title to the most recent position when positions exist
 * - Does NOT rewrite single-position experiences into positions[] (legacy remains valid)
 *
 * Usage:
 *   npx tsx scripts/normalize-experience-positions.ts           # dry-run
 *   npx tsx scripts/normalize-experience-positions.ts --apply   # write
 *
 * Env: MONGODB_URI (required), MONGODB_DB_NAME (optional)
 */
import "dotenv/config";
import { MongoClient, ObjectId } from "mongodb";
import { collections } from "../lib/db";
import {
  normalizeExperience,
  sortPositionsReverseChronological,
  syncExperienceTitleFromPositions,
} from "../lib/experience";
import type { ExperienceItem } from "../types";

const MONGODB_URI = process.env.MONGODB_URI;
if (!MONGODB_URI) {
  console.error("Missing MONGODB_URI in environment");
  process.exit(1);
}

const apply = process.argv.includes("--apply");

function experienceChanged(before: unknown, after: ExperienceItem): boolean {
  return JSON.stringify(before) !== JSON.stringify(after);
}

function normalizeList(raw: unknown): { next: ExperienceItem[]; changed: number } {
  if (!Array.isArray(raw)) return { next: [], changed: 0 };
  let changed = 0;
  const next = raw.map((item) => {
    let exp = normalizeExperience(item);
    if (exp.positions?.length) {
      exp = syncExperienceTitleFromPositions({
        ...exp,
        positions: sortPositionsReverseChronological(exp.positions),
        // Keep company-level lines if present (read compat); do not delete.
      });
    }
    if (experienceChanged(item, exp)) changed += 1;
    return exp;
  });
  return { next, changed };
}

async function main() {
  const client = new MongoClient(MONGODB_URI!);
  await client.connect();
  const db = process.env.MONGODB_DB_NAME
    ? client.db(process.env.MONGODB_DB_NAME)
    : client.db();

  const profiles = db.collection(collections.profiles);
  const applications = db.collection(collections.applications);

  let profileDocs = 0;
  let profileItems = 0;
  let appDocs = 0;
  let appItems = 0;

  const profileCursor = profiles.find({}, { projection: { profile: 1 } });
  for await (const doc of profileCursor) {
    const body = (doc.profile && typeof doc.profile === "object" ? doc.profile : {}) as Record<
      string,
      unknown
    >;
    const { next, changed } = normalizeList(body.experience);
    if (!changed) continue;
    profileDocs += 1;
    profileItems += changed;
    console.log(`profile ${String(doc._id)}: ${changed} experience item(s)`);
    if (apply) {
      await profiles.updateOne(
        { _id: doc._id as ObjectId },
        { $set: { "profile.experience": next, updatedAt: new Date() } }
      );
    }
  }

  const appCursor = applications.find({}, { projection: { resume: 1 } });
  for await (const doc of appCursor) {
    const body = (doc.resume && typeof doc.resume === "object" ? doc.resume : {}) as Record<
      string,
      unknown
    >;
    const { next, changed } = normalizeList(body.experience);
    if (!changed) continue;
    appDocs += 1;
    appItems += changed;
    console.log(`application ${String(doc._id)}: ${changed} experience item(s)`);
    if (apply) {
      await applications.updateOne(
        { _id: doc._id as ObjectId },
        { $set: { "resume.experience": next, updatedAt: new Date() } }
      );
    }
  }

  console.log(
    `${apply ? "Applied" : "Dry-run"}: profiles ${profileDocs} docs / ${profileItems} items; applications ${appDocs} docs / ${appItems} items`
  );
  if (!apply) console.log("Re-run with --apply to write changes.");
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
