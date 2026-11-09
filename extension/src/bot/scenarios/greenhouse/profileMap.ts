import type {
  BotApplicationResume,
  BotEducationItem,
  BotExperienceItem,
  BotProfileDetail,
} from "../../types";

/**
 * Greenhouse form field ids we fill from profile data (not ChatGPT).
 * Values come from buildProfileFormValues — keyed by form id, not profile keys.
 */
export const GREENHOUSE_PROFILE_FIELD_IDS = new Set([
  "first_name",
  "last_name",
  "email",
  "phone",
  "country",
  "candidate-location",
  "preferred_name",
]);

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/** Education entry fields: school--0, degree--0, start-year--0, … */
const EDUCATION_FIELD_RE =
  /^(school|degree|discipline|start-month|start-year|end-month|end-year)--\d+$/;

/** Employment entry fields: company-name-0, title-0, current-role-0, … */
const EMPLOYMENT_FIELD_RE =
  /^(company-name|title|start-date-month|start-date-year|end-date-month|end-date-year|current-role)-\d+$/;

export function isEducationFieldId(id: string): boolean {
  return EDUCATION_FIELD_RE.test(id);
}

export function isEmploymentFieldId(id: string): boolean {
  return EMPLOYMENT_FIELD_RE.test(id);
}

export function isProfileFieldId(id: string): boolean {
  if (id === "resume") return true;
  if (id.startsWith("gdpr_")) return true;
  if (isEducationFieldId(id) || isEmploymentFieldId(id)) return true;
  return GREENHOUSE_PROFILE_FIELD_IDS.has(id);
}

/** Phone-country combobox label from profile (Greenhouse react-select options). */
function phoneCountry(profile: BotProfileDetail): string {
  // county is often a US state abbreviation; default US for this apply flow.
  if (profile.county?.trim()) return "United States";
  const state = (profile.state ?? "").trim().toLowerCase();
  if (state && !/^(remote|n\/a)$/i.test(state)) return "United States";
  return "United States";
}

/** Search text for Greenhouse location combobox (async react-select). */
function locationSearch(profile: BotProfileDetail): string {
  const city = profile.city?.trim() ?? "";
  const state = profile.state?.trim() ?? "";
  if (city && state) return `${city}, ${state}`;
  return city || state;
}

export function primaryExperience(resume: BotApplicationResume): BotExperienceItem | null {
  const items = resume.experience ?? [];
  return items.find((item) => item.title?.trim() || item.company?.trim()) ?? null;
}

export function primaryEducation(resume: BotApplicationResume): BotEducationItem | null {
  const items = resume.education ?? [];
  return items.find((item) => item.school?.trim() || item.degree?.trim()) ?? null;
}

function isExactDateFormat(dateStr: string): boolean {
  const s = dateStr.trim();
  if (!s) return false;
  if (/^\d{4}-\d{1,2}(-\d{1,2})?$/.test(s)) return true;
  if (/^\d{1,2}\/\d{4}$/.test(s)) return true;
  if (/^\d{4}$/.test(s)) return true;
  if (/^[A-Za-z]+\s+\d{4}$/.test(s)) return true;
  return false;
}

/** True when the role is ongoing — empty, "Present"/"Current", or not a parseable end date. */
export function isCurrentRole(endDate?: string): boolean {
  const value = (endDate ?? "").trim();
  if (!value) return true;
  if (/present|current|now/i.test(value)) return true;
  return !isExactDateFormat(value);
}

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
    const idx = MONTH_NAMES.findIndex((name) => name.toLowerCase() === m![1].toLowerCase());
    if (idx >= 0) return { year: Number(m[2]), month: idx + 1 };
  }

  return null;
}

export function monthLabel(month: number): string {
  return MONTH_NAMES[month - 1] ?? "";
}

/**
 * Build fill values keyed by Greenhouse form field id.
 * Profile detail keys (firstName, …) do not match form ids (first_name, …).
 */
