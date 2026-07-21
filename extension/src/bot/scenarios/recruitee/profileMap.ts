import type { BotProfileDetail } from "../../types";

/** Recruitee `name` attribute keys for standard application fields. */
export const RECRUITEE_PROFILE_FIELDS = {
  resume: "candidate.cv",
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

function formatLocation(profile: BotProfileDetail): string {
  const city = profile.city?.trim() ?? "";
  const state = profile.state?.trim() ?? "";
  if (city && state) return `${city}, ${state}`;
  return city || state || profile.addressLine1?.trim() || "";
}

/**
 * Local answers that should not go to ChatGPT (location / region from profile).
 */
export function templateAnswerForQuestion(
  field: { label: string; type: string; options?: string[] },
  profile: BotProfileDetail
): string | string[] | null {
  const label = field.label;
  const options = field.options ?? [];

  if (
    field.type === "text" &&
    /where do you live|work from|current location|based in|where are you (located|based)/i.test(
      label
    )
  ) {
    const location = formatLocation(profile);
    return location || null;
  }

  if (
    (field.type === "multiselect" || field.type === "checkbox") &&
    options.length > 0 &&
    /hiring from|which are you in|us,? canada|latam|united states/i.test(label)
  ) {
    const us =
      options.find((o) => /^united states$/i.test(o.trim())) ??
      options.find((o) => /\bunited states\b/i.test(o));
    if (us) return [us];
  }

  return null;
}
