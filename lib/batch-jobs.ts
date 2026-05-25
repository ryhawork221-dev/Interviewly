import { promises as fs } from "fs";
import path from "path";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/db";
import { collections } from "@/lib/db";

const LINKS_JSON_PATH = process.env.LINKS_JSON_PATH || "data/links.json";
const JOB_DIR = process.env.IMPORT_PROCESSED_JOB_DIR || "data/job";
const PDF_DIR = process.env.PDF_DIR || "data/pdf";

/** links.json shape: { [batchKey]: { [profileName]: link[] } } */
export type LinksData = Record<string, Record<string, string[]>>;

export interface BatchJobSlot {
  index: number;
  profileName: string;
  link: string;
}

export interface BatchJobRef {
  batchKey: string;
  profileName: string;
  link: string;
  jobJsonFile?: string;
  pdfRenamedTo?: string | null;
}

export interface ResolvedBatchJob extends BatchJobSlot {
  batchKey: string;
  company: string;
  title: string;
  jobJsonFile: string;
  pdfOriginalName: string | null;
  pdfRenamedTo: string | null;
  pdfValidated: boolean;
  pdfRenameSkippedReason: string | null;
  job: Record<string, unknown>;
}

export interface RemoveBatchJobResult {
  removedLink: boolean;
  removedJson: boolean;
  removedPdfs: string[];
  removedDb: boolean;
}

function getLinksPath(): string {
  const p = LINKS_JSON_PATH;
  return path.isAbsolute(p) ? p : path.join(process.cwd(), p);
}

function getJobBatchDir(batchKey: string): string {
  const base = path.isAbsolute(JOB_DIR) ? JOB_DIR : path.join(process.cwd(), JOB_DIR);
  return path.join(base, batchKey);
}

function getPdfBatchDir(batchKey: string): string {
  const base = path.isAbsolute(PDF_DIR) ? PDF_DIR : path.join(process.cwd(), PDF_DIR);
  return path.join(base, batchKey);
}

export function normalizeJobLink(url: string): string {
  const trimmed = (url || "").trim();
  if (!trimmed) return "";
  try {
    const u = new URL(trimmed);
    const pathname = u.pathname.replace(/\/$/, "") || "/";
    return `${u.origin.toLowerCase()}${pathname.toLowerCase()}${u.search}`;
  } catch {
    return trimmed.toLowerCase();
  }
}

function linksMatch(a: string, b: string): boolean {
  return normalizeJobLink(a) === normalizeJobLink(b);
}

export function getLatestBatchKey(linksData: LinksData): string | null {
  const keys = Object.keys(linksData)
    .filter((k) => /^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}$/.test(k))
    .sort();
  return keys.length > 0 ? keys[keys.length - 1]! : null;
}

export function getFirstNLinksFromBatch(
  linksData: LinksData,
  batchKey: string,
  count: number
): BatchJobSlot[] {
  const batch = linksData[batchKey];
  if (!batch || count <= 0) return [];

  const profiles = Object.keys(batch).sort();
  const slots: BatchJobSlot[] = [];

  for (const profileName of profiles) {
    const links = batch[profileName];
    if (!Array.isArray(links)) continue;
    for (const link of links) {
      if (typeof link !== "string" || !link.trim()) continue;
      slots.push({
        index: slots.length + 1,
        profileName,
        link: link.trim(),
      });
      if (slots.length >= count) return slots;
    }
  }
  return slots;
}

export async function readLinksJson(): Promise<LinksData> {
  const raw = await fs.readFile(getLinksPath(), "utf8");
  const data = JSON.parse(raw) as LinksData;
  if (!data || typeof data !== "object") return {};
  return data;
}

async function writeLinksJson(data: LinksData): Promise<void> {
  const filePath = getLinksPath();
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), "utf8");
}

export async function removeLinkFromLinksJson(
  batchKey: string,
  profileName: string,
  link: string
): Promise<boolean> {
  const linksData = await readLinksJson();
  const batch = linksData[batchKey];
  if (!batch?.[profileName]) return false;

  const before = batch[profileName].length;
  batch[profileName] = batch[profileName].filter((l) => !linksMatch(l, link));
  const removed = batch[profileName].length < before;

  if (batch[profileName].length === 0) {
    delete batch[profileName];
  }
  if (Object.keys(batch).length === 0) {
    delete linksData[batchKey];
  }

  if (removed) {
    await writeLinksJson(linksData);
  }
  return removed;
}

