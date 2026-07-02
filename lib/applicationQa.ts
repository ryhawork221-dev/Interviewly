import { promises as fs } from "fs";
import path from "path";

/**
 * Builds the per-question prompt the extension submits to ChatGPT.
 * The master instructions (Application_QA_Master.md) are sent separately by the
 * listener when it starts a new chat; this prompt only carries job context.
 */
export function buildApplicationQaPrompt(input: {
  company: string;
  title: string;
  description: string;
  resume: unknown;
  profileDetail?: Record<string, string | null> | null;
  questions: string;
}): string {
  const resumeText =
    input.resume != null ? JSON.stringify(input.resume, null, 2) : "(no resume data)";
  const profileText =
    input.profileDetail != null
      ? JSON.stringify(input.profileDetail, null, 2)
      : "(no profile detail data)";

  return [
    "Company",
    input.company || "(unknown)",
    "",
    "Job title",
    input.title || "(unknown)",
    "",
    "Job description",
    input.description || "(none)",
    "",
    "Resume",
    resumeText,
    "",
    "Applicant profile (contact / address etc)",
    profileText,
    "",
    "Questions",
    input.questions,
  ].join("\n");
}

let masterCache: { value: string; at: number } | null = null;
const MASTER_TTL_MS = 60 * 1000;

/** Reads data/Application_QA_Master.md (cached briefly). */
export async function loadQaMasterPrompt(): Promise<string> {
  if (masterCache && Date.now() - masterCache.at < MASTER_TTL_MS) {
    return masterCache.value;
  }
  const filePath = path.join(process.cwd(), "data", "Application_QA_Master.md");
  const value = await fs.readFile(filePath, "utf8");
  masterCache = { value, at: Date.now() };
  return value;
}
