import type { BotProfileDetail } from "../../types";

const PROFILE_LABEL_PREFIXES = [
  "first name",
  "last name",
  "email",
  "email address",
  "phone",
  "address",
  "city",
  "state",
  "state/province",
  "postal",
  "zip",
  "resume",
] as const;

export function isProfileFieldLabel(label: string): boolean {
  const norm = label.trim().toLowerCase();
  return PROFILE_LABEL_PREFIXES.some((prefix) => norm.startsWith(prefix));
}

/** Fill values keyed by ApplyToJob's normalized visible labels. */
export function buildProfileFormValues(profile: BotProfileDetail): Record<string, string> {
  const values: Record<string, string> = {};

  if (profile.firstName?.trim()) values["First Name"] = profile.firstName.trim();
  if (profile.lastName?.trim()) values["Last Name"] = profile.lastName.trim();
  if (profile.email?.trim()) values["Email Address"] = profile.email.trim();
  if (profile.phone?.trim()) values.Phone = profile.phone.trim();
  if (profile.addressLine1?.trim()) values.Address = profile.addressLine1.trim();
  if (profile.city?.trim()) values.City = profile.city.trim();
  if (profile.state?.trim()) values["State/Province"] = profile.state.trim();
  if (profile.zipCode?.trim()) values.Postal = profile.zipCode.trim();

  return values;
}
