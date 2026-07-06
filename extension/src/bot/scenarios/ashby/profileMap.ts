import type { BotProfileDetail } from "../../types";

/** Ashby system-field paths (stable across postings). */
export const ASHBY_SYSTEM_FIELDS = {
  name: "_systemfield_name",
  email: "_systemfield_email",
  resume: "_systemfield_resume",
  location: "_systemfield_location",
} as const;

const PROFILE_FIELD_PATHS = new Set<string>(Object.values(ASHBY_SYSTEM_FIELDS));

export function isProfileFieldPath(path: string): boolean {
  return PROFILE_FIELD_PATHS.has(path);
}

function fullName(profile: BotProfileDetail): string {
  return [profile.firstName?.trim(), profile.lastName?.trim()].filter(Boolean).join(" ").trim();
}

function formatLocation(profile: BotProfileDetail): string {
  const city = profile.city?.trim() ?? "";
  const state = profile.state?.trim() ?? "";
  if (city && state) return `${city}, ${state}`;
  return city || state || profile.addressLine1?.trim() || "";
}

/** Resolve the fill value for a profile field keyed by data-field-path. */
export function profileValueFor(path: string, _label: string, profile: BotProfileDetail): string {
  switch (path) {
    case ASHBY_SYSTEM_FIELDS.name:
      return fullName(profile);
    case ASHBY_SYSTEM_FIELDS.email:
      return profile.email?.trim() ?? "";
    case ASHBY_SYSTEM_FIELDS.location:
      return formatLocation(profile);
    default:
      return "";
  }
}

/** True when a profile field can be auto-filled from the stored profile. */
export function hasProfileValue(path: string, _label: string, profile: BotProfileDetail): boolean {
  if (path === ASHBY_SYSTEM_FIELDS.resume) return true; // filled from downloaded blob
  return profileValueFor(path, _label, profile).length > 0;
}
