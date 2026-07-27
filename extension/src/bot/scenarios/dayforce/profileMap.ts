import type { BotProfileDetail } from "../../types";

/** Dayforce personal-info field keys (stable ids for fill/validate). */
export const DAYFORCE_FIELDS = {
  email: "email",
  confirmEmail: "confirmEmail",
  firstName: "firstName",
  lastName: "lastName",
  middleName: "middleName",
  linkedin: "linkedin",
  homePhone: "homePhone",
  mobilePhone: "mobilePhone",
  preferredContactMethod: "preferredContactMethod",
  country: "country",
  state: "state",
  address1: "address1",
  address2: "address2",
  city: "city",
  county: "county",
  postalCode: "postalCode",
  candidateSource: "candidateSource",
  candidateSourceDescription: "candidateSourceDescription",
  resume: "resume",
  coverLetter: "coverLetter",
} as const;

export type DayforceFieldId = (typeof DAYFORCE_FIELDS)[keyof typeof DAYFORCE_FIELDS];

export const DAYFORCE_COUNTRY = "United States of America";
export const DAYFORCE_PREFERRED_CONTACT = "Email";
export const DAYFORCE_CANDIDATE_SOURCE_PREFERENCES = [
  "Job Board",
  "Other",
  "Indeed",
] as const;
export const DAYFORCE_CANDIDATE_SOURCE_DETAILS = "Glassdoor";
export const DAYFORCE_PHONE_COUNTRY = "United States of America";

/** Combobox input element ids. */
export const DAYFORCE_COMBOBOX_IDS: Partial<Record<DayforceFieldId, string>> = {
  preferredContactMethod: "jobPostingApplication_personalInfo_preferredContactMethod",
  candidateSource: "jobPostingApplication_personalInfo_candidateSource",
  country: "jobPostingApplication_personalInfo_countryCode",
  state: "jobPostingApplication_personalInfo_stateCode",
};

/** Body-level ant-select dropdown class fragments. */
export const DAYFORCE_DROPDOWN_CLASSES: Partial<Record<DayforceFieldId, string>> = {
  preferredContactMethod: "personal-info-preferredcontactmethod-dropdownlist",
  candidateSource: "personal-info-candidatesource-dropdownlist",
  mobilePhone: "personal-info-mobile-phone-dropdownlist",
  homePhone: "personal-info-home-phone-dropdownlist",
};

/** `test-id` for text inputs. */
export const DAYFORCE_TEXT_TEST_IDS: Partial<Record<DayforceFieldId, string>> = {
  email: "personal-info-email-text-input",
  confirmEmail: "personal-info-confirmemail-text-input",
  firstName: "personal-info-firstname-text-input",
  lastName: "personal-info-lastname-text-input",
  middleName: "personal-info-middlename-text-input",
  linkedin: "personal-info-linkedin-text-input",
  homePhone: "personal-info-home-phone-text-input",
  mobilePhone: "personal-info-mobile-phone-text-input",
  address1: "personal-info-address1-text-input",
  address2: "personal-info-address2-text-input",
  city: "personal-info-city-text-input",
  county: "personal-info-county-text-input",
  postalCode: "personal-info-zippostalcode-text-input",
  candidateSourceDescription: "personal-info-candidatesourcedescription-text-input",
};

/** `test-id` for ant-select roots (or nearby wrappers). */
export const DAYFORCE_SELECT_TEST_IDS: Partial<Record<DayforceFieldId, string>> = {
  preferredContactMethod: "personal-info-preferredcontactmethod-dropdown",
  candidateSource: "personal-info-candidatesource-dropdown",
  homePhone: "personal-info-home-phone-dropdown",
  mobilePhone: "personal-info-mobile-phone-dropdown",
};

/** Input element ids used when `test-id` is absent (country / state). */
export const DAYFORCE_INPUT_IDS: Partial<Record<DayforceFieldId, string>> = {
  country: "jobPostingApplication_personalInfo_countryCode",
  state: "jobPostingApplication_personalInfo_stateCode",
};

