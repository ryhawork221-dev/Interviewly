import {
  experienceDateSortKey,
  normalizeExperience,
  sortPositionsReverseChronological,
  syncExperienceTitleFromPositions,
} from "@/lib/experience";
import type { ResumeData } from "@/types";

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
  const experience = (Array.isArray(p.experience) ? p.experience : [])
    .map((item) => {
      const exp = normalizeExperience(item);
      if (exp.positions?.length) {
        return syncExperienceTitleFromPositions({
          ...exp,
          positions: sortPositionsReverseChronological(exp.positions),
        });
      }
      return exp;
    })
    .sort(
      (a, b) => experienceDateSortKey(b.startDate) - experienceDateSortKey(a.startDate)
    );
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
