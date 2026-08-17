import type { BotApplicationResume, BotEducationItem, BotProfileDetail } from "../../types";

/** Ashby system-field paths (stable across postings). */
export const ASHBY_SYSTEM_FIELDS = {
  name: "_systemfield_name",
  email: "_systemfield_email",
  resume: "_systemfield_resume",
  location: "_systemfield_location",
  education: "_systemfield_education_history",
} as const;

const PROFILE_FIELD_PATHS = new Set<string>(Object.values(ASHBY_SYSTEM_FIELDS));

export function isProfileFieldPath(path: string): boolean {
  return PROFILE_FIELD_PATHS.has(path);
}

function fullName(profile: BotProfileDetail): string {
  return [profile.firstName?.trim(), profile.lastName?.trim()].filter(Boolean).join(" ").trim();
}

function formatLocation(profile: BotProfileDetail): string {
  const city = profile.city?.trim() ?? "";
  const state = profile.state?.trim() ?? "";
  if (city && state) return `${city}, ${state}`;
  return city || state || profile.addressLine1?.trim() || "";
}

/** Resolve the fill value for a profile field keyed by data-field-path. */
export function profileValueFor(path: string, _label: string, profile: BotProfileDetail): string {
  switch (path) {
    case ASHBY_SYSTEM_FIELDS.name:
      return fullName(profile);
    case ASHBY_SYSTEM_FIELDS.email:
      return profile.email?.trim() ?? "";
    case ASHBY_SYSTEM_FIELDS.location:
      return formatLocation(profile);
    default:
      return "";
  }
}

/** True when a profile field can be auto-filled from the stored profile. */
export function hasProfileValue(path: string, _label: string, profile: BotProfileDetail): boolean {
  if (path === ASHBY_SYSTEM_FIELDS.resume) return true; // filled from downloaded blob
  if (path === ASHBY_SYSTEM_FIELDS.education) return true; // filled from applicationResume
  return profileValueFor(path, _label, profile).length > 0;
}

export function primaryEducation(resume: BotApplicationResume): BotEducationItem | null {
  const items = resume.education ?? [];
  return items.find((item) => item.school?.trim() || item.degree?.trim()) ?? null;
}

/** Parse resume date strings into month (1–12) and year. */
export function parseYearMonth(dateStr?: string): { month?: number; year?: number } | null {
  const s = (dateStr ?? "").trim();
  if (!s || /present|current|now/i.test(s)) return null;

  let m = s.match(/^(\d{4})-(\d{1,2})(?:-\d{1,2})?$/);
  if (m) return { year: Number(m[1]), month: Number(m[2]) };

  m = s.match(/^(\d{1,2})\/(\d{4})$/);
  if (m) return { year: Number(m[2]), month: Number(m[1]) };

  m = s.match(/^(\d{4})$/);
  if (m) return { year: Number(m[1]) };

  m = s.match(/^([A-Za-z]+)\s+(\d{4})$/);
  if (m) {
    const months: Record<string, number> = {
      january: 1,
      february: 2,
      march: 3,
      april: 4,
      may: 5,
      june: 6,
      july: 7,
      august: 8,
      september: 9,
      october: 10,
      november: 11,
      december: 12,
      jan: 1,
      feb: 2,
      mar: 3,
      apr: 4,
      jun: 6,
      jul: 7,
      aug: 8,
      sep: 9,
      sept: 9,
      oct: 10,
      nov: 11,
      dec: 12,
    };
    const month = months[m[1].toLowerCase()];
    if (month) return { year: Number(m[2]), month };
  }

  return null;
}

export function isCurrentEducation(endDate?: string): boolean {
  const value = (endDate ?? "").trim();
  if (!value) return false;
  return /present|current|now|enrolled|student/i.test(value);
}