const US_STATE_BY_ABBR: Record<string, string> = {
  AL: "Alabama",
  AK: "Alaska",
  AS: "American Samoa",
  AZ: "Arizona",
  AR: "Arkansas",
  CA: "California",
  CO: "Colorado",
  CT: "Connecticut",
  DE: "Delaware",
  DC: "District Of Columbia",
  FL: "Florida",
  GA: "Georgia",
  GU: "Guam",
  HI: "Hawaii",
  ID: "Idaho",
  IL: "Illinois",
  IN: "Indiana",
  IA: "Iowa",
  KS: "Kansas",
  KY: "Kentucky",
  LA: "Louisiana",
  ME: "Maine",
  MD: "Maryland",
  MA: "Massachusetts",
  MI: "Michigan",
  MN: "Minnesota",
  MS: "Mississippi",
  MO: "Missouri",
  MT: "Montana",
  NE: "Nebraska",
  NV: "Nevada",
  NH: "New Hampshire",
  NJ: "New Jersey",
  NM: "New Mexico",
  NY: "New York",
  NC: "North Carolina",
  ND: "North Dakota",
  MP: "Northern Mariana Islands",
  OH: "Ohio",
  OK: "Oklahoma",
  OR: "Oregon",
  PA: "Pennsylvania",
  PR: "Puerto Rico",
  RI: "Rhode Island",
  SC: "South Carolina",
  SD: "South Dakota",
  TN: "Tennessee",
  TX: "Texas",
  UT: "Utah",
  VT: "Vermont",
  VI: "Virgin Islands",
  VA: "Virginia",
  WA: "Washington",
  WV: "West Virginia",
  WI: "Wisconsin",
  WY: "Wyoming",
};

/** Resolve profile state (abbr or full name) to Dayforce option title. */
export function resolveStateOptionLabel(state?: string): string {
  const raw = (state ?? "").trim();
  if (!raw) return "";
  const upper = raw.toUpperCase();
  if (US_STATE_BY_ABBR[upper]) return US_STATE_BY_ABBR[upper];

  const normalized = raw.toLowerCase().replace(/\s+/g, " ");
  for (const name of Object.values(US_STATE_BY_ABBR)) {
    if (name.toLowerCase() === normalized) return name;
  }
  return raw;
}

/** True when a work-history city is remote/WFH (not a real place). */
export function isRemoteLikeCity(city?: string): boolean {
  const raw = (city ?? "").trim();
  if (!raw) return false;
  return /^(remote|hybrid|wfh|work\s*from\s*home|n\/?a|none|worldwide|anywhere)$/i.test(raw);
}

/** Parse "City, ST" / "City, State, Country" resume location strings. */
export function parseWorkHistoryLocationParts(location?: string): {
  city?: string;
  state?: string;
} {
  const raw = (location ?? "").trim();
  if (!raw) return {};
  const parts = raw.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return {};
  if (parts.length === 1) return { city: parts[0] };
  return { city: parts[0], state: parts[1] };
}

/**
 * Work-history city/state for Dayforce.
 * When the experience has no real location (empty or remote-only), use the
 * profile address — not another job's location that Dayforce may have copied.
 */
export function resolveWorkHistoryLocation(
  expLocation: string | undefined,
  profile: Pick<BotProfileDetail, "city" | "state">
): { city?: string; state?: string; fromProfile: boolean } {
  const parts = parseWorkHistoryLocationParts(expLocation);
  const city = (parts.city ?? "").trim();
  const state = (parts.state ?? "").trim();
  const usable = Boolean(city && !isRemoteLikeCity(city));

  if (usable) {
    return { city, state: state || undefined, fromProfile: false };
  }

  const profileCity = profile.city?.trim() || undefined;
  const profileState = profile.state?.trim() || undefined;
  return { city: profileCity, state: profileState, fromProfile: true };
}

/** National phone digits (US +1). */
export function formatPhoneNational(phone?: string): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) return digits.slice(1);
  return digits;
}

export function profileLabelForField(id: DayforceFieldId): string {
  switch (id) {
    case DAYFORCE_FIELDS.email:
      return "Email Address";
    case DAYFORCE_FIELDS.confirmEmail:
      return "Confirm Email Address";
    case DAYFORCE_FIELDS.firstName:
      return "First Name";
    case DAYFORCE_FIELDS.lastName:
      return "Last Name";
    case DAYFORCE_FIELDS.middleName:
      return "Middle Name";
    case DAYFORCE_FIELDS.linkedin:
      return "LinkedIn Profile";
    case DAYFORCE_FIELDS.homePhone:
      return "Home Phone Number";
    case DAYFORCE_FIELDS.mobilePhone:
      return "Mobile Phone Number";
    case DAYFORCE_FIELDS.preferredContactMethod:
      return "Preferred Contact Method";
    case DAYFORCE_FIELDS.country:
      return "Country";
    case DAYFORCE_FIELDS.state:
      return "State/Province";
    case DAYFORCE_FIELDS.address1:
      return "Address Line 1";
    case DAYFORCE_FIELDS.address2:
      return "Address Line 2";
    case DAYFORCE_FIELDS.city:
      return "City";
    case DAYFORCE_FIELDS.county:
      return "County";
    case DAYFORCE_FIELDS.postalCode:
      return "Zip / Postal Code";
    case DAYFORCE_FIELDS.candidateSource:
      return "How did you hear about this job?";
    case DAYFORCE_FIELDS.candidateSourceDescription:
      return "Additional Details";
    case DAYFORCE_FIELDS.resume:
      return "Resume";
    case DAYFORCE_FIELDS.coverLetter:
      return "Cover Letter";
    default:
      return id;
  }
}

