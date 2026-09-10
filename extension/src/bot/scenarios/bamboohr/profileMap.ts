import type { BotProfileDetail } from "../../types";

/** BambooHR input `name` attributes that map to profile data. */
const PROFILE_FIELD_NAMES = new Set([
  "firstName",
  "lastName",
  "email",
  "phone",
  "streetAddress.value",
  "city.value",
  "state.value",
  "zip.value",
  "countryId.value",
  "linkedinUrl",
  "websiteUrl",
]);

export function isProfileFieldName(name: string): boolean {
  return PROFILE_FIELD_NAMES.has(name);
}

/** Fill values keyed by BambooHR input `name` attributes. */
export function buildProfileFormValues(profile: BotProfileDetail): Record<string, string> {
  const values: Record<string, string> = {};

  if (profile.firstName?.trim()) values.firstName = profile.firstName.trim();
  if (profile.lastName?.trim()) values.lastName = profile.lastName.trim();
  if (profile.email?.trim()) values.email = profile.email.trim();
  if (profile.phone?.trim()) values.phone = profile.phone.trim();
  if (profile.addressLine1?.trim()) values["streetAddress.value"] = profile.addressLine1.trim();
  if (profile.city?.trim()) values["city.value"] = profile.city.trim();
  if (profile.state?.trim()) values["state.value"] = profile.state.trim();
  if (profile.zipCode?.trim()) values["zip.value"] = profile.zipCode.trim();
  values["countryId.value"] = "United States";

  const linkedin = profile.linkedinT?.trim();
  if (linkedin) values.linkedinUrl = linkedin;

  // Required website/portfolio: prefer stored website, then github, then LinkedIn.
  const website = profile.website?.trim() || profile.github?.trim() || linkedin || "";
  if (website) values.websiteUrl = website;

  return values;
}
