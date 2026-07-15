import type { BotProfileDetail } from "../../types";

/** Exact normalized labels treated as profile fields (IDs are random). */
const PROFILE_LABELS = new Set([
  "full name",
  "email",
  "phone",
  "phone number",
  "country",
  "address",
  "linkedin profile",
  "linkedin",
  "resume",
]);

export function normalizeLabelKey(label: string): string {
  return label.replace(/:$/, "").replace(/\s+/g, " ").trim().toLowerCase();
}

export function isProfileFieldLabel(label: string): boolean {
  return PROFILE_LABELS.has(normalizeLabelKey(label));
}

function formatFullName(profile: BotProfileDetail): string {
  const first = profile.firstName?.trim() ?? "";
  const last = profile.lastName?.trim() ?? "";
  if (first && last) return `${first} ${last}`;
  return first || last;
}

/** Fill values keyed by cleaned visible labels. */
export function buildProfileFormValues(profile: BotProfileDetail): Record<string, string> {
  const values: Record<string, string> = {};

  const name = formatFullName(profile);
  if (name) values["Full Name"] = name;
  if (profile.email?.trim()) values.Email = profile.email.trim();
  if (profile.phone?.trim()) {
    values.Phone = profile.phone.trim();
    values["Phone Number"] = profile.phone.trim();
  }
  values.Country = "United States";

  const address = profile.addressLine1?.trim();
  if (address) values.Address = address;

  const linkedin = profile.linkedin?.trim();
  if (linkedin) {
    values["Linkedin Profile"] = linkedin;
    values.LinkedIn = linkedin;
  }

  return values;
}
