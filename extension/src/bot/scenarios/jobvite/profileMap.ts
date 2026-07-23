import type { BotProfileDetail } from "../../types";

/** Jobvite autocomplete → profile field keys. */
export const JOBVITE_AUTOCOMPLETE = {
  firstName: "given-name",
  lastName: "family-name",
  email: "email",
  phone: "tel",
  address: "address-line1",
  city: "address-level2",
  state: "address-level1",
  country: "country-name",
  zip: "postal-code",
} as const;

export const JOBVITE_RESUME_FIELD_ID = "resume";

const PROFILE_AUTOCOMPLETES = new Set<string>(Object.values(JOBVITE_AUTOCOMPLETE));

export function isProfileAutocomplete(autocomplete: string | null | undefined): boolean {
  return Boolean(autocomplete && PROFILE_AUTOCOMPLETES.has(autocomplete));
}

export function profileValueForAutocomplete(
  autocomplete: string,
  profile: BotProfileDetail
): string {
  switch (autocomplete) {
    case JOBVITE_AUTOCOMPLETE.firstName:
      return profile.firstName?.trim() ?? "";
    case JOBVITE_AUTOCOMPLETE.lastName:
      return profile.lastName?.trim() ?? "";
    case JOBVITE_AUTOCOMPLETE.email:
      return profile.email?.trim() ?? "";
    case JOBVITE_AUTOCOMPLETE.phone:
      return profile.phone?.trim() ?? "";
    case JOBVITE_AUTOCOMPLETE.address:
      return profile.addressLine1?.trim() ?? "";
    case JOBVITE_AUTOCOMPLETE.city:
      return profile.city?.trim() ?? "";
    case JOBVITE_AUTOCOMPLETE.state:
      return profile.state?.trim() ?? "";
    case JOBVITE_AUTOCOMPLETE.country:
      return "United States";
    case JOBVITE_AUTOCOMPLETE.zip:
      return profile.zipCode?.trim() ?? "";
    default:
      return "";
  }
}

/** Labels that are filled locally (EEO / agree checkboxes), not via ChatGPT. */
export function isLocalQuestionLabel(label: string): boolean {
  const n = label.trim().toLowerCase();
  if (/^gender\b/.test(n)) return true;
  if (/^ethnicity\b|^race\b|hispanic|latino/.test(n)) return true;
  if (/what race/.test(n)) return true;
  if (/veteran/.test(n)) return true;
  if (/disability/.test(n)) return true;
  if (
    /^i agree\b|^i acknowledge\b|^i certify\b|nda|terms and conditions|privacy policy/.test(n)
  ) {
    return true;
  }
  return false;
}

/** Local answers for EEO / agree fields (personal-info or questions step). */
export function localAnswerForJobviteField(field: {
  label: string;
  type: string;
  options?: string[];
}): string | string[] | null {
  const label = field.label.toLowerCase();
  const options = field.options ?? [];

  if (/^gender\b/.test(label)) return pickGenderOption(options);
  if (/hispanic|latino/.test(label) && !/^race\b/.test(label)) {
    return pickHispanicOption(options);
  }
  if (/^race\b|race\/ethnicity|what race/.test(label)) return pickRaceOption(options);
  if (/veteran/.test(label)) return pickVeteranOption(options);
  if (/disability/.test(label)) return pickDisabilityOption(options);
  if (/^i agree\b|^i acknowledge\b|^i certify\b|nda|terms/.test(label)) return "Yes";
  if (field.type === "checkbox" && isLocalQuestionLabel(field.label)) return "Yes";
  return null;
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

export function pickRaceOption(options: string[]): string {
  return options.find((o) => /\bwhite\b/i.test(o)) ?? options[options.length - 1] ?? "";
}

/** Hispanic/Latino: prefer No, else last option (e.g. Decline to Self Identify). */
export function pickHispanicOption(options: string[]): string {
  const no = options.find((o) => {
    const n = o.trim().toLowerCase();
    return n === "no" || /^no\b/.test(n);
  });
  return no ?? options[options.length - 1] ?? "";
}

export function pickVeteranOption(options: string[]): string {
  return (
    options.find((o) => /not a veteran/i.test(o)) ??
    options.find((o) => /not a protected veteran/i.test(o)) ??
    options.find((o) => /i am not a protected veteran/i.test(o)) ??
    options.find((o) => /decline/i.test(o)) ??
    options[options.length - 1] ??
    ""
  );
}

export function pickDisabilityOption(options: string[]): string {
  return (
    options.find((o) => /do not have a disability|don'?t have (a )?disability/i.test(o)) ??
    options.find((o) => /no,? i do not have/i.test(o)) ??
    options.find((o) => /^no\b/i.test(o) && !/yes/i.test(o)) ??
    options[options.length - 1] ??
    ""
  );
}

export function formatFullName(profile: BotProfileDetail): string {
  const first = profile.firstName?.trim() ?? "";
  const last = profile.lastName?.trim() ?? "";
  if (first && last) return `${first} ${last}`;
  return first || last;
}

/** Ethnicity: leave Hispanic unchecked (not Hispanic). */
export function shouldCheckEthnicityOption(_optionLabel: string): boolean {
  return false;
}
