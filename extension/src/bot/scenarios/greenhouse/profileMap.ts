import type { BotProfileDetail } from "../../types";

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

export function isProfileFieldId(id: string): boolean {
  if (id === "resume") return true;
  if (id.startsWith("gdpr_")) return true;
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
