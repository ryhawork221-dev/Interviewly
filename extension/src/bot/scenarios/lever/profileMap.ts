import type { BotProfileDetail } from "../../types";

/** Lever `name` attribute keys for standard application fields. */
export const LEVER_PROFILE_FIELDS = {
  resume: "resume",
  name: "name",
  email: "email",
  phone: "phone",
  location: "location",
  org: "org",
  linkedin: "urls[LinkedIn]",
  portfolio: "urls[Portfolio]",
  eeoGender: "eeo[gender]",
  eeoRace: "eeo[race]",
  eeoVeteran: "eeo[veteran]",
} as const;

export function isConsentFieldName(name: string): boolean {
  return /^consent\[/.test(name);
}

const PROFILE_INPUT_NAMES = new Set<string>([
  LEVER_PROFILE_FIELDS.name,
  LEVER_PROFILE_FIELDS.email,
  LEVER_PROFILE_FIELDS.phone,
  LEVER_PROFILE_FIELDS.location,
  LEVER_PROFILE_FIELDS.org,
  LEVER_PROFILE_FIELDS.linkedin,
  LEVER_PROFILE_FIELDS.portfolio,
]);

const EEO_INPUT_NAMES = new Set<string>([
  LEVER_PROFILE_FIELDS.eeoGender,
  LEVER_PROFILE_FIELDS.eeoRace,
  LEVER_PROFILE_FIELDS.eeoVeteran,
]);

export function isProfileInputName(name: string): boolean {
  return PROFILE_INPUT_NAMES.has(name);
}

export function isEeoInputName(name: string): boolean {
  return EEO_INPUT_NAMES.has(name);
}

function formatLocation(profile: BotProfileDetail): string {
  const city = profile.city?.trim() ?? "";
  const state = profile.state?.trim() ?? "";
  if (city && state) return `${city}, ${state}`;
  return city || state || profile.addressLine1?.trim() || "";
}

function formatFullName(profile: BotProfileDetail): string {
  const first = profile.firstName?.trim() ?? "";
  const last = profile.lastName?.trim() ?? "";
  if (first && last) return `${first} ${last}`;
  return first || last;
}

/** Fill values keyed by Lever input `name` attribute. */
export function buildProfileValuesByName(profile: BotProfileDetail): Record<string, string> {
  const values: Record<string, string> = {};

  const name = formatFullName(profile);
  if (name) values[LEVER_PROFILE_FIELDS.name] = name;
  if (profile.email?.trim()) values[LEVER_PROFILE_FIELDS.email] = profile.email.trim();
  if (profile.phone?.trim()) values[LEVER_PROFILE_FIELDS.phone] = profile.phone.trim();

  const linkedin = profile.linkedin?.trim();
  if (linkedin) values[LEVER_PROFILE_FIELDS.linkedin] = linkedin;

  const portfolio = profile.link?.trim();
  if (portfolio) values[LEVER_PROFILE_FIELDS.portfolio] = portfolio;

  const location = formatLocation(profile);
  if (location) values[LEVER_PROFILE_FIELDS.location] = location;

  values[LEVER_PROFILE_FIELDS.eeoGender] = "Male";
  values[LEVER_PROFILE_FIELDS.eeoRace] = "White (Not Hispanic or Latino)";
  values[LEVER_PROFILE_FIELDS.eeoVeteran] = "I am not a veteran";

  return values;
}
