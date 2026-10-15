import type {
  BotApplicationResume,
  BotEducationItem,
  BotExperienceItem,
  BotProfileDetail,
} from "../../types";

/** SmartRecruiters `data-test` keys for standard application fields. */
export const SMARTRECRUITERS_PROFILE_FIELDS = {
  firstName: "personal-info-first-name-input",
  lastName: "personal-info-last-name-input",
  email: "personal-info-email-input",
  emailConfirm: "personal-info-email-confirm-input",
  city: "location-autocomplete",
  phone: "personal-info-phone",
  resume: "resume-upload",
  linkedin: "web-profiles-linkedin",
  facebook: "web-profiles-facebook",
  twitter: "web-profiles-twitter",
  website: "web-profiles-website",
} as const;

export const SMARTRECRUITERS_SECTION_FIELDS = {
  experience: "experience-section",
  education: "education-section",
} as const;

export const SMARTRECRUITERS_CONSENT_FIELDS = {
  consent: "consent-box",
} as const;

/** Default country for manual Country/Region location fields. */
export const SMARTRECRUITERS_PROFILE_COUNTRY = "United States";

const PROFILE_FIELD_IDS = new Set<string>([
  SMARTRECRUITERS_PROFILE_FIELDS.firstName,
  SMARTRECRUITERS_PROFILE_FIELDS.lastName,
  SMARTRECRUITERS_PROFILE_FIELDS.email,
  SMARTRECRUITERS_PROFILE_FIELDS.emailConfirm,
  SMARTRECRUITERS_PROFILE_FIELDS.city,
  SMARTRECRUITERS_PROFILE_FIELDS.phone,
  SMARTRECRUITERS_PROFILE_FIELDS.resume,
  SMARTRECRUITERS_PROFILE_FIELDS.linkedin,
  SMARTRECRUITERS_PROFILE_FIELDS.facebook,
  SMARTRECRUITERS_PROFILE_FIELDS.twitter,
  SMARTRECRUITERS_PROFILE_FIELDS.website,
]);

const SECTION_FIELD_IDS = new Set<string>([
  SMARTRECRUITERS_SECTION_FIELDS.experience,
  SMARTRECRUITERS_SECTION_FIELDS.education,
]);

export function isConsentFieldId(id: string): boolean {
  return id === SMARTRECRUITERS_CONSENT_FIELDS.consent;
}

export function isProfileFieldId(id: string): boolean {
  return PROFILE_FIELD_IDS.has(id);
}

export function isSectionFieldId(id: string): boolean {
  return SECTION_FIELD_IDS.has(id);
}

/** Normalize profile date strings to YYYY-MM-DD for SmartRecruiters date inputs. */
export function toIsoDate(dateStr?: string): string {
  const s = (dateStr ?? "").trim();
  if (!s) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  const mmYYYY = s.match(/^(\d{1,2})\/(\d{4})$/);
  if (mmYYYY) {
    return `${mmYYYY[2]}-${mmYYYY[1].padStart(2, "0")}-01`;
  }

  const yyyyMm = s.match(/^(\d{4})-(\d{1,2})$/);
  if (yyyyMm) {
    return `${yyyyMm[1]}-${yyyyMm[2].padStart(2, "0")}-01`;
  }

  const yyyy = s.match(/^(\d{4})$/);
  if (yyyy) return `${yyyy[1]}-01-01`;

  return s;
}

function isExactDateFormat(dateStr: string): boolean {
  const s = dateStr.trim();
  if (!s) return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return true;
  if (/^\d{1,2}\/\d{4}$/.test(s)) return true;
  if (/^\d{4}-\d{1,2}$/.test(s)) return true;
  if (/^\d{4}$/.test(s)) return true;
  return false;
}

/** True when the role is ongoing — empty, "Present", or not a parseable end date. */
export function isCurrentRole(endDate?: string): boolean {
  const value = (endDate ?? "").trim();
  if (!value) return true;
  if (/present|current|now/i.test(value)) return true;
  return !isExactDateFormat(value);
}

export function primaryExperience(resume: BotApplicationResume): BotExperienceItem | null {
  const items = resume.experience ?? [];
  return items.find((item) => item.title?.trim() || item.company?.trim()) ?? null;
}

export function primaryEducation(resume: BotApplicationResume): BotEducationItem | null {
  const items = resume.education ?? [];
  return items.find((item) => item.school?.trim() || item.degree?.trim()) ?? null;
}