export function buildProfileFormValues(profile: BotProfileDetail): Record<string, string> {
  const values: Record<string, string> = {};

  if (profile.firstName?.trim()) values.first_name = values.preferred_name = profile.firstName.trim();
  if (profile.lastName?.trim()) values.last_name = profile.lastName.trim();
  if (profile.email?.trim()) values.email = profile.email.trim();
  if (profile.phone?.trim()) values.phone = profile.phone.trim();

  values.country = phoneCountry(profile);

  const location = locationSearch(profile);
  if (location) values["candidate-location"] = location;

  return values;
}

/** Default education month when resume has year-only (or no) date — Greenhouse often requires it. */
export const DEFAULT_EDUCATION_MONTH = "May";

function setDateFields(
  values: Record<string, string>,
  monthId: string,
  yearId: string,
  dateStr?: string,
  defaultMonthLabel?: string
): void {
  const parsed = parseYearMonth(dateStr);
  if (!parsed) {
    if (defaultMonthLabel) values[monthId] = defaultMonthLabel;
    return;
  }
  if (parsed.month != null) {
    const label = monthLabel(parsed.month);
    if (label) values[monthId] = label;
  } else if (defaultMonthLabel) {
    values[monthId] = defaultMonthLabel;
  }
  if (parsed.year != null) values[yearId] = String(parsed.year);
}

export function isEducationMonthFieldId(id: string): boolean {
  return /^(start-month|end-month)--\d+$/.test(id);
}

/**
 * Strip punctuation so resume school names can match Greenhouse catalog labels
 * ("University of Illinois Urbana-Champaign" vs
 * "University of Illinois - Urbana-Champaign").
 */
export function normalizeSchoolName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[–—−]/g, "-")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(at|the)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Minimum Jaccard score to accept a Greenhouse school option as a match. */
export const SCHOOL_MATCH_MIN_SCORE = 0.6;

/**
 * Similarity of a catalog option to the resume school name (1 = exact after
 * punctuation normalization). Used to pick among async search results.
 */
export function schoolOptionScore(option: string, wanted: string): number {
  const a = normalizeSchoolName(option);
  const b = normalizeSchoolName(wanted);
  if (!a || !b) return 0;
  if (a === b) return 1;

  if (a.includes(b) || b.includes(a)) {
    return Math.min(a.length, b.length) / Math.max(a.length, b.length);
  }

  const aSet = new Set(a.split(" "));
  const bSet = new Set(b.split(" "));
  let inter = 0;
  for (const token of aSet) {
    if (bSet.has(token)) inter += 1;
  }
  const union = aSet.size + bSet.size - inter;
  return union === 0 ? 0 : inter / union;
}

/**
 * Resume spellings Greenhouse's school catalog will not substring-match.
 * "Penn State University" returns no options; "Pennsylvania State University" does.
 */
export function schoolCatalogName(school: string): string {
  const original = school.trim();
  if (/\bpenn state university\b/i.test(original)) return "Pennsylvania State University";
  return original;
}

/**
 * Search strings to type into Greenhouse's async school combobox. Catalog names
 * often differ from resume spelling by a hyphen, "at", or campus suffix, and
 * Greenhouse returns an empty list unless the query is a substring of the label.
 */
