import type { BotProfileDetail } from "../../types";

/** Workable `name` / `data-ui` keys for standard application fields. */
export const WORKABLE_PROFILE_FIELDS = {
  firstName: "firstname",
  lastName: "lastname",
  email: "email",
  phone: "phone",
  address: "address",
  resume: "resume",
  avatar: "avatar",
} as const;

export const WORKABLE_CONSENT_FIELDS = {
  gdpr: "gdpr",
} as const;

const PROFILE_FIELD_NAMES = new Set<string>([
  WORKABLE_PROFILE_FIELDS.firstName,
  WORKABLE_PROFILE_FIELDS.lastName,
  WORKABLE_PROFILE_FIELDS.email,
  WORKABLE_PROFILE_FIELDS.phone,
  WORKABLE_PROFILE_FIELDS.address,
]);

export function isConsentFieldName(name: string): boolean {
  return name === WORKABLE_CONSENT_FIELDS.gdpr;
}

export function isProfileFieldName(name: string): boolean {
  return PROFILE_FIELD_NAMES.has(name);
}

function formatAddress(profile: BotProfileDetail): string {
  const city = profile.city?.trim() ?? "";
  const state = profile.state?.trim() ?? "";
  const country = "United States of America";

  if (city && state) return `${city}, ${state}, ${country}`;
  if (city) return `${city}, ${country}`;
  if (state) return `${state}, ${country}`;
  return profile.addressLine1?.trim() ?? "";
}

/** National phone digits for intl-tel-input (US dial code is selected by default). */
export function formatPhoneNational(phone?: string): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) return digits.slice(1);
  return digits;
}

/** Fill values keyed by Workable input `name` / `data-ui` attribute. */
export function buildProfileValuesByName(profile: BotProfileDetail): Record<string, string> {
  const values: Record<string, string> = {};

  if (profile.firstName?.trim()) values[WORKABLE_PROFILE_FIELDS.firstName] = profile.firstName.trim();
  if (profile.lastName?.trim()) values[WORKABLE_PROFILE_FIELDS.lastName] = profile.lastName.trim();
  if (profile.email?.trim()) values[WORKABLE_PROFILE_FIELDS.email] = profile.email.trim();

  const phone = formatPhoneNational(profile.phone);
  if (phone) values[WORKABLE_PROFILE_FIELDS.phone] = phone;

  const address = formatAddress(profile);
  if (address) values[WORKABLE_PROFILE_FIELDS.address] = address;

  return values;
}

/** Values for required Workable screening questions keyed by question label. */
export function buildQuestionValuesByLabel(profile: BotProfileDetail): Record<string, string> {
  const values: Record<string, string> = {};

  const linkedin = profile.linkedin?.trim();
  if (linkedin) values["LinkedIn URL"] = linkedin;

  const link = profile.link?.trim();
  if (link) {
    if (/github\.com/i.test(link)) values["GitHub URL"] = link;
  }

  return values;
}
