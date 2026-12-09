/**
 * Delete applications with status=applying that have at least one experience
 * item with empty descriptionLines (missing, null, [], or only blank strings).
 *
 * Also deletes interviews linked via associatedApplication (same as the
 * GraphQL deleteApplications mutation).
 *
 * Usage:
 *   npx tsx scripts/delete-applying-empty-experience-descriptions.ts           # dry-run
 *   npx tsx scripts/delete-applying-empty-experience-descriptions.ts --apply   # delete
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

type ExperienceRow = {
  title?: unknown;
  company?: unknown;
  descriptionLines?: unknown;
  positions?: unknown;
};

function isEmptyLines(lines: unknown): boolean {
  if (!Array.isArray(lines) || lines.length === 0) return true;
  return lines.every((line) => typeof line !== "string" || !line.trim());
}

function hasValidPosition(exp: ExperienceRow): boolean {
  if (!Array.isArray(exp.positions) || exp.positions.length === 0) return false;
  return exp.positions.some((pos) => {
    if (!pos || typeof pos !== "object") return false;
    const row = pos as { title?: unknown; descriptionLines?: unknown };
    const title = typeof row.title === "string" ? row.title.trim() : "";
    return Boolean(title) && !isEmptyLines(row.descriptionLines);
  });
}

/** Empty when neither company-level descriptionLines nor a valid nested position exists. */
function isEmptyDescriptionLines(exp: ExperienceRow): boolean {
  if (hasValidPosition(exp)) return false;
  return isEmptyLines(exp.descriptionLines);
}

function emptyExperienceLabels(experience: ExperienceRow[]): string[] {
  return experience
    .filter(isEmptyDescriptionLines)
    .map((exp) => {
      const title = typeof exp.title === "string" ? exp.title.trim() : "";
      const company = typeof exp.company === "string" ? exp.company.trim() : "";
      return [title, company].filter(Boolean).join(" @ ") || "(untitled)";
    });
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
      { status: "applying" },
      {
        projection: {
          "associatedJob.company": 1,
          "associatedJob.title": 1,
          "resume.experience": 1,
        },
      }
    )
    .toArray();

  const bad: {
    id: ObjectId;
    company: string;
    title: string;
    emptyItems: string[];
  }[] = [];

  for (const doc of docs) {
    const experience = Array.isArray(doc.resume?.experience)
      ? (doc.resume.experience as ExperienceRow[])
      : [];
    const emptyItems = emptyExperienceLabels(experience);
    if (emptyItems.length === 0) continue;

    const job = (doc.associatedJob ?? {}) as {
      company?: string;
      title?: string;
    };
    bad.push({
      id: doc._id as ObjectId,
      company: (job.company || "").trim() || "(no company)",
      title: (job.title || "").trim() || "(no title)",
      emptyItems,
    });
  }

  console.log(`status=applying — scanned: ${docs.length}`);
  console.log(`with empty experience descriptionLines: ${bad.length}`);
  console.log("");

  if (bad.length > 0) {
    console.log("id\tcompany\ttitle\tempty experience");
    console.log("--\t-------\t-----\t----------------");
    for (const row of bad) {
      console.log(
        `${row.id}\t${row.company}\t${row.title}\t${row.emptyItems.join("; ")}`
      );
    }
    console.log("");
  }

  if (!apply) {
    console.log("Dry-run only. Re-run with --apply to delete these applications.");
    await client.close();
    return;
  }

  if (bad.length === 0) {
    console.log("Nothing to delete.");
    await client.close();
    return;
  }

  const ids = bad.map((row) => row.id);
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
