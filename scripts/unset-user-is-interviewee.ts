/**
 * Unset legacy `isInterviewee` from the users collection.
 * All users are interviewees; the flag is no longer used.
 *
 * Usage:
 *   npx tsx scripts/unset-user-is-interviewee.ts           # dry-run (count only)
 *   npx tsx scripts/unset-user-is-interviewee.ts --apply   # write changes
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

const apply = process.argv.includes("--apply");

async function main() {
  const client = new MongoClient(MONGODB_URI!);
  await client.connect();
  const db = process.env.MONGODB_DB_NAME
    ? client.db(process.env.MONGODB_DB_NAME)
    : client.db();
  const coll = db.collection(collections.users);

  const filter = { isInterviewee: { $exists: true } };
  const count = await coll.countDocuments(filter);
  console.log(`Users with isInterviewee: ${count}`);

  if (!apply) {
    console.log("Dry-run only. Re-run with --apply to unset the field.");
    await client.close();
    return;
  }

  const result = await coll.updateMany(filter, { $unset: { isInterviewee: "" } });
  console.log(`Modified: ${result.modifiedCount}`);
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
