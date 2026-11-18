/**
 * Set status=accepted on applications that have at least one interview record
 * (interviews.associatedApplication → applications._id).
 *
 * Usage:
 *   npx tsx scripts/mark-applications-with-interviews-accepted.ts           # dry-run
 *   npx tsx scripts/mark-applications-with-interviews-accepted.ts --apply   # write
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

async function main() {
  const client = new MongoClient(MONGODB_URI!);
  await client.connect();
  const db = process.env.MONGODB_DB_NAME
    ? client.db(process.env.MONGODB_DB_NAME)
    : client.db();
  const apps = db.collection(collections.applications);
  const interviews = db.collection(collections.interviews);

  const appIds = (
    await interviews.distinct("associatedApplication")
  ).filter((id): id is ObjectId => id instanceof ObjectId);

  console.log(`Interview-linked application IDs: ${appIds.length}`);

  const filter = {
    _id: { $in: appIds },
    status: { $ne: "accepted" },
  };

  const matched = await apps.countDocuments(filter);
  console.log(`Applications to mark accepted (status ≠ accepted): ${matched}`);

  if (!apply) {
    console.log("Dry-run only. Re-run with --apply to update status.");
    await client.close();
    return;
  }

  const now = new Date();
  const result = await apps.updateMany(filter, {
    $set: {
      status: "accepted",
      updatedAt: now,
      acceptedAt: now,
    },
  });

  console.log(`Matched: ${result.matchedCount}`);
  console.log(`Modified: ${result.modifiedCount}`);

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
