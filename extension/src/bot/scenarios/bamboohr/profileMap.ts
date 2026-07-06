import type { BotProfileDetail } from "../../types";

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
]);

const PROFILE_LABEL_PREFIXES = [
  "first name",
  "last name",
  "email",
  "phone",
  "address",
  "city",
  "state",
  "zip",
  "country",
  "resume",
  "linkedin",
  "website",
] as const;

export function isProfileFieldName(name: string): boolean {
  return PROFILE_FIELD_NAMES.has(name);
}

export function isProfileFieldLabel(label: string): boolean {
  const norm = label.trim().toLowerCase();
  return PROFILE_LABEL_PREFIXES.some((prefix) => norm.startsWith(prefix));
}

/** Fill values keyed by BambooHR's normalized visible labels. */
export function buildProfileFormValues(profile: BotProfileDetail): Record<string, string> {
  const values: Record<string, string> = {};

  if (profile.firstName?.trim()) values["First Name"] = profile.firstName.trim();
  if (profile.lastName?.trim()) values["Last Name"] = profile.lastName.trim();
  if (profile.email?.trim()) values.Email = profile.email.trim();
  if (profile.phone?.trim()) values.Phone = profile.phone.trim();
  if (profile.addressLine1?.trim()) values.Address = profile.addressLine1.trim();
  if (profile.city?.trim()) values.City = profile.city.trim();
  if (profile.state?.trim()) values.State = profile.state.trim();
  if (profile.zipCode?.trim()) values.ZIP = profile.zipCode.trim();
  values.Country = "United States";

  const linkedin = profile.linkedin?.trim();
  if (linkedin) {
    values["LinkedIn URL"] = linkedin;
    values.LinkedIn = linkedin;
  }

  const link = profile.link?.trim();
  if (link) {
    values["Website, Blog or Portfolio"] = link;
  }

  return values;
}
