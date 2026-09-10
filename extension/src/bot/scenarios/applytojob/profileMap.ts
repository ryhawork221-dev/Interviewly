import type { BotProfileDetail } from "../../types";

/** ApplyToJob / Resumator control ids we fill from profile data (not ChatGPT). */
export const APPLYTOJOB_PROFILE_FIELD_IDS = new Set([
  "resumator-firstname-value",
  "resumator-lastname-value",
  "resumator-email-value",
  "resumator-phone-value",
  "resumator-address-value",
  "resumator-city-value",
  "resumator-state-value",
  "resumator-postal-value",
  "resumator-resume-value",
  "resumator-linkedin-value",
]);

export function isProfileFieldId(id: string): boolean {
  return APPLYTOJOB_PROFILE_FIELD_IDS.has(id);
}

/** Fill values keyed by ApplyToJob input id. */
export function buildProfileFormValues(profile: BotProfileDetail): Record<string, string> {
  const values: Record<string, string> = {};
  const pick = (v?: string | null) => v?.trim() ?? "";

  const first = pick(profile.firstName);
  if (first) values["resumator-firstname-value"] = first;

  const last = pick(profile.lastName);
  if (last) values["resumator-lastname-value"] = last;

  const email = pick(profile.email);
  if (email) values["resumator-email-value"] = email;

  const phone = pick(profile.phone);
  if (phone) values["resumator-phone-value"] = phone;

  const address = pick(profile.addressLine1);
  if (address) values["resumator-address-value"] = address;

  const city = pick(profile.city);
  if (city) values["resumator-city-value"] = city;

  const state = pick(profile.state);
  if (state) values["resumator-state-value"] = state;

  const postal = pick(profile.zipCode);
  if (postal) values["resumator-postal-value"] = postal;

  const linkedin = pick(profile.linkedinT);
  if (linkedin) values["resumator-linkedin-value"] = linkedin;

  return values;
}