function formatCity(profile: BotProfileDetail): string {
  const city = profile.city?.trim() ?? "";
  const state = profile.state?.trim() ?? "";
  if (city && state) return `${city}, ${state}`;
  return city || state || profile.addressLine1?.trim() || "";
}

/** National phone digits. SmartRecruiters country defaults vary; US (+1) is selected in fillPhone. */
export function formatPhoneNational(phone?: string): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) return digits.slice(1);
  return digits;
}

export function profileFieldLabel(id: string): string {
  switch (id) {
    case SMARTRECRUITERS_PROFILE_FIELDS.firstName:
      return "First name";
    case SMARTRECRUITERS_PROFILE_FIELDS.lastName:
      return "Last name";
    case SMARTRECRUITERS_PROFILE_FIELDS.email:
      return "Email";
    case SMARTRECRUITERS_PROFILE_FIELDS.emailConfirm:
      return "Confirm your email";
    case SMARTRECRUITERS_PROFILE_FIELDS.city:
      return "City";
    case SMARTRECRUITERS_PROFILE_FIELDS.phone:
      return "Phone number";
    case SMARTRECRUITERS_PROFILE_FIELDS.resume:
      return "Resume";
    case SMARTRECRUITERS_PROFILE_FIELDS.linkedin:
      return "LinkedIn";
    case SMARTRECRUITERS_PROFILE_FIELDS.facebook:
      return "Facebook";
    case SMARTRECRUITERS_PROFILE_FIELDS.twitter:
      return "X (fka Twitter)";
    case SMARTRECRUITERS_PROFILE_FIELDS.website:
      return "Website";
    case SMARTRECRUITERS_SECTION_FIELDS.experience:
      return "Experience";
    case SMARTRECRUITERS_SECTION_FIELDS.education:
      return "Education";
    default:
      return id;
  }
}

/** Fill values keyed by SmartRecruiters field `data-test` id. */
export function buildProfileValuesById(profile: BotProfileDetail): Record<string, string> {
  const values: Record<string, string> = {};

  if (profile.firstName?.trim()) {
    values[SMARTRECRUITERS_PROFILE_FIELDS.firstName] = profile.firstName.trim();
  }
  if (profile.lastName?.trim()) {
    values[SMARTRECRUITERS_PROFILE_FIELDS.lastName] = profile.lastName.trim();
  }
  if (profile.email?.trim()) {
    values[SMARTRECRUITERS_PROFILE_FIELDS.email] = profile.email.trim();
    values[SMARTRECRUITERS_PROFILE_FIELDS.emailConfirm] = profile.email.trim();
  }

  const phone = formatPhoneNational(profile.phone);
  if (phone) values[SMARTRECRUITERS_PROFILE_FIELDS.phone] = phone;

  const city = formatCity(profile);
  if (city) values[SMARTRECRUITERS_PROFILE_FIELDS.city] = city;

  const linkedin = profile.linkedinT?.trim();
  if (linkedin) values[SMARTRECRUITERS_PROFILE_FIELDS.linkedin] = linkedin;

  const website = profile.website?.trim() || profile.github?.trim();
  if (website) values[SMARTRECRUITERS_PROFILE_FIELDS.website] = website;

  return values;
}

export type ProfileScreeningKind = "gender" | "race" | "hispanic" | "veteran" | "disability";

/** Default profile values for gender / race EEO autocompletes. */
export function buildQuestionValuesByLabel(): Record<string, string> {
  return {
    Gender: "Male",
    Ethnicity: "White",
  };
}

