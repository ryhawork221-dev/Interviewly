/**
 * Unset legacy fields from the applications collection:
 *   stage, interestStatement, generationPrompt, generationResponse
 *
 * Usage:
 *   npx tsx scripts/unset-application-legacy-fields.ts           # dry-run (count only)
 *   npx tsx scripts/unset-application-legacy-fields.ts --apply   # write changes
 *
 * Env: MONGODB_URI (required), MONGODB_DB_NAME (optional)
 */
import "dotenv/config";
import { MongoClient } from "mongodb";
import { collections } from "../lib/db";

const FIELDS = [
  "stage",
  "interestStatement",
  "generationPrompt",
  "generationResponse",
] as const;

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
    $or: FIELDS.map((field) => ({ [field]: { $exists: true } })),
  };

  const matched = await coll.countDocuments(filter);
  console.log(
    `Applications with at least one of [${FIELDS.join(", ")}]: ${matched}`
  );

  if (!apply) {
    console.log("Dry-run only. Re-run with --apply to unset these fields.");
    await client.close();
    return;
  }

  const unset = Object.fromEntries(FIELDS.map((field) => [field, ""]));
  const result = await coll.updateMany(filter, { $unset: unset });

  console.log(`Matched: ${result.matchedCount}`);
  console.log(`Modified: ${result.modifiedCount}`);

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
