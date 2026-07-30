import type {
  BotApplicationResume,
  BotEducationItem,
  BotExperienceItem,
  BotProfileDetail,
} from "../../types";

/** Recruiterflow `name` attribute keys for standard application fields. */
export const RECRUITERFLOW_PROFILE_FIELDS = {
  resume: "job_applicant[resume]",
  firstName: "personal_info.first_name",
  lastName: "personal_info.last_name",
  email: "personal_info.email",
  phone: "personal_info.phone",
  city: "personal_info.location.city",
  state: "personal_info.location.state",
  postalCode: "personal_info.location.postal_code",
  linkedin: "personal_info.linkedin_profile",
  country: "country",
  company: "candidate_profile.company-name.0",
  title: "candidate_profile.designation.0",
  school: "candidate_profile.school.0",
  degree: "candidate_profile.degree.0",
} as const;

export const RECRUITERFLOW_PROFILE_COUNTRY = "United States";

const PROFILE_INPUT_NAMES = new Set<string>([
  RECRUITERFLOW_PROFILE_FIELDS.firstName,
  RECRUITERFLOW_PROFILE_FIELDS.lastName,
  RECRUITERFLOW_PROFILE_FIELDS.email,
  RECRUITERFLOW_PROFILE_FIELDS.phone,
  RECRUITERFLOW_PROFILE_FIELDS.city,
  RECRUITERFLOW_PROFILE_FIELDS.state,
  RECRUITERFLOW_PROFILE_FIELDS.postalCode,
  RECRUITERFLOW_PROFILE_FIELDS.linkedin,
]);

export function isProfileInputName(name: string): boolean {
  return PROFILE_INPUT_NAMES.has(name);
}

export function profileLabelForName(name: string): string {
  switch (name) {
    case RECRUITERFLOW_PROFILE_FIELDS.firstName:
      return "First name";
    case RECRUITERFLOW_PROFILE_FIELDS.lastName:
      return "Last name";
    case RECRUITERFLOW_PROFILE_FIELDS.email:
      return "Email";
    case RECRUITERFLOW_PROFILE_FIELDS.phone:
      return "Phone";
    case RECRUITERFLOW_PROFILE_FIELDS.city:
      return "City";
    case RECRUITERFLOW_PROFILE_FIELDS.state:
      return "State";
    case RECRUITERFLOW_PROFILE_FIELDS.postalCode:
      return "Postal code";
    case RECRUITERFLOW_PROFILE_FIELDS.linkedin:
      return "LinkedIn";
    case RECRUITERFLOW_PROFILE_FIELDS.resume:
      return "Resume";
    case RECRUITERFLOW_PROFILE_FIELDS.country:
      return "Country";
    default:
      return name;
  }
}

/** National phone digits (US +1 is selected by default). */
export function formatPhoneNational(phone?: string): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) return digits.slice(1);
  return digits;
}

/** Fill values keyed by Recruiterflow input `name` attribute. */
export function buildProfileValuesByName(profile: BotProfileDetail): Record<string, string> {
  const values: Record<string, string> = {};

  if (profile.firstName?.trim()) {
    values[RECRUITERFLOW_PROFILE_FIELDS.firstName] = profile.firstName.trim();
  }
  if (profile.lastName?.trim()) {
    values[RECRUITERFLOW_PROFILE_FIELDS.lastName] = profile.lastName.trim();
  }
  if (profile.email?.trim()) {
    values[RECRUITERFLOW_PROFILE_FIELDS.email] = profile.email.trim();
  }

  const phone = formatPhoneNational(profile.phone);
  if (phone) values[RECRUITERFLOW_PROFILE_FIELDS.phone] = phone;

  if (profile.city?.trim()) {
    values[RECRUITERFLOW_PROFILE_FIELDS.city] = profile.city.trim();
  }
  if (profile.state?.trim()) {
    values[RECRUITERFLOW_PROFILE_FIELDS.state] = profile.state.trim();
  }
  if (profile.zipCode?.trim()) {
    values[RECRUITERFLOW_PROFILE_FIELDS.postalCode] = profile.zipCode.trim();
  }

  const linkedin = profile.linkedin?.trim() || profile.link?.trim();
  if (linkedin) values[RECRUITERFLOW_PROFILE_FIELDS.linkedin] = linkedin;

  return values;
}

export function primaryExperience(resume: BotApplicationResume): BotExperienceItem | null {
  const items = resume.experience ?? [];
  return items.find((item) => item.title?.trim() || item.company?.trim()) ?? null;
}

export function primaryEducation(resume: BotApplicationResume): BotEducationItem | null {
  const items = resume.education ?? [];
  return items.find((item) => item.school?.trim() || item.degree?.trim() || item.major?.trim()) ?? null;
}

/** Recruiterflow has a single Degree field — combine degree + major when both exist. */
export function formatEducationDegree(edu: BotEducationItem): string {
  const degree = edu.degree?.trim() ?? "";
  const major = edu.major?.trim() ?? "";
  if (degree && major) return `${degree}, ${major}`;
  return degree || major;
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

/** Format resume dates for Recruiterflow react-datepicker (MM/dd/yyyy). */
export function toPickerDate(dateStr?: string): string {
  const s = (dateStr ?? "").trim();
  if (!s) return "";
  if (/present|current|now/i.test(s)) return "";

  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split("-");
    return `${m}/${d}/${y}`;
  }

  const mmYYYY = s.match(/^(\d{1,2})\/(\d{4})$/);
  if (mmYYYY) return `${mmYYYY[1].padStart(2, "0")}/01/${mmYYYY[2]}`;

  const yyyyMm = s.match(/^(\d{4})-(\d{1,2})$/);
  if (yyyyMm) return `${yyyyMm[2].padStart(2, "0")}/01/${yyyyMm[1]}`;

  const yyyy = s.match(/^(\d{4})$/);
  if (yyyy) return `01/01/${yyyy[1]}`;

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
    if (idx >= 0) return `${String(idx + 1).padStart(2, "0")}/01/${monthName[2]}`;
  }

  return "";
}
