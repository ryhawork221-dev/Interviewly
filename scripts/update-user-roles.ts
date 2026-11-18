/**
 * Set `role` on users that are missing a valid value, and drop leftover `isAdmin`.
 *
 *   existing admin | bidder | interviewee  → kept
 *   otherwise                              → interviewee
 *
 * Usage:
 *   npx tsx scripts/update-user-roles.ts           # dry-run
 *   npx tsx scripts/update-user-roles.ts --apply   # write changes
 *
 * Env: MONGODB_URI (required), MONGODB_DB_NAME (optional)
 */
import "dotenv/config";
import { MongoClient } from "mongodb";
import { collections } from "../lib/db";
import { isUserRole, normalizeUserRole } from "../lib/userRole";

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

  const users = await coll
    .find({}, { projection: { email: 1, role: 1, isAdmin: 1 } })
    .toArray();
  console.log(`Users: ${users.length}`);

  const updates = users.map((user) => {
    const role = normalizeUserRole(user.role);
    return {
      _id: user._id,
      email: String(user.email ?? ""),
      role,
      unsetIsAdmin: Object.prototype.hasOwnProperty.call(user, "isAdmin"),
      skip: isUserRole(user.role) && !Object.prototype.hasOwnProperty.call(user, "isAdmin"),
    };
  });

  const pending = updates.filter((u) => !u.skip);
  console.log(`Already migrated: ${updates.length - pending.length}`);
  console.log(`Set admin: ${pending.filter((u) => u.role === "admin").length}`);
  console.log(`Set bidder: ${pending.filter((u) => u.role === "bidder").length}`);
  console.log(`Set interviewee: ${pending.filter((u) => u.role === "interviewee").length}`);
  console.log(`Unset leftover isAdmin: ${pending.filter((u) => u.unsetIsAdmin).length}`);

  if (!apply) {
    console.log("Dry-run only. Re-run with --apply to write changes.");
    console.log("After migrate, assign bidder in Admin → Users.");
    await client.close();
    return;
  }

  let modified = 0;
  for (const row of pending) {
    const result = await coll.updateOne(
      { _id: row._id },
      row.unsetIsAdmin
        ? { $set: { role: row.role }, $unset: { isAdmin: "" } }
        : { $set: { role: row.role } }
    );
    modified += result.modifiedCount;
  }
  console.log(`Modified: ${modified}`);
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
