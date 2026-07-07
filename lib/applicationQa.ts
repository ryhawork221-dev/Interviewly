/**
 * Builds the per-question prompt the extension submits to ChatGPT.
 * The master instructions are sent separately by the listener when it starts a
 * new chat; this prompt only carries job context.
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