function normalizeScreeningLabel(label: string): string {
  return label
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** True when option labels are an EEO gender list (Male/Female/nonbinary), not Yes/No. */
function optionsLookLikeGender(options: string[]): boolean {
  return options.some((option) =>
    /\b(male|female|man|woman|non-?binary|genderqueer|agender|bigender|genderfluid)\b/i.test(option)
  );
}

/** Classify diversity/EEO selects from their option labels (generic boilerplate labels). */
export function profileQuestionKindFromOptions(options: string[]): ProfileScreeningKind | null {
  if (options.length === 0) return null;

  const normalized = options.map((option) => option.trim().toLowerCase());
  const hasMale = normalized.some((option) => /\bmale\b/.test(option));
  const hasFemale = normalized.some((option) => /\bfemale\b/.test(option));
  if (hasMale && hasFemale) return "gender";

  const raceMarkers =
    /american indian|alaska native|\basian\b|black|african american|hispanic|latino|pacific islander|two or more|\bwhite\b|native hawaiian/;
  if (normalized.filter((option) => raceMarkers.test(option)).length >= 3) {
    return "race";
  }

  return null;
}

/** Consent-style select with Agree / Do Not Agree — auto-answer locally, not via ChatGPT. */
export function isAutoAgreeQuestion(options: string[]): boolean {
  if (options.length !== 2) return false;
  const normalized = options.map((option) => option.trim().toLowerCase());
  return (
    normalized.some((option) => option === "agree") &&
    normalized.some((option) => /do not agree|disagree/.test(option))
  );
}

/** Classify a screening question as a profile-backed EEO field, if applicable. */
export function profileQuestionKind(
  label: string,
  questionType?: string,
  options: string[] = [],
  diversity = false
): ProfileScreeningKind | null {
  if (questionType === "eeo" || questionType === "checkbox") return null;

  if (diversity) {
    const fromOptions = profileQuestionKindFromOptions(options);
    if (fromOptions) return fromOptions;
  }

  const normalized = normalizeScreeningLabel(label);
  if (!normalized) return null;

  // "gender pronouns" must not be treated as the EEO gender field (Male/Female).
  if (/\bpronoun/.test(normalized)) return null;
  // Yes/No prompts can mention "gender" (e.g. LGBTQIA+) without being the EEO gender select.
  if (/\b(gender|sex)\b/.test(normalized)) {
    if (options.length > 0 && !optionsLookLikeGender(options)) return null;
    return "gender";
  }
  if (/hispanic or latino/.test(normalized)) return "hispanic";
  if (/\b(ethnic|race)\b/.test(normalized)) return "race";
  if (/veteran/.test(normalized)) return "veteran";
  if (/disabilit/.test(normalized)) return "disability";

  return null;
}

export function isProfileQuestionLabel(
  label: string,
  questionType?: string,
  options: string[] = [],
  diversity = false
): boolean {
  if (questionType === "eeo") return true;
  return profileQuestionKind(label, questionType, options, diversity) != null;
}

/** Pick the option label to select for a profile-backed screening question. */
export function pickProfileOptionLabel(
  options: string[],
  kind: ProfileScreeningKind
): string {
  if (options.length === 0) return "";
  const last = options[options.length - 1];

  switch (kind) {
    case "gender":
      return options.find((o) => /\b(male|man)\b/i.test(o)) ?? last;
    case "race":
      return options.find((o) => /\bwhite\b/i.test(o)) ?? last;
    case "hispanic":
      return options.find((o) => /\bno\b/i.test(o)) ?? last;
    case "veteran":
      return (
        options.find((o) => /not a (?:protected )?veteran/i.test(o)) ??
        options.find((o) => /i am not|i'?m not|choose not to self|do not wish|decline|prefer not/i.test(o)) ??
        options.find((o) => /\bno\b/i.test(o)) ??
        last
      );
    case "disability":
      return (
        options.find((o) => /don'?t have|do not have/i.test(o)) ??
        options.find((o) => /\bno\b/i.test(o)) ??
        last
      );
  }
}

export function profileEeoGenderValue(): string {
  return buildQuestionValuesByLabel().Gender ?? "Male";
}

export function profileEeoRaceValue(): string {
  return buildQuestionValuesByLabel().Ethnicity ?? "White";
}

/**
 * Yes/No choices are often bilingual ("Non/No", "Oui/Yes"). A part is "no"
 * when it is exactly No or the French Non, not a longer word like "Not".
 */
function optionMeansNo(label: string): boolean {
  const parts = label
    .split(/[/|]/)
    .map((part) => part.trim())
    .filter(Boolean);
  const candidates = parts.length > 0 ? parts : [label.trim()];
  return candidates.some((part) => /^(?:no|non)\b/i.test(part));
}

/** True when a selected option label matches the profile default for that field kind. */
export function profileOptionLabelMatchesKind(
  label: string,
  kind: ProfileScreeningKind
): boolean {
  const text = label.replace(/\s+/g, " ").trim();
  if (!text) return false;

  switch (kind) {
    case "gender":
      return /\b(male|man)\b/i.test(text);
    case "race":
      return /\bwhite\b/i.test(text);
    case "hispanic":
      return optionMeansNo(text);
    case "veteran":
      return (
        /not a (?:protected )?veteran/i.test(text) ||
        /i am not|i'?m not a|choose not to self|do not wish|decline|prefer not/i.test(text) ||
        optionMeansNo(text)
      );
    case "disability":
      return /don'?t have|do not have/i.test(text) || optionMeansNo(text);
  }
}
