import type { BotProfileDetail } from "../../types";

/** Gusto `name` attribute keys for standard application fields. */
export const GUSTO_PROFILE_FIELDS = {
  resume: "job_applicant[resume]",
  coverLetter: "job_applicant[cover_letter]",
  firstName: "job_applicant[first_name]",
  middleName: "job_applicant[middle_name]",
  lastName: "job_applicant[last_name]",
  email: "job_applicant[email]",
  phone: "job_applicant[phone]",
  additionalInformation: "job_applicant[additional_information]",
} as const;

const PROFILE_INPUT_NAMES = new Set<string>([
  GUSTO_PROFILE_FIELDS.firstName,
  GUSTO_PROFILE_FIELDS.middleName,
  GUSTO_PROFILE_FIELDS.lastName,
  GUSTO_PROFILE_FIELDS.email,
  GUSTO_PROFILE_FIELDS.phone,
]);

export function isProfileInputName(name: string): boolean {
  return PROFILE_INPUT_NAMES.has(name);
}

export function profileLabelForName(name: string): string {
  switch (name) {
    case GUSTO_PROFILE_FIELDS.firstName:
      return "First name";
    case GUSTO_PROFILE_FIELDS.middleName:
      return "Middle name";
    case GUSTO_PROFILE_FIELDS.lastName:
      return "Last name";
    case GUSTO_PROFILE_FIELDS.email:
      return "Email";
    case GUSTO_PROFILE_FIELDS.phone:
      return "Phone";
    case GUSTO_PROFILE_FIELDS.resume:
      return "Resume";
    case GUSTO_PROFILE_FIELDS.coverLetter:
      return "Cover letter";
    case GUSTO_PROFILE_FIELDS.additionalInformation:
      return "Additional information";
    default:
      return name;
  }
}

/** Fill values keyed by Gusto input `name` attribute. */
export function buildProfileValuesByName(profile: BotProfileDetail): Record<string, string> {
  const values: Record<string, string> = {};

  if (profile.firstName?.trim()) {
    values[GUSTO_PROFILE_FIELDS.firstName] = profile.firstName.trim();
  }
  if (profile.lastName?.trim()) {
    values[GUSTO_PROFILE_FIELDS.lastName] = profile.lastName.trim();
  }
  if (profile.email?.trim()) {
    values[GUSTO_PROFILE_FIELDS.email] = profile.email.trim();
  }
  if (profile.phone?.trim()) {
    values[GUSTO_PROFILE_FIELDS.phone] = profile.phone.trim();
  }

  return values;
}

/**
 * Local answers that should not go to ChatGPT (work-auth Yes/No, etc.).
 */
export function templateAnswerForQuestion(
  field: { label: string; type: string; options?: string[] },
  _profile: BotProfileDetail
): string | string[] | null {
  const label = field.label;
  const options = field.options ?? [];

  if (
    field.type === "radio" &&
    options.length > 0 &&
    /authorized to work|legally (authorized|eligible) to work|work authorization/i.test(label)
  ) {
    const yes = options.find((o) => /^yes$/i.test(o.trim()));
    if (yes) return yes;
  }

  return null;
}