function profileNameFromJob(job: Record<string, unknown>): string {
  const profile = job.profile as { info?: { name?: string } } | undefined;
  return typeof profile?.info?.name === "string" ? profile.info.name.trim() : "";
}

export async function findJobJsonForSlot(
  batchKey: string,
  profileName: string,
  link: string
): Promise<{ fileName: string; job: Record<string, unknown> } | null> {
  const dir = getJobBatchDir(batchKey);
  let entries: string[];
  try {
    const list = await fs.readdir(dir, { withFileTypes: true });
    entries = list.filter((e) => e.isFile() && e.name.endsWith(".json")).map((e) => e.name);
  } catch {
    return null;
  }

  const wantLink = normalizeJobLink(link);
  const wantProfile = profileName.trim().toLowerCase();

  for (const fileName of entries) {
    try {
      const raw = await fs.readFile(path.join(dir, fileName), "utf8");
      const job = JSON.parse(raw) as Record<string, unknown>;
      const jobLink = typeof job.link === "string" ? normalizeJobLink(job.link) : "";
      const jobProfile = profileNameFromJob(job).toLowerCase();
      if (jobLink === wantLink && jobProfile === wantProfile) {
        return { fileName, job };
      }
    } catch {
      // skip invalid
    }
  }
  return null;
}

