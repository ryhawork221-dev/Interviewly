import type { BotProfileDetail } from "../../types";

/** Dover `name` attribute keys for standard application fields. */
export const DOVER_PROFILE_FIELDS = {
  resume: "resume",
  firstName: "firstName",
  lastName: "lastName",
  email: "email",
  linkedinUrl: "linkedinUrl",
  phoneNumber: "phoneNumber",
} as const;

const PROFILE_INPUT_NAMES = new Set<string>([
  DOVER_PROFILE_FIELDS.firstName,
  DOVER_PROFILE_FIELDS.lastName,
  DOVER_PROFILE_FIELDS.email,
  DOVER_PROFILE_FIELDS.linkedinUrl,
  DOVER_PROFILE_FIELDS.phoneNumber,
]);

export function isProfileInputName(name: string): boolean {
  return PROFILE_INPUT_NAMES.has(name);
}

/** Human-readable labels for profile `name` keys. */
export function profileLabelForName(name: string): string {
  switch (name) {
    case DOVER_PROFILE_FIELDS.firstName:
      return "First Name";
    case DOVER_PROFILE_FIELDS.lastName:
      return "Last Name";
    case DOVER_PROFILE_FIELDS.email:
      return "Email";
    case DOVER_PROFILE_FIELDS.linkedinUrl:
      return "LinkedIn Profile URL";
    case DOVER_PROFILE_FIELDS.phoneNumber:
      return "Phone Number";
    case DOVER_PROFILE_FIELDS.resume:
      return "Resume";
    default:
      return name;
  }
}

/** Fill values keyed by Dover input `name` attribute. */
export function buildProfileValuesByName(profile: BotProfileDetail): Record<string, string> {
  const values: Record<string, string> = {};

  if (profile.firstName?.trim()) values[DOVER_PROFILE_FIELDS.firstName] = profile.firstName.trim();
  if (profile.lastName?.trim()) values[DOVER_PROFILE_FIELDS.lastName] = profile.lastName.trim();
  if (profile.email?.trim()) values[DOVER_PROFILE_FIELDS.email] = profile.email.trim();
  if (profile.phone?.trim()) values[DOVER_PROFILE_FIELDS.phoneNumber] = profile.phone.trim();

  const linkedin = profile.linkedinT?.trim();
  if (linkedin) values[DOVER_PROFILE_FIELDS.linkedinUrl] = linkedin;

  return values;
}
