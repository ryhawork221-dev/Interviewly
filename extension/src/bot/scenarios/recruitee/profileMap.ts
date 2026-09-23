import type { BotProfileDetail } from "../../types";

/** Recruitee `name` attribute keys for standard application fields. */
export const RECRUITEE_PROFILE_FIELDS = {
  resume: "candidate.cv",
  coverLetter: "candidate.coverLetterFile",
  name: "candidate.name",
  email: "candidate.email",
  phone: "candidate.phone",
} as const;

const PROFILE_INPUT_NAMES = new Set<string>([
  RECRUITEE_PROFILE_FIELDS.name,
  RECRUITEE_PROFILE_FIELDS.email,
  RECRUITEE_PROFILE_FIELDS.phone,
]);

export function isProfileInputName(name: string): boolean {
  return PROFILE_INPUT_NAMES.has(name);
}

export function profileLabelForName(name: string): string {
  switch (name) {
    case RECRUITEE_PROFILE_FIELDS.name:
      return "Full name";
    case RECRUITEE_PROFILE_FIELDS.email:
      return "Email address";
    case RECRUITEE_PROFILE_FIELDS.phone:
      return "Phone number";
    case RECRUITEE_PROFILE_FIELDS.resume:
      return "CV or resume";
    case RECRUITEE_PROFILE_FIELDS.coverLetter:
      return "Cover letter";
    default:
      return name;
  }
}

function formatFullName(profile: BotProfileDetail): string {
  const first = profile.firstName?.trim() ?? "";
  const last = profile.lastName?.trim() ?? "";
  if (first && last) return `${first} ${last}`;
  return first || last;
}

/**
 * PhoneInput defaults to US (`+1`). Prefer E.164 so the dial code + national
 * number land in the same tel input.
 */
export function formatPhoneE164(phone?: string): string {
  const raw = (phone ?? "").trim();
  if (!raw) return "";

  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";

  if (raw.startsWith("+")) return `+${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  if (digits.length === 10) return `+1${digits}`;
  return `+${digits}`;
}

/** Fill values keyed by Recruitee input `name` attribute. */
export function buildProfileValuesByName(profile: BotProfileDetail): Record<string, string> {
  const values: Record<string, string> = {};

  const name = formatFullName(profile);
  if (name) values[RECRUITEE_PROFILE_FIELDS.name] = name;
  if (profile.email?.trim()) values[RECRUITEE_PROFILE_FIELDS.email] = profile.email.trim();

  const phone = formatPhoneE164(profile.phone);
  if (phone) values[RECRUITEE_PROFILE_FIELDS.phone] = phone;

  return values;
}
