/** Build ChatGPT prompt from relay application payload (mirrors lib/extension-relay.ts). */
export function buildApplicationQuestionsPrompt(payload: {
  company: string;
  title: string;
  description: string;
  profile: unknown;
  questions: string;
}): string {
  const profileText =
    payload.profile != null
      ? JSON.stringify(payload.profile, null, 2)
      : "(no profile data)";

  return [
    "Answer the following job application questions using the candidate profile and job context below.",
    "",
    "## Company",
    payload.company || "(unknown)",
    "",
    "## Job title",
    payload.title || "(unknown)",
    "",
    "## Job description",
    payload.description || "(none)",
    "",
    "## Candidate profile",
    profileText,
    "",
    "## Application questions",
    payload.questions,
  ].join("\n");
}

export function jobDescriptionFromRecord(job: Record<string, unknown>): string {
  if (typeof job.jd === "string" && job.jd.trim()) return job.jd.trim();
  if (typeof job.description === "string" && job.description.trim()) return job.description.trim();
  return "";
}
