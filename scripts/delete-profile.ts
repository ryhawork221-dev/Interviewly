/**
 * Delete a profile by id, plus applications and interviews tied to it.
 *
 * Also removes pending jobs for that profile and pulls the id from
 * users.accessibleProfiles (same association the rest of the app uses).
 *
 * Usage:
 *   npx tsx scripts/delete-profile.ts <profileId>           # dry-run
 *   npx tsx scripts/delete-profile.ts <profileId> --apply   # delete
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
const profileIdArg = process.argv.slice(2).find((arg) => arg !== "--apply")?.trim();

type ProfileDoc = {
  profile?: { info?: { name?: string; email?: string } };
  detail?: { firstName?: string; lastName?: string; email?: string };
};

type UserDoc = {
  accessibleProfiles?: ObjectId[];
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

async function main() {
  if (!profileIdArg || !ObjectId.isValid(profileIdArg)) {
    console.error("Usage: npx tsx scripts/delete-profile.ts <profileId> [--apply]");
    process.exit(1);
  }

  const profileOid = new ObjectId(profileIdArg);
  const client = new MongoClient(MONGODB_URI!);
  await client.connect();
  const db = process.env.MONGODB_DB_NAME
    ? client.db(process.env.MONGODB_DB_NAME)
    : client.db();

  const profiles = db.collection<ProfileDoc>(collections.profiles);
  const apps = db.collection(collections.applications);
  const interviews = db.collection(collections.interviews);
  const users = db.collection<UserDoc>(collections.users);
  const pendingJobs = db.collection(collections.pendingJobs);

  const profile = await profiles.findOne(
    { _id: profileOid },
    { projection: { profile: 1, detail: 1 } }
  );
  if (!profile) {
    console.error(`Profile not found: ${profileOid}`);
    await client.close();
    process.exit(1);
  }

  const appDocs = await apps
    .find(
      { associatedProfile: profileOid },
      {
        projection: {
          status: 1,
          "associatedJob.company": 1,
          "associatedJob.title": 1,
        },
      }
    )
    .toArray();
  const appIds = appDocs.map((doc) => doc._id as ObjectId);

  const interviewFilter = {
    $or: [
      { associatedProfile: profileOid },
      ...(appIds.length ? [{ associatedApplication: { $in: appIds } }] : []),
    ],
  };
  const interviewCount = await interviews.countDocuments(interviewFilter);
  const pendingJobCount = await pendingJobs.countDocuments({ profileId: profileOid });
  const usersWithAccess = await users.countDocuments({ accessibleProfiles: profileOid });

  console.log(`Profile: ${profileOid}`);
  console.log(`  ${profileLabel(profile)}`);
  console.log(`Applications: ${appDocs.length}`);
  console.log(`Interviews: ${interviewCount}`);
  console.log(`Pending jobs: ${pendingJobCount}`);
  console.log(`Users with this profile in accessibleProfiles: ${usersWithAccess}`);
  console.log("");

  if (appDocs.length > 0) {
    console.log("id\tstatus\tcompany\ttitle");
    console.log("--\t------\t-------\t-----");
    for (const doc of appDocs) {
      const job = (doc.associatedJob ?? {}) as { company?: string; title?: string };
      console.log(
        `${doc._id}\t${typeof doc.status === "string" ? doc.status : "(unknown)"}\t${(job.company || "").trim() || "(no company)"}\t${(job.title || "").trim() || "(no title)"}`
      );
    }
    console.log("");
  }

  if (!apply) {
    console.log("Dry-run only. Re-run with --apply to delete this profile and related records.");
    await client.close();
    return;
  }

  const interviewResult = await interviews.deleteMany(interviewFilter);
  const appResult = await apps.deleteMany({ associatedProfile: profileOid });
  const pendingResult = await pendingJobs.deleteMany({ profileId: profileOid });
  const userResult = await users.updateMany(
    { accessibleProfiles: profileOid },
    { $pull: { accessibleProfiles: profileOid } }
  );
  const profileResult = await profiles.deleteOne({ _id: profileOid });

  console.log(`Interviews deleted: ${interviewResult.deletedCount}`);
  console.log(`Applications deleted: ${appResult.deletedCount}`);
  console.log(`Pending jobs deleted: ${pendingResult.deletedCount}`);
  console.log(`Users updated: ${userResult.modifiedCount}`);
  console.log(`Profiles deleted: ${profileResult.deletedCount}`);

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
