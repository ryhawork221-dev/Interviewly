import { promises as fs } from "fs";
import path from "path";

const EXTENSION_STORAGE_DIR = process.env.EXTENSION_STORAGE_DIR || "data/job-json";

export function getExtensionStorageDir(): string {
  return path.isAbsolute(EXTENSION_STORAGE_DIR)
    ? EXTENSION_STORAGE_DIR
    : path.join(process.cwd(), EXTENSION_STORAGE_DIR);
}

export async function ensureExtensionStorageDirExists(): Promise<string> {
  const dir = getExtensionStorageDir();
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

export function hasEmptyProfileTitle(record: Record<string, unknown>): boolean {
  const profile = (record.profile ?? {}) as Record<string, unknown>;
  const profileInfo = (profile.info ?? {}) as Record<string, unknown>;
  const titleInInfo = typeof profileInfo.title === "string" ? profileInfo.title.trim() : "";
  const titleInProfile = typeof profile.title === "string" ? profile.title.trim() : "";
  return !titleInInfo && !titleInProfile;
}

export async function listTopLevelJsonFiles(storageDir: string): Promise<string[]> {
  const entries = await fs.readdir(storageDir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => path.join(storageDir, entry.name))
    .sort((a, b) => path.basename(a).localeCompare(path.basename(b)));
}

export function stripMarkdownCodeFences(raw: string): string {
  const text = (raw || "").trim();
  const fenced = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : text;
}

export function stableStringify(value: unknown): string {
  return JSON.stringify(value);
}

function readString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function findJobJsonMatchScore(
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

export async function findBestMatchingJobJsonFile(
  storageDir: string,
  incomingData: Record<string, unknown> | null,
  incomingJson?: string
): Promise<{ filePath: string; data: Record<string, unknown> } | null> {
  const jsonForMatch = incomingJson ?? (incomingData ? stableStringify(incomingData) : "");
  const files = await listTopLevelJsonFiles(storageDir);
  let bestPath = "";
  let bestData: Record<string, unknown> | null = null;
  let bestScore = -1;

  for (const filePath of files) {
    try {
      const raw = await fs.readFile(filePath, "utf8");
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const score = findJobJsonMatchScore(parsed, incomingData, jsonForMatch);
      if (score > bestScore) {
        bestScore = score;
        bestPath = filePath;
        bestData = parsed;
      }
    } catch {
      // ignore malformed files
    }
  }

  if (!bestPath || !bestData || bestScore <= 0) return null;
  return { filePath: bestPath, data: bestData };
}

function normalizeCompany(s: string): string {
  return (s || "").trim().toLowerCase();
}

export function safeJobJsonFilename(company: string): string {
  return (company || "job").replace(/[^a-zA-Z0-9-_]/g, "_").slice(0, 80) || "job";
}

/** Returns true if any existing file has the same company (normalized). */
export async function isDuplicateCompanyInStore(
  storageDir: string,
  companyNorm: string
): Promise<boolean> {
  if (!companyNorm) return false;
  try {
    const entries = await fs.readdir(storageDir, { withFileTypes: true });
    for (const e of entries) {
      if (!e.isFile() || !e.name.endsWith(".json")) continue;
      try {
        const raw = await fs.readFile(path.join(storageDir, e.name), "utf8");
        const data = JSON.parse(raw) as { company?: string };
        const stored = normalizeCompany(String(data.company ?? ""));
        if (stored === companyNorm) return true;
      } catch {
        // skip unreadable/invalid files
      }
    }
  } catch {
    // dir may not exist yet
  }
  return false;
}

/** Returns true if any existing file has the same company AND same profileId (duplicate job). */
export async function isDuplicateJobInStore(
  storageDir: string,
  companyNorm: string,
  profileIdNorm: string
): Promise<boolean> {
  if (!companyNorm || !profileIdNorm) return false;
  try {
    const entries = await fs.readdir(storageDir, { withFileTypes: true });
    for (const e of entries) {
      if (!e.isFile() || !e.name.endsWith(".json")) continue;
      try {
        const raw = await fs.readFile(path.join(storageDir, e.name), "utf8");
        const data = JSON.parse(raw) as { company?: string; profileId?: string };
        const storedCompany = normalizeCompany(String(data.company ?? ""));
        const storedProfileId = String(data.profileId ?? "").trim();
        if (storedCompany === companyNorm && storedProfileId === profileIdNorm) return true;
      } catch {
        // skip unreadable/invalid files
      }
    }
  } catch {
    // dir may not exist yet
  }
  return false;
}

const JOB_JSON_HEAD_BYTES = 8192;

async function readFileHead(filePath: string, maxBytes: number): Promise<string> {
  const handle = await fs.open(filePath, "r");
  try {
    const buf = Buffer.alloc(maxBytes);
    const { bytesRead } = await handle.read(buf, 0, maxBytes, 0);
    return buf.subarray(0, bytesRead).toString("utf8");
  } finally {
    await handle.close();
  }
}

function extractJsonStringField(chunk: string, field: string): string {
  const re = new RegExp(`"${field}"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"`, "i");
  const match = chunk.match(re);
  if (!match) return "";
  try {
    return JSON.parse(`"${match[1]}"`) as string;
  } catch {
    return match[1].replace(/\\"/g, '"');
  }
}

/** Fast scan: reads only the start of each job-json file; stops on first company+profile match. */
export async function jobJsonStoreHasCompanyProfile(
  storageDir: string,
  companyNorm: string,
  profileId: string
): Promise<boolean> {
  if (!companyNorm || !profileId) return false;
  try {
    const entries = await fs.readdir(storageDir, { withFileTypes: true });
    for (const e of entries) {
      if (!e.isFile() || !e.name.endsWith(".json")) continue;
      const filePath = path.join(storageDir, e.name);
      let company = "";
      let storedProfileId = "";
      try {
        const head = await readFileHead(filePath, JOB_JSON_HEAD_BYTES);
        company = extractJsonStringField(head, "company");
        storedProfileId = extractJsonStringField(head, "profileId");
        if (!company || !storedProfileId) {
          const raw = await fs.readFile(filePath, "utf8");
          const data = JSON.parse(raw) as { company?: string; profileId?: string };
          company = String(data.company ?? "");
          storedProfileId = String(data.profileId ?? "").trim();
        }
      } catch {
        continue;
      }
      if (normalizeCompany(company) === companyNorm && storedProfileId === profileId) {
        return true;
      }
    }
  } catch {
    // dir may not exist
  }
  return false;
}
