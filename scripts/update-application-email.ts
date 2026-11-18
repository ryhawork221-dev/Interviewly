/**
 * Set `resume.info.email` on applications for one profile (account).
 *
 * The account is a profile id, or the email currently on that profile
 * (`profile.info.email` or `detail.email`).
 *
 * Usage:
 *   npx tsx scripts/update-application-email.ts <profileId-or-email> <newEmail>
 *   npx tsx scripts/update-application-email.ts <profileId-or-email> <newEmail> --apply
 *
 * Env: MONGODB_URI (required), MONGODB_DB_NAME (optional)
 */
import "dotenv/config";
import { MongoClient, ObjectId } from "mongodb";
import { collections } from "../lib/db";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const MONGODB_URI = process.env.MONGODB_URI;
if (!MONGODB_URI) {
  console.error("Missing MONGODB_URI in environment");
  process.exit(1);
}

const apply = process.argv.includes("--apply");
const args = process.argv.slice(2).filter((arg) => arg !== "--apply");
const accountArg = args[0]?.trim() ?? "";
const newEmail = args[1]?.trim() ?? "";

type ProfileDoc = {
  _id: ObjectId;
  profile?: { info?: { name?: string; email?: string } };
  detail?: { firstName?: string; lastName?: string; email?: string };
};

function profileLabel(doc: ProfileDoc): string {
  const fromInfo = (doc.profile?.info?.name || "").trim();
  const fromDetail = [doc.detail?.firstName, doc.detail?.lastName]
    .filter((part) => typeof part === "string" && part.trim())
    .join(" ")
    .trim();
  const name = fromInfo || fromDetail || "(no name)";
  const email =
    (doc.profile?.info?.email || "").trim() ||
    (doc.detail?.email || "").trim() ||
    "(no email)";
  return `${name} <${email}>`;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function main() {
  if (!accountArg || !newEmail || args.length !== 2) {
    console.error(
      "Usage: npx tsx scripts/update-application-email.ts <profileId-or-email> <newEmail> [--apply]"
    );
    process.exit(1);
  }
  if (!EMAIL_RE.test(newEmail)) {
    console.error(`Invalid email: ${newEmail}`);
    process.exit(1);
  }

  const client = new MongoClient(MONGODB_URI!);
  await client.connect();
  const db = process.env.MONGODB_DB_NAME
    ? client.db(process.env.MONGODB_DB_NAME)
    : client.db();

  const profiles = db.collection<ProfileDoc>(collections.profiles);
  const apps = db.collection(collections.applications);

  let matches: ProfileDoc[];
  if (ObjectId.isValid(accountArg) && String(new ObjectId(accountArg)) === accountArg) {
    const profile = await profiles.findOne(
      { _id: new ObjectId(accountArg) },
      { projection: { profile: 1, detail: 1 } }
    );
    matches = profile ? [profile] : [];
  } else {
    const emailRe = new RegExp(`^${escapeRegex(accountArg)}$`, "i");
    matches = await profiles
      .find(
        {
          $or: [{ "profile.info.email": emailRe }, { "detail.email": emailRe }],
        },
        { projection: { profile: 1, detail: 1 } }
      )
      .toArray();
  }

  if (matches.length === 0) {
    console.error(`Profile not found: ${accountArg}`);
    await client.close();
    process.exit(1);
  }
  if (matches.length > 1) {
    console.error(`Multiple profiles match ${accountArg}. Pass a profile id instead:`);
    for (const doc of matches) {
      console.error(`  ${doc._id}\t${profileLabel(doc)}`);
    }
    await client.close();
    process.exit(1);
  }

  const profile = matches[0];
  const profileOid = profile._id;
  const filter = { associatedProfile: profileOid };
  const total = await apps.countDocuments(filter);
  const already = await apps.countDocuments({
    ...filter,
    "resume.info.email": newEmail,
  });
  const pending = total - already;

  const currentEmails = await apps.distinct("resume.info.email", filter);

  console.log(`Profile: ${profileOid}`);
  console.log(`  ${profileLabel(profile)}`);
  console.log(`Applications: ${total}`);
  console.log(`Already ${newEmail}: ${already}`);
  console.log(`Will update: ${pending}`);
  console.log(
    `Current resume emails: ${
      currentEmails.length
        ? currentEmails.map((email) => (email ? String(email) : "(empty)")).join(", ")
        : "(none)"
    }`
  );

  if (!apply) {
    console.log("Dry-run only. Re-run with --apply to write resume.info.email.");
    await client.close();
    return;
  }

  const result = await apps.updateMany(
    { ...filter, "resume.info.email": { $ne: newEmail } },
    { $set: { "resume.info.email": newEmail, updatedAt: new Date() } }
  );
  console.log(`Matched: ${result.matchedCount}`);
  console.log(`Modified: ${result.modifiedCount}`);

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
