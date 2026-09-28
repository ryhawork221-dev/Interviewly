import type { BotProfileDetail } from "../../types";

/**
 * Input `id`s are random UUIDs (e.g. `3b2beb9c-e108-4fb8-bb25-29c7da2daa86`),
 * so profile vs question is decided by an exact full-label match only.
 * Never treat a label as profile because it merely contains a keyword.
 */
type ProfileKind = "name" | "email" | "phone" | "country" | "address" | "linkedin" | "resume";

const PROFILE_KIND_BY_LABEL: Record<string, ProfileKind> = {
  "full name": "name",
  "what is your full name?": "name",
  email: "email",
  "email address": "email",
  "what is your email address?": "email",
  phone: "phone",
  "phone number": "phone",
  "what is your phone number?": "phone",
  country: "country",
  nationality: "country",
  nationalities: "country",
  address: "address",
  "current address": "address",
  "what is your current address?": "address",
  "linkedin profile": "linkedin",
  linkedin: "linkedin",
  resume: "resume",
};

export function normalizeLabelKey(label: string): string {
  return label.replace(/:$/, "").replace(/\s+/g, " ").trim().toLowerCase();
}

function profileKindForLabel(label: string): ProfileKind | null {
  return PROFILE_KIND_BY_LABEL[normalizeLabelKey(label)] ?? null;
}

export function isProfileFieldLabel(label: string): boolean {
  return profileKindForLabel(label) != null;
}

function formatFullName(profile: BotProfileDetail): string {
  const first = profile.firstName?.trim() ?? "";
  const last = profile.lastName?.trim() ?? "";
  if (first && last) return `${first} ${last}`;
  return first || last;
}

/** Fill value for an exact full label; empty when the label is not a known profile field. */
export function profileValueForLabel(label: string, profile: BotProfileDetail): string {
  switch (profileKindForLabel(label)) {
    case "name":
      return formatFullName(profile);
    case "email":
      return profile.email?.trim() ?? "";
    case "phone":
      return profile.phone?.trim() ?? "";
    case "country":
      return "United States";
    case "address":
      return profile.addressLine1?.trim() ?? "";
    case "linkedin":
      return profile.linkedinT?.trim() ?? "";
    default:
      return "";
  }
}