/** Desired text values for Dayforce candidate-info fields. */
export function buildCandidateInfoValues(profile: BotProfileDetail): Record<string, string> {
  const values: Record<string, string> = {};
  const email = profile.email?.trim() ?? "";
  const phone = formatPhoneNational(profile.phone);

  if (email) {
    values[DAYFORCE_FIELDS.email] = email;
    values[DAYFORCE_FIELDS.confirmEmail] = email;
  }
  if (profile.firstName?.trim()) values[DAYFORCE_FIELDS.firstName] = profile.firstName.trim();
  if (profile.lastName?.trim()) values[DAYFORCE_FIELDS.lastName] = profile.lastName.trim();

  const linkedin = profile.linkedin?.trim() || profile.link?.trim();
  if (linkedin) values[DAYFORCE_FIELDS.linkedin] = linkedin;

  if (phone) {
    values[DAYFORCE_FIELDS.mobilePhone] = phone;
    values[DAYFORCE_FIELDS.homePhone] = phone;
  }

  values[DAYFORCE_FIELDS.preferredContactMethod] = DAYFORCE_PREFERRED_CONTACT;
  values[DAYFORCE_FIELDS.country] = DAYFORCE_COUNTRY;

  const state = resolveStateOptionLabel(profile.state);
  if (state) values[DAYFORCE_FIELDS.state] = state;

  if (profile.addressLine1?.trim()) {
    values[DAYFORCE_FIELDS.address1] = profile.addressLine1.trim();
  }
  if (profile.city?.trim()) values[DAYFORCE_FIELDS.city] = profile.city.trim();
  if (profile.county?.trim()) values[DAYFORCE_FIELDS.county] = profile.county.trim();
  if (profile.zipCode?.trim()) values[DAYFORCE_FIELDS.postalCode] = profile.zipCode.trim();

  values[DAYFORCE_FIELDS.candidateSourceDescription] = DAYFORCE_CANDIDATE_SOURCE_DETAILS;

  return values;
}

/** Normalize resume dates to YYYY-MM-DD for `input[type=date]`. */
export function toIsoDate(dateStr?: string): string {
  const s = (dateStr ?? "").trim();
  if (!s) return "";
  if (/present|current|now/i.test(s)) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  const mmYYYY = s.match(/^(\d{1,2})\/(\d{4})$/);
  if (mmYYYY) return `${mmYYYY[2]}-${mmYYYY[1].padStart(2, "0")}-01`;

  const yyyyMm = s.match(/^(\d{4})-(\d{1,2})$/);
  if (yyyyMm) return `${yyyyMm[1]}-${yyyyMm[2].padStart(2, "0")}-01`;

  const yyyy = s.match(/^(\d{4})$/);
  if (yyyy) return `${yyyy[1]}-01-01`;

  const monthName = s.match(/^([A-Za-z]+)\s+(\d{4})$/);
  if (monthName) {
    const months = [
      "january",
      "february",
      "march",
      "april",
      "may",
      "june",
      "july",
      "august",
      "september",
      "october",
      "november",
      "december",
    ];
    const idx = months.findIndex((m) => m.startsWith(monthName[1].toLowerCase().slice(0, 3)));
    if (idx >= 0) return `${monthName[2]}-${String(idx + 1).padStart(2, "0")}-01`;
  }

  return "";
}

export function isCurrentRole(endDate?: string): boolean {
  const value = (endDate ?? "").trim();
  if (!value) return true;
  if (/present|current|now/i.test(value)) return true;
  return toIsoDate(value) === "";
}

/** EEO template picks — prefer preferred text, else last option. */
export function pickRaceOption(options: string[]): string {
  return options.find((o) => /\bwhite\b/i.test(o)) ?? options[options.length - 1] ?? "";
}

export function pickGenderOption(options: string[]): string {
  const male = options.find((o) => /\bmale\b/i.test(o) && !/\bfemale\b/i.test(o));
  if (male) return male;
  const man = options.find((o) => {
    const ol = o.trim().toLowerCase();
    return (ol === "man" || /\bman\b/.test(ol)) && !ol.includes("woman");
  });
  return man ?? options[options.length - 1] ?? "";
}
