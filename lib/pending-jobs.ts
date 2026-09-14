import { ObjectId, type Db, type WithId } from "mongodb";
import { collections } from "@/lib/db";

export const PENDING_JOB_STATUSES = ["pending", "processing"] as const;
export type PendingJobStatus = (typeof PENDING_JOB_STATUSES)[number];
export const DEFAULT_PENDING_JOB_STATUS: PendingJobStatus = "pending";

export interface PendingJobDoc {
  company: string;
  title: string;
  jd: string;
  link: string;
  originalLink: string;
  about?: string;
  profileId?: ObjectId;
  templateId?: ObjectId;
  profile?: unknown;
  status: PendingJobStatus;
  storedAt: Date;
  userId: ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

function readString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function stableStringify(value: unknown): string {
  return JSON.stringify(value);
}

function safeJobJsonFilename(company: string): string {
  return (company || "job").replace(/[^a-zA-Z0-9-_]/g, "_").slice(0, 80) || "job";
}

function findJobJsonMatchScore(
  fileJson: Record<string, unknown>,
  incomingData: Record<string, unknown> | null,
  incomingJson: string
): number {
  let score = 0;
  if (incomingData) {
    const storedAt = readString(fileJson._storedAt);
    const incomingStoredAt = readString(incomingData._storedAt);
    if (storedAt && incomingStoredAt && storedAt === incomingStoredAt) score += 100;

    const company = readString(fileJson.company).toLowerCase();
    const incomingCompany = readString(incomingData.company).toLowerCase();
    if (company && incomingCompany && company === incomingCompany) score += 10;

    const profileId = readString(fileJson.profileId);
    const incomingProfileId = readString(incomingData.profileId);
    if (profileId && incomingProfileId && profileId === incomingProfileId) score += 10;

    const link = readString(fileJson.link);
    const incomingLink = readString(incomingData.link);
    if (link && incomingLink && link === incomingLink) score += 5;
  }

  if (incomingJson && stableStringify(fileJson) === incomingJson) score += 50;
  return score;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function pendingJobToExtensionData(doc: WithId<PendingJobDoc>): Record<string, unknown> {
  return {
    company: doc.company,
    title: doc.title,
    jd: doc.jd,
    link: doc.link,
    originalLink: doc.originalLink,
    about: doc.about ?? "",
    profileId: doc.profileId?.toString(),
    templateId: doc.templateId?.toString(),
    profile: doc.profile ?? null,
    _storedAt: doc.storedAt.toISOString(),
    _userId: doc.userId.toString(),
    _pendingJobId: doc._id.toString(),
  };
}

export function pendingJobDisplayName(doc: WithId<PendingJobDoc>): string {
  return `${doc.storedAt.getTime()}_${safeJobJsonFilename(doc.company)}.json`;
}

function pendingJobAccessFilter(
  userId: ObjectId | null,
  isAdmin: boolean
): Record<string, unknown> {
  if (!isAdmin && userId) return { userId };
  return {};
}

/** Jobs still in the queue (missing status is treated as pending). */
function availablePendingJobFilter(
  userId: ObjectId | null,
  isAdmin: boolean
): Record<string, unknown> {
  return {
    ...pendingJobAccessFilter(userId, isAdmin),
    status: { $ne: "processing" },
  };
}

async function listPendingDocs(
  db: Db,
  userId: ObjectId | null,
  isAdmin: boolean
): Promise<WithId<PendingJobDoc>[]> {
  return (await db
    .collection<PendingJobDoc>(collections.pendingJobs)
    .find(pendingJobAccessFilter(userId, isAdmin))
    .sort({ createdAt: 1 })
    .toArray()) as WithId<PendingJobDoc>[];
}

export async function pendingJobHasCompanyProfile(
  db: Db,
  companyNorm: string,
  profileId: string,
  userId: ObjectId | null,
  isAdmin: boolean
): Promise<boolean> {
  if (!companyNorm || !profileId || !ObjectId.isValid(profileId)) return false;
  const filter: Record<string, unknown> = {
    profileId: new ObjectId(profileId),
    company: { $regex: new RegExp(`^${escapeRegex(companyNorm)}$`, "i") },
  };
  if (!isAdmin && userId) filter.userId = userId;
  const doc = await db.collection(collections.pendingJobs).findOne(filter, { projection: { _id: 1 } });
  return doc != null;
}

export async function pendingJobHasDuplicateCompany(
  db: Db,
  companyNorm: string,
  userId: ObjectId | null,
  isAdmin: boolean
): Promise<boolean> {
  if (!companyNorm) return false;
  const filter: Record<string, unknown> = {
    company: { $regex: new RegExp(`^${escapeRegex(companyNorm)}$`, "i") },
  };
  if (!isAdmin && userId) filter.userId = userId;
  const doc = await db.collection(collections.pendingJobs).findOne(filter, { projection: { _id: 1 } });
  return doc != null;
}

export async function insertPendingJob(
  db: Db,
  doc: Omit<PendingJobDoc, "createdAt" | "updatedAt" | "status"> & { status?: PendingJobStatus }
): Promise<WithId<PendingJobDoc>> {
  const now = new Date();
  const status = doc.status ?? DEFAULT_PENDING_JOB_STATUS;
  const result = await db.collection<PendingJobDoc>(collections.pendingJobs).insertOne({
    ...doc,
    status,
    createdAt: now,
    updatedAt: now,
  });
  return {
    _id: result.insertedId,
    ...doc,
    status,
    createdAt: now,
    updatedAt: now,
  };
}

export async function claimNextPendingExtensionJob(
  db: Db,
  userId: ObjectId | null,
  isAdmin: boolean
): Promise<{
  remaining: number;
  doc: WithId<PendingJobDoc> | null;
}> {
  const coll = db.collection<PendingJobDoc>(collections.pendingJobs);
  const claimed = (await coll.findOneAndUpdate(
    availablePendingJobFilter(userId, isAdmin),
    { $set: { status: "processing", updatedAt: new Date() } },
    { sort: { createdAt: 1 }, returnDocument: "after" }
  )) as WithId<PendingJobDoc> | null;
  const remaining = await coll.countDocuments(availablePendingJobFilter(userId, isAdmin));
  return { remaining, doc: claimed };
}

export async function releasePendingJob(
  db: Db,
  id: ObjectId,
  userId: ObjectId | null,
  isAdmin: boolean
): Promise<boolean> {
  const filter: Record<string, unknown> = {
    _id: id,
    status: "processing",
    ...pendingJobAccessFilter(userId, isAdmin),
  };
  const result = await db.collection<PendingJobDoc>(collections.pendingJobs).updateOne(filter, {
    $set: { status: "pending", updatedAt: new Date() },
  });
  return result.matchedCount > 0;
}

export async function findBestMatchingPendingJob(
  db: Db,
  incomingData: Record<string, unknown> | null,
  incomingJson: string | undefined,
  userId: ObjectId | null,
  isAdmin: boolean
): Promise<WithId<PendingJobDoc> | null> {
  const pendingJobId = readString(incomingData?._pendingJobId);
  if (pendingJobId && ObjectId.isValid(pendingJobId)) {
    const filter: Record<string, unknown> = { _id: new ObjectId(pendingJobId) };
    if (!isAdmin && userId) filter.userId = userId;
    const byId = (await db
      .collection<PendingJobDoc>(collections.pendingJobs)
      .findOne(filter)) as WithId<PendingJobDoc> | null;
    if (byId) return byId;
  }

  const jsonForMatch = incomingJson ?? (incomingData ? stableStringify(incomingData) : "");
  const docs = await listPendingDocs(db, userId, isAdmin);
  let bestDoc: WithId<PendingJobDoc> | null = null;
  let bestScore = -1;

  for (const doc of docs) {
    const asJson = pendingJobToExtensionData(doc);
    const score = findJobJsonMatchScore(asJson, incomingData, jsonForMatch);
    if (score > bestScore) {
      bestScore = score;
      bestDoc = doc;
    }
  }

  if (!bestDoc || bestScore <= 0) return null;
  return bestDoc;
}

export async function deletePendingJob(
  db: Db,
  id: ObjectId,
  userId: ObjectId | null,
  isAdmin: boolean
): Promise<boolean> {
  const filter: Record<string, unknown> = { _id: id };
  if (!isAdmin && userId) filter.userId = userId;
  const result = await db.collection(collections.pendingJobs).deleteOne(filter);
  return result.deletedCount > 0;
}