export function expectedPdfNameForJobJson(jobJsonFile: string): string {
  return jobJsonFile.replace(/\.json$/i, ".pdf");
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function unlinkIfExists(filePath: string): Promise<boolean> {
  try {
    await fs.unlink(filePath);
    return true;
  } catch {
    return false;
  }
}

/** Remove prior 1.pdf … n.pdf in the batch folder before a new prepare run. */
export async function clearNumberedPdfs(batchKey: string, count: number): Promise<string[]> {
  const pdfDir = getPdfBatchDir(batchKey);
  const removed: string[] = [];
  for (let i = 1; i <= count; i++) {
    const name = `${i}.pdf`;
    if (await unlinkIfExists(path.join(pdfDir, name))) {
      removed.push(name);
    }
  }
  return removed;
}

async function removeApplicationFromDb(
  job: Record<string, unknown>,
  link: string
): Promise<boolean> {
  const profileIdStr = typeof job.profileId === "string" ? job.profileId.trim() : "";
  if (!profileIdStr || !ObjectId.isValid(profileIdStr)) return false;

  const company = typeof job.company === "string" ? job.company.trim() : "";
  const normalizedLink = normalizeJobLink(link);

  const db = await getDb();
  const coll = db.collection(collections.applications);
  const profileOid = new ObjectId(profileIdStr);

  const filter =
    normalizedLink.length > 0
      ? {
          associatedProfile: profileOid,
          $or: [
            { "associatedJob.link": link.trim() },
            ...(company
              ? [
                  {
                    "associatedJob.company": {
                      $regex: new RegExp(
                        `^${company.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
                        "i"
                      ),
                    },
                  },
                ]
              : []),
          ],
        }
      : {
          associatedProfile: profileOid,
          ...(company
            ? {
                "associatedJob.company": {
                  $regex: new RegExp(
                    `^${company.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
                    "i"
                  ),
                },
              }
            : {}),
        };

  const result = await coll.deleteOne(filter);
  return result.deletedCount > 0;
}

/** Remove link, job JSON, PDF(s), and DB application for one batch job. */
export async function removeBatchJob(ref: BatchJobRef): Promise<RemoveBatchJobResult> {
  const { batchKey, profileName, link } = ref;
  const pdfDir = getPdfBatchDir(batchKey);
  const jobDir = getJobBatchDir(batchKey);

  let jobJsonFile = ref.jobJsonFile ?? "";
  let job: Record<string, unknown> = {};

  if (!jobJsonFile) {
    const found = await findJobJsonForSlot(batchKey, profileName, link);
    if (found) {
      jobJsonFile = found.fileName;
      job = found.job;
    }
  } else {
    try {
      const raw = await fs.readFile(path.join(jobDir, jobJsonFile), "utf8");
      job = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      // job file may already be gone
    }
  }

  const removedLink = await removeLinkFromLinksJson(batchKey, profileName, link);

  const removedPdfs: string[] = [];
  const pdfCandidates = new Set<string>();
  if (jobJsonFile) {
    pdfCandidates.add(expectedPdfNameForJobJson(jobJsonFile));
  }
  if (ref.pdfRenamedTo) {
    pdfCandidates.add(ref.pdfRenamedTo);
  }

  for (const name of pdfCandidates) {
    if (await unlinkIfExists(path.join(pdfDir, name))) {
      removedPdfs.push(name);
    }
  }

  let removedJson = false;
  if (jobJsonFile) {
    removedJson = await unlinkIfExists(path.join(jobDir, jobJsonFile));
  }

  let removedDb = false;
  if (Object.keys(job).length > 0) {
    removedDb = await removeApplicationFromDb(job, link);
  }

  return { removedLink, removedJson, removedPdfs, removedDb };
}

/**
 * Prepare for the next "Open 5 jobs" session: remove links from links.json and
 * numbered session PDFs (1.pdf … 5.pdf) only. Keeps job JSON in data/job/ and
 * original/long-named PDFs; does not touch the DB.
 */
export async function cleanupBatchJobs(refs: BatchJobRef[]): Promise<RemoveBatchJobResult[]> {
  const results: RemoveBatchJobResult[] = [];
  const clearedNumbered = new Set<string>();

  for (const ref of refs) {
    const removedLink = await removeLinkFromLinksJson(
      ref.batchKey,
      ref.profileName,
      ref.link
    );

    let removedPdfs: string[] = [];
    if (!clearedNumbered.has(ref.batchKey)) {
      removedPdfs = await clearNumberedPdfs(ref.batchKey, 5);
      clearedNumbered.add(ref.batchKey);
    }

    results.push({
      removedLink,
      removedJson: false,
      removedPdfs,
      removedDb: false,
    });
  }

  return results;
}

export async function resolveBatchJobs(
  batchKey: string,
  slots: BatchJobSlot[],
  options?: { renamePdfs?: boolean }
): Promise<ResolvedBatchJob[]> {
  const pdfDir = getPdfBatchDir(batchKey);
  const renamePdfs = options?.renamePdfs === true;

  if (renamePdfs) {
    await fs.mkdir(pdfDir, { recursive: true });
    await clearNumberedPdfs(batchKey, slots.length); // clear before renaming for this batch
  }

  const results: ResolvedBatchJob[] = [];

  for (const slot of slots) {
    const found = await findJobJsonForSlot(batchKey, slot.profileName, slot.link);
    let company = "";
    let title = "";
    let jobJsonFile = "";
    let job: Record<string, unknown> = {};
    let pdfOriginalName: string | null = null;
    let pdfRenamedTo: string | null = null;
    let pdfValidated = false;
    let pdfRenameSkippedReason: string | null = null;

    if (found) {
      job = found.job;
      jobJsonFile = found.fileName;
      company = typeof job.company === "string" ? job.company.trim() : "";
      title = typeof job.title === "string" ? job.title.trim() : "";
      pdfOriginalName = expectedPdfNameForJobJson(found.fileName);
      const pdfPath = path.join(pdfDir, pdfOriginalName);
      const jobLink = typeof job.link === "string" ? normalizeJobLink(job.link) : "";
      const slotLink = normalizeJobLink(slot.link);
      const linkMatches = jobLink === slotLink;
      const exists = await fileExists(pdfPath);

      if (linkMatches && exists) {
        pdfValidated = true;
        if (renamePdfs) {
          const destName = `${slot.index}.pdf`;
          const destPath = path.join(pdfDir, destName);
          try {
            await fs.rename(pdfPath, destPath);
            pdfRenamedTo = destName;
          } catch (e) {
            pdfRenameSkippedReason =
              e instanceof Error ? e.message : "Rename failed";
          }
        }
      } else if (!linkMatches) {
        pdfRenameSkippedReason = "Job JSON link does not match links.json entry";
      } else if (!exists) {
        pdfRenameSkippedReason = "PDF file not found for this job";
      }
    } else {
      pdfRenameSkippedReason = "No job JSON found for profile + link";
    }

    results.push({
      ...slot,
      batchKey,
      company,
      title,
      jobJsonFile,
      pdfOriginalName,
      pdfRenamedTo,
      pdfValidated,
      pdfRenameSkippedReason,
      job,
    });
  }

  return results;
}

export async function getLatestBatchJobs(count = 5, renamePdfs = false): Promise<{
  batchKey: string;
  jobs: ResolvedBatchJob[];
}> {
  const linksData = await readLinksJson();
  const batchKey = getLatestBatchKey(linksData);
  if (!batchKey) {
    return { batchKey: "", jobs: [] };
  }
  const slots = getFirstNLinksFromBatch(linksData, batchKey, count);
  const jobs = await resolveBatchJobs(batchKey, slots, { renamePdfs });
  return { batchKey, jobs };
}
