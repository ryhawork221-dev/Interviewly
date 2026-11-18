/**
 * Write company names from applications with status=accepted, one name per line.
 * Blank names are skipped. The same name is written once.
 *
 * Usage:
 *   npx tsx scripts/export-accepted-company-names.ts
 *   npx tsx scripts/export-accepted-company-names.ts accepted-company-names.txt
 *
 * Env: MONGODB_URI (required), MONGODB_DB_NAME (optional)
 */
import "dotenv/config";
import { writeFile } from "fs/promises";
import { MongoClient } from "mongodb";
import path from "path";
import { collections } from "../lib/db";

const MONGODB_URI = process.env.MONGODB_URI;
if (!MONGODB_URI) {
  console.error("Missing MONGODB_URI in environment");
  process.exit(1);
}

const outPath = path.resolve(process.argv[2] || "accepted-company-names.txt");

async function main() {
  const client = new MongoClient(MONGODB_URI!);
  await client.connect();
  const db = process.env.MONGODB_DB_NAME
    ? client.db(process.env.MONGODB_DB_NAME)
    : client.db();
  const coll = db.collection(collections.applications);

  const docs = await coll
    .find({ status: "accepted" }, { projection: { "associatedJob.company": 1 } })
    .toArray();

  const byKey = new Map<string, string>();
  let blank = 0;
  for (const doc of docs) {
    const company = String(
      (doc.associatedJob as { company?: string } | undefined)?.company ?? "",
    ).trim();
    if (!company) {
      blank += 1;
      continue;
    }
    const key = company.toLowerCase();
    if (!byKey.has(key)) byKey.set(key, company);
  }

  const names = [...byKey.values()].sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base" }),
  );

  await writeFile(outPath, names.length ? `${names.join("\n")}\n` : "", "utf8");

  console.log(`status=accepted — total: ${docs.length}`);
  console.log(`blank company: ${blank}`);
  console.log(`distinct companies: ${names.length}`);
  console.log(`wrote ${outPath}`);

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
