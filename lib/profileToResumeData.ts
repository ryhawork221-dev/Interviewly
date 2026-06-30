import type { ResumeData } from "@/types";

/** Parse startDate (e.g. "04/2014", "2014-04", "2014") to a sortable number (YYYYMM). */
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

/** Validates and normalizes a profile-shaped JSON object into ResumeData. */
export function profileToResumeData(profile: unknown): ResumeData | null {
  if (!profile || typeof profile !== "object") return null;
  const p = profile as Record<string, unknown>;
  const info = p.info as Record<string, string> | undefined;
  if (!info || typeof info !== "object") return null;
  const infoObj = {
    name: String(info.name ?? ""),
    title: String(info.title ?? ""),
    location: String(info.location ?? ""),
    email: String(info.email ?? ""),
    phone: String(info.phone ?? ""),
    linkedin: String(info.linkedin ?? ""),
  };
  const experience = Array.isArray(p.experience) ? (p.experience as ResumeData["experience"]) : [];
  experience.sort((a, b) => experienceStartSortKey(b.startDate) - experienceStartSortKey(a.startDate));
  return {
    info: infoObj,
    summary: typeof p.summary === "string" ? p.summary : "",
    skills: Array.isArray(p.skills) ? (p.skills as ResumeData["skills"]) : [],
    education: Array.isArray(p.education) ? (p.education as ResumeData["education"]) : [],
    experience,
    certifications: Array.isArray(p.certifications)
      ? (p.certifications as ResumeData["certifications"])
      : [],
    projects: Array.isArray(p.projects) ? (p.projects as ResumeData["projects"]) : [],
  };
}
