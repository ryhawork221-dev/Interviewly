import type { BotProfileDetail } from "../../types";

/** TrinetHire control ids we fill from profile data (not ChatGPT). */
export const TRINETHIRE_PROFILE_FIELDS = {
  firstName: "applicant_first_name",
  lastName: "applicant_last_name",
  email: "applicant_email",
  address: "applicant_address",
  city: "applicant_city",
  state: "applicant_state",
  postal: "applicant_postal",
  phone: "applicant_phone",
  resume: "applicant_resumes_resume",
} as const;

const PROFILE_INPUT_IDS = new Set<string>([
  TRINETHIRE_PROFILE_FIELDS.firstName,
  TRINETHIRE_PROFILE_FIELDS.lastName,
  TRINETHIRE_PROFILE_FIELDS.email,
  TRINETHIRE_PROFILE_FIELDS.address,
  TRINETHIRE_PROFILE_FIELDS.city,
  TRINETHIRE_PROFILE_FIELDS.state,
  TRINETHIRE_PROFILE_FIELDS.postal,
  TRINETHIRE_PROFILE_FIELDS.phone,
]);

export function isProfileFieldId(id: string): boolean {
  return PROFILE_INPUT_IDS.has(id) || id === TRINETHIRE_PROFILE_FIELDS.resume;
}

export function profileLabelForId(id: string): string {
  switch (id) {
    case TRINETHIRE_PROFILE_FIELDS.firstName:
      return "First name";
    case TRINETHIRE_PROFILE_FIELDS.lastName:
      return "Last name";
    case TRINETHIRE_PROFILE_FIELDS.email:
      return "Email address";
    case TRINETHIRE_PROFILE_FIELDS.address:
      return "Location";
    case TRINETHIRE_PROFILE_FIELDS.city:
      return "City";
    case TRINETHIRE_PROFILE_FIELDS.state:
      return "State";
    case TRINETHIRE_PROFILE_FIELDS.postal:
      return "Postal";
    case TRINETHIRE_PROFILE_FIELDS.phone:
      return "Phone number";
    case TRINETHIRE_PROFILE_FIELDS.resume:
      return "Resume";
    default:
      return id;
  }
}

/** Fill values keyed by TrinetHire input id. */
export function buildProfileFormValues(profile: BotProfileDetail): Record<string, string> {
  const values: Record<string, string> = {};
  const pick = (v?: string | null) => v?.trim() ?? "";

  const first = pick(profile.firstName);
  if (first) values[TRINETHIRE_PROFILE_FIELDS.firstName] = first;

  const last = pick(profile.lastName);
  if (last) values[TRINETHIRE_PROFILE_FIELDS.lastName] = last;

  const email = pick(profile.email);
  if (email) values[TRINETHIRE_PROFILE_FIELDS.email] = email;

  const address = pick(profile.addressLine1);
  if (address) values[TRINETHIRE_PROFILE_FIELDS.address] = address;

  const city = pick(profile.city);
  if (city) values[TRINETHIRE_PROFILE_FIELDS.city] = city;

  const state = pick(profile.state);
  if (state) values[TRINETHIRE_PROFILE_FIELDS.state] = state;

  const postal = pick(profile.zipCode);
  if (postal) values[TRINETHIRE_PROFILE_FIELDS.postal] = postal;

  const phone = pick(profile.phone);
  if (phone) values[TRINETHIRE_PROFILE_FIELDS.phone] = phone;

  return values;
}

/** EEO radio picks — prefer preferred text, else last option. */
export function pickGenderOption(options: string[]): string {
  const male = options.find((o) => /\bmale\b/i.test(o) && !/\bfemale\b/i.test(o));
  if (male) return male;
  const man = options.find((o) => {
    const ol = o.trim().toLowerCase();
    return (ol === "man" || /\bman\b/.test(ol)) && !ol.includes("woman");
  });
  return man ?? options[options.length - 1] ?? "";
}

export function pickEthnicityOption(options: string[]): string {
  return options.find((o) => /\bwhite\b/i.test(o)) ?? options[options.length - 1] ?? "";
}

export function pickVeteranOption(options: string[]): string {
  return (
    options.find((o) => /not a protected veteran/i.test(o)) ??
    options.find((o) => /not a veteran/i.test(o)) ??
    options[options.length - 1] ??
    ""
  );
}

export function pickDisabilityOption(options: string[]): string {
  return (
    options.find((o) => /don.?t have a disability/i.test(o)) ??
    options.find((o) => /do not have a disability/i.test(o)) ??
    options[options.length - 1] ??
    ""
  );
}
