import type { BotProfileDetail } from "../../types";

/** Freshteam control ids (e.g. applicant_lead_attributes[first_name]) → profile keys. */
const PROFILE_FIELD_IDS: Record<string, keyof BotProfileDetail> = {
  "applicant_lead_attributes[first_name]": "firstName",
  "applicant_lead_attributes[last_name]": "lastName",
  "applicant_lead_attributes[email]": "email",
  "applicant_lead_attributes[phone]": "phone",
  "applicant_lead_attributes[mobile]": "phone",
  "applicant_lead_attributes[profile_links][][url]": "linkedinT",
  "applicant_custom_field_attributes[cf_linkedin_profile]": "linkedinT",
};

export const FRESHTEAM_PHONE_FIELD_ID = "applicant_lead_attributes[phone]";
export const FRESHTEAM_MOBILE_FIELD_ID = "applicant_lead_attributes[mobile]";

/** Required cover letter file upload (`#uploadCoverLetter`). */
export const FRESHTEAM_COVER_LETTER_FIELD = "cover_letter";

/** Digits only (e.g. 3128009515). Strips formatting like (312) 800-9515. */
export function normalizePhoneNumber(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) return digits.slice(1);
  return digits;
}

export function isPhoneFieldId(id: string): boolean {
  return id === FRESHTEAM_PHONE_FIELD_ID || id === FRESHTEAM_MOBILE_FIELD_ID;
}

export function isProfileFieldId(id: string): boolean {
  return id in PROFILE_FIELD_IDS;
}

/** Fill values keyed by Freshteam control id. */
export function buildProfileValuesById(profile: BotProfileDetail): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [id, key] of Object.entries(PROFILE_FIELD_IDS)) {
    const raw = (profile[key] ?? "").toString().trim();
    if (!raw) continue;
    values[id] = key === "phone" ? normalizePhoneNumber(raw) : raw;
  }
  return values;
}
