import type { BotProfileDetail } from "../../types";

/** Rippling `data-input` keys for standard application fields. */
/** Rippling cover letter file upload (`data-testid="cover_letter"`). */
export const RIPPLING_COVER_LETTER_FIELD = "cover_letter";

export const RIPPLING_PROFILE_FIELDS = {
  resume: "resume",
  first_name: "first_name",
  last_name: "last_name",
  email: "email",
  phone_number: "phone_number",
  location: "location",
  current_company: "current_company",
  linkedin_link: "linkedin_link",
  website_link: "website_link",
  sms_opt_in: "sms_opt_in",
} as const;

const PROFILE_DATA_INPUTS = new Set<string>([
  RIPPLING_PROFILE_FIELDS.first_name,
  RIPPLING_PROFILE_FIELDS.last_name,
  RIPPLING_PROFILE_FIELDS.email,
  RIPPLING_PROFILE_FIELDS.phone_number,
  RIPPLING_PROFILE_FIELDS.location,
  RIPPLING_PROFILE_FIELDS.current_company,
  RIPPLING_PROFILE_FIELDS.linkedin_link,
  RIPPLING_PROFILE_FIELDS.website_link,
]);

export function isProfileDataInput(dataInput: string): boolean {
  return PROFILE_DATA_INPUTS.has(dataInput);
}

/** True when `value` is an http(s) LinkedIn URL. Empty is not valid here. */
export function isHttpLinkedInUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    return /(?:^|\.)linkedin\.com$/i.test(url.hostname);
  } catch {
    return false;
  }
}

/** Resume parse often omits `https://`. Empty stays empty. */
export function formatRipplingLinkedIn(url?: string): string {
  const raw = (url ?? "").trim();
  if (!raw) return "";
  if (isHttpLinkedInUrl(raw)) return raw;
  const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  return isHttpLinkedInUrl(withProto) ? withProto : "";
}

function formatLocation(profile: BotProfileDetail): string {
  const city = profile.city?.trim() ?? "";
  const state = profile.state?.trim() ?? "";
  if (city && state) return `${city}, ${state}`;
  return city || state || profile.addressLine1?.trim() || "";
}

/** Fill values keyed by Rippling `data-input` attribute. */
export function buildProfileValuesByDataInput(profile: BotProfileDetail): Record<string, string> {
  const values: Record<string, string> = {};

  if (profile.firstName?.trim()) values[RIPPLING_PROFILE_FIELDS.first_name] = profile.firstName.trim();
  if (profile.lastName?.trim()) values[RIPPLING_PROFILE_FIELDS.last_name] = profile.lastName.trim();
  if (profile.email?.trim()) values[RIPPLING_PROFILE_FIELDS.email] = profile.email.trim();
  if (profile.phone?.trim()) values[RIPPLING_PROFILE_FIELDS.phone_number] = profile.phone.trim();

  const linkedin = formatRipplingLinkedIn(profile.linkedin);
  if (linkedin) values[RIPPLING_PROFILE_FIELDS.linkedin_link] = linkedin;

  // Website link is often required. Prefer stored website, then github, then LinkedIn.
  const website = profile.website?.trim() || profile.github?.trim() || linkedin || "";
  if (website) values[RIPPLING_PROFILE_FIELDS.website_link] = website;

  const location = formatLocation(profile);
  if (location) values[RIPPLING_PROFILE_FIELDS.location] = location;

  return values;
}
