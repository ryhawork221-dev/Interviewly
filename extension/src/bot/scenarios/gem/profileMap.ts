import type { BotProfileDetail } from "../../types";

/** Gem LinkedIn URL must be linkedin.com/in/… without https:// */
export function formatGemLinkedIn(url?: string): string {
  const raw = url?.trim();
  if (!raw) return "";

  let s = raw.replace(/^https?:\/\//i, "").replace(/^www\./i, "");
  const match = s.match(/linkedin\.com\/in\/[\w-]+/i);
  if (match) return match[0].toLowerCase();
  if (/^linkedin\.com/i.test(s)) return s.toLowerCase();
  if (/^\/in\//i.test(s)) return `linkedin.com${s}`.toLowerCase();
  if (/^in\//i.test(s)) return `linkedin.com/${s}`.toLowerCase();
  return s.toLowerCase();
}

function formatLocation(profile: BotProfileDetail): string {
  const city = profile.city?.trim() ?? "";
  const state = profile.state?.trim() ?? "";
  if (city && state) return `${city}, ${state}`;
  return city || state || profile.addressLine1?.trim() || "";
}

const PROFILE_LABEL_PREFIXES = [
  "first name",
  "last name",
  "email",
  "linkedin url",
  "location",
  "resume",
] as const;

export function isProfileFieldLabel(label: string): boolean {
  const norm = label.trim().toLowerCase();
  return PROFILE_LABEL_PREFIXES.some((prefix) => norm.startsWith(prefix));
}

/** Fill values keyed by normalized field label. */
export function buildProfileFormValues(profile: BotProfileDetail): Record<string, string> {
  const values: Record<string, string> = {};

  if (profile.firstName?.trim()) values["First name"] = profile.firstName.trim();
  if (profile.lastName?.trim()) values["Last name"] = profile.lastName.trim();
  if (profile.email?.trim()) values["Email"] = profile.email.trim();

  const linkedin = formatGemLinkedIn(profile.linkedinT);
  if (linkedin) values["LinkedIn URL"] = linkedin;

  const location = formatLocation(profile);
  if (location) values["Location"] = location;

  return values;
}
