export interface ResumeData {
  info: {
    name: string;
    title: string;
    location: string;
    email: string;
    phone: string;
    linkedin: string;
  };
  summary: string;
  skills: unknown[];
  education: unknown[];
  experience: unknown[];
  certifications: unknown[];
  projects: unknown[];
}

function experienceStartSortKey(startDate: string | undefined): number {
  if (!startDate || typeof startDate !== "string") return 0;
  const s = startDate.trim();
  const mmYYYY = s.match(/^(\d{1,2})\/(\d{4})$/);
  if (mmYYYY) return Number(mmYYYY[2]) * 100 + Number(mmYYYY[1]);
  const yyyyMm = s.match(/^(\d{4})-(\d{1,2})$/);
  if (yyyyMm) return Number(yyyyMm[1]) * 100 + Number(yyyyMm[2]);
  const yyyy = s.match(/^(\d{4})$/);
  if (yyyy) return Number(yyyy[1]) * 100;
  return 0;
}

export function stripMarkdownCodeFences(raw: string): string {
  const text = (raw || "").trim();
  const fenced = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : text;
}

/** Validates and normalizes a profile-shaped JSON object into ResumeData. */
export function profileToResumeData(profile: unknown): ResumeData | null {
  if (!profile || typeof profile !== "object") return null;
  const p = profile as Record<string, unknown>;
  const info = p.info as Record<string, string> | undefined;
  if (!info || typeof info !== "object") return null;
  const experience = Array.isArray(p.experience)
    ? ([...p.experience] as ResumeData["experience"])
    : [];
  experience.sort(
    (a, b) =>
      experienceStartSortKey((b as { startDate?: string }).startDate) -
      experienceStartSortKey((a as { startDate?: string }).startDate)
  );
  return {
    info: {
      name: String(info.name ?? ""),
      title: String(info.title ?? ""),
      location: String(info.location ?? ""),
      email: String(info.email ?? ""),
      phone: String(info.phone ?? ""),
      linkedin: String(info.linkedin ?? ""),
    },
    summary: typeof p.summary === "string" ? p.summary : "",
    skills: Array.isArray(p.skills) ? p.skills : [],
    education: Array.isArray(p.education) ? p.education : [],
    experience,
    certifications: Array.isArray(p.certifications) ? p.certifications : [],
    projects: Array.isArray(p.projects) ? p.projects : [],
  };
}

/** Parse ChatGPT code-block output and validate as resume JSON. */
export function parseAndValidateResumeFromCode(
  rawCode: string
): { resume: ResumeData } | { error: string } {
  const trimmed = rawCode.trim();
  if (!trimmed) return { error: "Empty resume response" };

  const cleaned = stripMarkdownCodeFences(trimmed);
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return { error: "Response is not valid JSON" };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { error: "Resume JSON must be an object" };
  }

  const resume = profileToResumeData(parsed);
  if (!resume) {
    return { error: "Resume JSON is missing required profile.info" };
  }
  return { resume };
}
