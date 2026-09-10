import type { BotProfileDetail } from "../../types";

/** Breezy `name` attribute keys for standard application fields. */
export const BREEZY_PROFILE_FIELDS = {
  resume: "cResume",
  name: "cName",
  email: "cEmail",
  phone: "cPhoneNumber",
  address: "cAddress",
  salary: "cSalary",
} as const;

const PROFILE_INPUT_NAMES = new Set<string>([
  BREEZY_PROFILE_FIELDS.name,
  BREEZY_PROFILE_FIELDS.email,
  BREEZY_PROFILE_FIELDS.phone,
  BREEZY_PROFILE_FIELDS.address,
]);

export function isProfileInputName(name: string): boolean {
  return PROFILE_INPUT_NAMES.has(name);
}

export function profileLabelForName(name: string): string {
  switch (name) {
    case BREEZY_PROFILE_FIELDS.name:
      return "Full Name";
    case BREEZY_PROFILE_FIELDS.email:
      return "Email Address";
    case BREEZY_PROFILE_FIELDS.phone:
      return "Phone Number";
    case BREEZY_PROFILE_FIELDS.address:
      return "Address";
    case BREEZY_PROFILE_FIELDS.resume:
      return "Resume";
    default:
      return name;
  }
}

function formatFullName(profile: BotProfileDetail): string {
  const first = profile.firstName?.trim() ?? "";
  const last = profile.lastName?.trim() ?? "";
  if (first && last) return `${first} ${last}`;
  return first || last;
}

/** Address as "city, state" (Breezy fullAddress field). */
function formatAddress(profile: BotProfileDetail): string {
  const city = profile.city?.trim() ?? "";
  const state = profile.state?.trim() ?? "";
  if (city && state) return `${city}, ${state}`;
  if (city || state) return city || state;
  return profile.addressLine1?.trim() ?? "";
}

/** Fill values keyed by Breezy input `name` attribute. */
export function buildProfileValuesByName(profile: BotProfileDetail): Record<string, string> {
  const values: Record<string, string> = {};

  const name = formatFullName(profile);
  if (name) values[BREEZY_PROFILE_FIELDS.name] = name;
  if (profile.email?.trim()) values[BREEZY_PROFILE_FIELDS.email] = profile.email.trim();
  if (profile.phone?.trim()) values[BREEZY_PROFILE_FIELDS.phone] = profile.phone.trim();

  const address = formatAddress(profile);
  if (address) values[BREEZY_PROFILE_FIELDS.address] = address;

  return values;
}

/** Normalize resume dates to YYYY-MM-DD for `input[type=date]`. */
export function toIsoDate(dateStr?: string): string {
  const s = (dateStr ?? "").trim();
  if (!s) return "";
  if (/present|current|now/i.test(s)) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  const mmYYYY = s.match(/^(\d{1,2})\/(\d{4})$/);
  if (mmYYYY) return `${mmYYYY[2]}-${mmYYYY[1].padStart(2, "0")}-01`;

  const yyyyMm = s.match(/^(\d{4})-(\d{1,2})$/);
  if (yyyyMm) return `${yyyyMm[1]}-${yyyyMm[2].padStart(2, "0")}-01`;

  const yyyy = s.match(/^(\d{4})$/);
  if (yyyy) return `${yyyy[1]}-01-01`;

  const monthName = s.match(/^([A-Za-z]+)\s+(\d{4})$/);
  if (monthName) {
    const months = [
      "january",
      "february",
      "march",
      "april",
      "may",
      "june",
      "july",
      "august",
      "september",
      "october",
      "november",
      "december",
    ];
    const idx = months.findIndex((m) => m.startsWith(monthName[1].toLowerCase().slice(0, 3)));
    if (idx >= 0) return `${monthName[2]}-${String(idx + 1).padStart(2, "0")}-01`;
  }

  return "";
}

export function isCurrentRole(endDate?: string): boolean {
  const value = (endDate ?? "").trim();
  if (!value) return true;
  if (/present|current|now/i.test(value)) return true;
  return toIsoDate(value) === "";
}

/** EEOC template picks — prefer preferred text, else last option. */
export function pickRaceOption(options: string[]): string {
  return options.find((o) => /\bwhite\b/i.test(o)) ?? options[options.length - 1] ?? "";
}

export function pickGenderOption(options: string[]): string {
  const male = options.find((o) => /\bmale\b/i.test(o) && !/\bfemale\b/i.test(o));
  if (male) return male;
  const man = options.find((o) => {
    const ol = o.trim().toLowerCase();
    return (ol === "man" || /\bman\b/.test(ol)) && !ol.includes("woman");
  });
  return man ?? options[options.length - 1] ?? "";
}

export function pickVeteranOption(options: string[]): string {
  return (
    options.find((o) => /not a protected veteran/i.test(o)) ??
    options.find((o) => /not a veteran/i.test(o)) ??
    options[options.length - 1] ??
    ""
  );
}

export function pickDisabilityOption(options: string[]): string {
  return (
    options.find((o) => /do not have a/i.test(o)) ??
    options[options.length - 1] ??
    ""
  );
}

/**
 * Local answers that should not go to ChatGPT (e.g. acknowledgment checkboxes).
 */
export function templateAnswerForQuestion(
  field: { label: string; type: string; options?: string[] },
  profile: BotProfileDetail
): string | string[] | null {
  const options = field.options ?? [];
  const label = field.label;

  // Single / multi "I understand" acknowledgments
  if (
    field.type === "multiselect" &&
    options.length > 0 &&
    options.every((o) => /i understand/i.test(o))
  ) {
    return options;
  }

  if (/linkedin/i.test(label)) {
    const linkedin = profile.linkedinT?.trim() || profile.linkedin?.trim();
    if (linkedin) return linkedin;
  }

  if (/github|portfolio/i.test(label)) {
    const url = profile.github?.trim() || profile.website?.trim();
    if (url) return url;
  }

  return null;
}
