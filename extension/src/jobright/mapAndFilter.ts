/** Map / filter JobRight recommend-list items for Auto-fill store. */

export const JOBRIGHT_JOB_LINK_PREFIX = "https://jobright.ai/jobs/info/";
export const JOBRIGHT_SALARY_MIN = 80000;
export const JOBRIGHT_SALARY_MAX = 300000;

export type JobrightMappedJob = {
  company: string;
  title: string;
  jd: string;
  link: string;
  originalLink: string;
  jobId: string;
  displayScore: number;
  maxSalary: number | null;
};

type SkillRow = { skill?: unknown };
type JobResult = {
  jobId?: unknown;
  jobTitle?: unknown;
  jobSummary?: unknown;
  originalUrl?: unknown;
  maxSalary?: unknown;
  displayScore?: unknown;
  coreResponsibilities?: unknown;
  skillSummaries?: unknown;
  jdCoreSkills?: unknown;
  qualifications?: unknown;
  detailQualifications?: unknown;
  recommendationTags?: unknown;
};
type CompanyResult = { companyName?: unknown };
type ListItem = {
  jobResult?: JobResult;
  companyResult?: CompanyResult;
  displayScore?: unknown;
};

function asString(value: unknown): string {
  return value == null ? "" : String(value).trim();
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((v) => asString(v)).filter(Boolean);
}

function skillNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((row) => asString((row as SkillRow)?.skill))
    .filter(Boolean);
}

function formatBulletSection(title: string, lines: string[]): string {
  if (lines.length === 0) return "";
  return `${title}\n${lines.map((l) => `- ${l}`).join("\n")}`;
}

function formatQualifications(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const q = value as { mustHave?: unknown; preferredHave?: unknown };
  const parts: string[] = [];
  const must = asStringArray(q.mustHave);
  const preferred = asStringArray(q.preferredHave);
  if (must.length) parts.push(formatBulletSection("Must have", must));
  if (preferred.length) parts.push(formatBulletSection("Preferred", preferred));
  return parts.join("\n\n");
}

function formatDetailQualifications(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const d = value as {
    mustHave?: { hardSkill?: unknown; softSkill?: unknown; education?: unknown; yoe?: unknown };
    preferredHave?: { hardSkill?: unknown; softSkill?: unknown; education?: unknown; yoe?: unknown };
  };
  const parts: string[] = [];
  const pushGroup = (label: string, group: typeof d.mustHave) => {
    if (!group) return;
    const hard = skillNames(group.hardSkill);
    const soft = skillNames(group.softSkill);
    const education = asStringArray(group.education);
    const yoe = asStringArray(group.yoe);
    const lines = [
      ...hard.map((s) => `Hard skill: ${s}`),
      ...soft.map((s) => `Soft skill: ${s}`),
      ...education.map((s) => `Education: ${s}`),
      ...yoe.map((s) => `YoE: ${s}`),
    ];
    if (lines.length) parts.push(formatBulletSection(label, lines));
  };
  pushGroup("Detail qualifications (must have)", d.mustHave);
  pushGroup("Detail qualifications (preferred)", d.preferredHave);
  return parts.join("\n\n");
}

/** Combine JobRight JD fields into one description for store. */
export function buildJobrightJd(job: JobResult): string {
  const parts: string[] = [];
  const summary = asString(job.jobSummary);
  if (summary) parts.push(summary);

  const responsibilities = asStringArray(job.coreResponsibilities);
  if (responsibilities.length) {
    parts.push(formatBulletSection("Core responsibilities", responsibilities));
  }

  const detail = formatDetailQualifications(job.detailQualifications);
  if (detail) parts.push(detail);

  const coreSkills = skillNames(job.jdCoreSkills);
  if (coreSkills.length) {
    parts.push(`Core skills\n${coreSkills.join(", ")}`);
  }

  const quals = formatQualifications(job.qualifications);
  if (quals) parts.push(quals);

  const skillSummaries = asStringArray(job.skillSummaries);
  if (skillSummaries.length) {
    parts.push(formatBulletSection("Skill summaries", skillSummaries));
  }

  return parts.join("\n\n").trim();
}

/** Skip LinkedIn, Ceipal, ZipRecruiter, and Personio apply URLs. */
export function isInvalidUrl(url: string): boolean {
  if (!url) return false;
  try {
    const host = new URL(url.trim()).hostname.toLowerCase();
    if (host.includes("linkedin.com")) return true;
    if (host.includes("ceipal.com")) return true;
    if (host.includes("ziprecruiter.com")) return true;
    if (host === "jobs.personio.com" || host.endsWith(".jobs.personio.com")) return true;
    return false;
  } catch {
    return false;
  }
}

export function salaryInRange(maxSalary: number | null | undefined): boolean {
  if (maxSalary == null || Number.isNaN(maxSalary)) return true;
  return maxSalary >= JOBRIGHT_SALARY_MIN && maxSalary <= JOBRIGHT_SALARY_MAX;
}

export function hasSecurityClearanceTag(recommendationTags: unknown): boolean {
  if (!Array.isArray(recommendationTags)) return false;
  return recommendationTags.some((t) => t != null && String(t).includes("Security Clearance"));
}

export type JobrightSkipReason =
  | "invalid"
  | "salary"
  | "securityClearance"
  | "missing"
  | "companyBanned"
  | "companyDuplicate";

export function mapJobrightListItem(item: unknown): JobrightMappedJob | null {
  if (!item || typeof item !== "object") return null;
  const row = item as ListItem;
  const job = row.jobResult;
  if (!job) return null;
  const jobId = asString(job.jobId);
  const title = asString(job.jobTitle);
  const company = asString(row.companyResult?.companyName);
  if (!jobId || !title || !company) return null;

  const maxSalaryRaw = job.maxSalary;
  const maxSalary =
    typeof maxSalaryRaw === "number" && !Number.isNaN(maxSalaryRaw) ? maxSalaryRaw : null;
  const displayScoreRaw = row.displayScore ?? job.displayScore;
  const displayScore =
    typeof displayScoreRaw === "number" && !Number.isNaN(displayScoreRaw) ? displayScoreRaw : 0;

  const originalLink = asString(job.originalUrl);
  const link = `${JOBRIGHT_JOB_LINK_PREFIX}${jobId}`;
  const jd = buildJobrightJd(job);
  if (!jd) return null;

  return {
    company,
    title,
    jd,
    link,
    originalLink: originalLink || link,
    jobId,
    displayScore,
    maxSalary,
  };
}

/** Returns skip reason, or mapped job if the item passes filters (before company API check). */
export function filterJobrightListItem(
  item: unknown
): { skip: JobrightSkipReason } | { job: JobrightMappedJob } {
  if (!item || typeof item !== "object") return { skip: "missing" };
  const row = item as ListItem;
  const job = row.jobResult;
  if (!job?.jobId) return { skip: "missing" };

  const originalUrl = asString(job.originalUrl);
  if (isInvalidUrl(originalUrl)) return { skip: "invalid" };
  if (hasSecurityClearanceTag(job.recommendationTags)) return { skip: "securityClearance" };

  const maxSalaryRaw = job.maxSalary;
  const maxSalary =
    typeof maxSalaryRaw === "number" && !Number.isNaN(maxSalaryRaw) ? maxSalaryRaw : null;
  if (!salaryInRange(maxSalary)) return { skip: "salary" };

  const mapped = mapJobrightListItem(item);
  if (!mapped) return { skip: "missing" };
  return { job: mapped };
}
