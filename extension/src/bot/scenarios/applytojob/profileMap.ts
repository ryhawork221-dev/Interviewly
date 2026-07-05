import type { BotProfileDetail } from "../../types";

const PROFILE_LABEL_PREFIXES = [
  "first name",
  "last name",
  "email",
  "email address",
  "phone",
  "phone number",
  "address",
  "location",
  "city",
  "state",
  "state/province",
  "postal",
  "zip",
  "resume",
  "linkedin",
] as const;

export function isProfileFieldLabel(label: string): boolean {
  const norm = label.trim().toLowerCase();
  return PROFILE_LABEL_PREFIXES.some((prefix) => norm.startsWith(prefix));
}

/** Fill values keyed by ApplyToJob's normalized visible labels. */
export function buildProfileFormValues(profile: BotProfileDetail): Record<string, string> {
  const values: Record<string, string> = {};

  if (profile.firstName?.trim()) {
    const v = profile.firstName.trim();
    values["First Name"] = v;
    values["First name"] = v;
  }
  if (profile.lastName?.trim()) {
    const v = profile.lastName.trim();
    values["Last Name"] = v;
    values["Last name"] = v;
  }
  if (profile.email?.trim()) {
    const v = profile.email.trim();
    values["Email Address"] = v;
    values["Email address"] = v;
  }
  if (profile.phone?.trim()) {
    const v = profile.phone.trim();
    values.Phone = v;
    values["Phone number"] = v;
  }
  if (profile.addressLine1?.trim()) values.Address = profile.addressLine1.trim();
  if (profile.city?.trim()) values.City = profile.city.trim();
  if (profile.state?.trim()) values["State/Province"] = profile.state.trim();
  if (profile.zipCode?.trim()) values.Postal = profile.zipCode.trim();

  const linkedin = profile.linkedin?.trim();
  if (linkedin) {
    values["LinkedIn profile URL"] = linkedin;
    values.LinkedIn = linkedin;
  }

  return values;
}