export function schoolSearchTerms(school: string): string[] {
  const original = school.trim();
  if (!original) return [];

  const terms: string[] = [];
  const add = (term: string) => {
    const t = term.replace(/\s+/g, " ").trim();
    if (!t) return;
    if (terms.some((existing) => existing.toLowerCase() === t.toLowerCase())) return;
    terms.push(t);
  };

  // Catalog alias first so "Penn State …" is searched as "Pennsylvania State University".
  add(schoolCatalogName(original));
  add(original);

  const unified = original.replace(/[–—−]/g, "-");
  add(unified);
  add(unified.replace(/&/g, "and"));
  add(unified.replace(/\band\b/gi, "&"));

  // "University of Illinois Urbana-Champaign"
  //   → "University of Illinois - Urbana-Champaign"
  add(unified.replace(/(\S)\s+(\S+(?:-\S+)+)\s*$/, "$1 - $2"));
  add(unified.replace(/(\S)\s+(\S+(?:-\S+)+)\s*$/, "$1 at $2"));

  // "University of Wisconsin-Madison" → "University of Wisconsin - Madison"
  add(unified.replace(/-([^-\s]+)\s*$/, " - $1"));

  add(unified.replace(/\s*-\s*/g, " "));
  add(unified.replace(/,/g, ""));

  const trailingCampus = unified.match(/(\S+(?:-\S+)+)\s*$/)?.[1];
  if (trailingCampus && trailingCampus !== unified) add(trailingCampus);

  const withoutCampus = unified.replace(/\s+\S+(?:-\S+)+\s*$/, "").trim();
  add(withoutCampus);
  add(unified.split(/\s+(?:-|at)\s+/i)[0] ?? "");

  return terms;
}

/**
 * When Greenhouse has no option matching the resume degree string, search by
 * level ("Master" / "Bachelor") instead.
 */
export function degreeLevelSearchTerm(degree: string): "Master" | "Bachelor" | null {
  const raw = degree.trim();
  if (!raw) return null;

  const d = raw.toLowerCase().replace(/\./g, "");

  // Master first so MBA is not misclassified via "ba".
  if (
    /\b(master|masters|mba|msc|meng|mfa|mse|mph|llm|mphil)\b/.test(d) ||
    /\bms\b/.test(d) ||
    /\bma\b/.test(d) ||
    /master'?s?/.test(d)
  ) {
    return "Master";
  }

  if (
    /\b(bachelor|bachelors|bsc|beng|bfa|undergraduate)\b/.test(d) ||
    /\bbs\b/.test(d) ||
    /\bba\b/.test(d) ||
    /bachelor'?s?/.test(d)
  ) {
    return "Bachelor";
  }

  return null;
}

/**
 * Map application resume experience/education onto the first Greenhouse entries
 * (index/key 0). Employment "current role" is signaled via `current-role-0`
 * (only applied when end-date fields are required — see fillForm).
 */
export function buildResumeFormValues(resume: BotApplicationResume): Record<string, string> {
  const values: Record<string, string> = {};

  const exp = primaryExperience(resume);
  if (exp) {
    if (exp.company?.trim()) values["company-name-0"] = exp.company.trim();
    if (exp.title?.trim()) values["title-0"] = exp.title.trim();
    setDateFields(values, "start-date-month-0", "start-date-year-0", exp.startDate);

    if (isCurrentRole(exp.endDate)) {
      values["current-role-0"] = "Current role";
    } else {
      setDateFields(values, "end-date-month-0", "end-date-year-0", exp.endDate);
    }
  }

  const edu = primaryEducation(resume);
  if (edu) {
    if (edu.school?.trim()) values["school--0"] = edu.school.trim();
    if (edu.degree?.trim()) values["degree--0"] = edu.degree.trim();
    if (edu.major?.trim()) values["discipline--0"] = edu.major.trim();
    setDateFields(
      values,
      "start-month--0",
      "start-year--0",
      edu.startDate,
      DEFAULT_EDUCATION_MONTH
    );
    if (!isCurrentRole(edu.endDate)) {
      setDateFields(
        values,
        "end-month--0",
        "end-year--0",
        edu.endDate,
        DEFAULT_EDUCATION_MONTH
      );
    }
  }

  return values;
}

/** Employment entry index from a field id, or null. */
export function employmentIndex(id: string): number | null {
  const m = id.match(/^(?:company-name|title|start-date-month|start-date-year|end-date-month|end-date-year|current-role)-(\d+)$/);
  return m ? Number(m[1]) : null;
}

export function currentRoleFieldId(index: number): string {
  return `current-role-${index}`;
}

export function isEmploymentEndDateFieldId(id: string): boolean {
  return /^(end-date-month|end-date-year)-\d+$/.test(id);
}
