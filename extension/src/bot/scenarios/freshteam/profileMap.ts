import type { BotProfileDetail } from "../../types";

/** Freshteam control ids (e.g. applicant_lead_attributes[first_name]) → profile keys. */
const PROFILE_FIELD_IDS: Record<string, keyof BotProfileDetail> = {
  "applicant_lead_attributes[first_name]": "firstName",
  "applicant_lead_attributes[last_name]": "lastName",
  "applicant_lead_attributes[email]": "email",
  "applicant_lead_attributes[phone]": "phone",
  "applicant_lead_attributes[profile_links][][url]": "linkedin",
};

export function isProfileFieldId(id: string): boolean {
  return id in PROFILE_FIELD_IDS;
}

/** Fill values keyed by Freshteam control id. */
export function buildProfileValuesById(profile: BotProfileDetail): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [id, key] of Object.entries(PROFILE_FIELD_IDS)) {
    const value = (profile[key] ?? "").toString().trim();
    if (value) values[id] = value;
  }
  return values;
}
