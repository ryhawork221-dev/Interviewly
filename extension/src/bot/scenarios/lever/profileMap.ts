import type { BotApplicationResume, BotProfileDetail } from "../../types";

/** Lever `name` attribute keys for standard application fields. */
export const LEVER_PROFILE_FIELDS = {
  resume: "resume",
  name: "name",
  email: "email",
  phone: "phone",
  location: "location",
  opportunityLocation: "opportunityLocationId",
  org: "org",
  linkedin: "urls[LinkedIn]",
  portfolio: "urls[Portfolio]",
  github: "urls[GitHub]",
  eeoGender: "eeo[gender]",
  eeoRace: "eeo[race]",
  eeoVeteran: "eeo[veteran]",
} as const;

export function isConsentFieldName(name: string): boolean {
  return /^consent\[/.test(name);
}

export type LeverUrlFieldKind = "linkedin" | "portfolio" | "github" | "address";

/**
 * Lever URL inputs are `urls[{label}]` where `{label}` is the employer-configured
 * link name. Spacing and suffixes vary (`urls[LinkedIn]`, `urls[LinkedIn ]`).
 */
export function urlFieldKind(name: string): LeverUrlFieldKind | null {
  const match = /^urls\[([\s\S]*)\]$/.exec(name);
  if (!match) return null;
  const key = match[1].replace(/\s+/g, " ").trim().toLowerCase();
  if (!key) return null;
  if (key.includes("linkedin")) return "linkedin";
  if (key.includes("github")) return "github";
  if (key.includes("portfolio") || key.includes("website") || key.includes("personal site")) {
    return "portfolio";
  }
  // `urls[Address]` is a required link on some postings (label "Address URL").
  if (key.includes("address")) return "address";
  return null;
}

const PROFILE_INPUT_NAMES = new Set<string>([
  LEVER_PROFILE_FIELDS.name,
  LEVER_PROFILE_FIELDS.email,
  LEVER_PROFILE_FIELDS.phone,
  LEVER_PROFILE_FIELDS.location,
  LEVER_PROFILE_FIELDS.org,
  LEVER_PROFILE_FIELDS.linkedin,
  LEVER_PROFILE_FIELDS.portfolio,
  LEVER_PROFILE_FIELDS.github,
]);

const EEO_INPUT_NAMES = new Set<string>([
  LEVER_PROFILE_FIELDS.eeoGender,
  LEVER_PROFILE_FIELDS.eeoRace,
  LEVER_PROFILE_FIELDS.eeoVeteran,
]);

export function isProfileInputName(name: string): boolean {
  return PROFILE_INPUT_NAMES.has(name) || urlFieldKind(name) != null;
}

export function isUrlProfileField(name: string): boolean {
  return urlFieldKind(name) != null;
}

export function isEeoInputName(name: string): boolean {
  return EEO_INPUT_NAMES.has(name);
}

function formatLocation(profile: BotProfileDetail): string {
  const city = profile.city?.trim() ?? "";
  const state = profile.state?.trim() ?? "";
  if (city && state) return `${city}, ${state}`;
  return city || state || profile.addressLine1?.trim() || "";
}

/** Street address Lever can store in a required `urls[Address]` link field. */
function formatStreetAddress(profile: BotProfileDetail): string {
  const line1 = profile.addressLine1?.trim() ?? "";
  const city = profile.city?.trim() ?? "";
  const state = profile.state?.trim() ?? "";
  const zip = profile.zipCode?.trim() ?? "";
  const locality = [city, [state, zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return [line1, locality].filter(Boolean).join(", ");
}

function addressUrl(profile: BotProfileDetail): string {
  const address = formatStreetAddress(profile);
  if (!address) return "";
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

function formatFullName(profile: BotProfileDetail): string {
  const first = profile.firstName?.trim() ?? "";
  const last = profile.lastName?.trim() ?? "";
  if (first && last) return `${first} ${last}`;
  return first || last;
}

/** LinkedIn / website / GitHub URLs available on the profile. */
function availableProfileLinks(profile: BotProfileDetail): string[] {
  const links: string[] = [];
  for (const url of [profile.linkedinT, profile.website, profile.github]) {
    const trimmed = url?.trim();
    if (trimmed && !links.includes(trimmed)) links.push(trimmed);
  }
  return links;
}

/**
 * Prefer a field-specific URL; otherwise use any available profile link
 * (linkedin / portfolio / github-looking link).
 */
function resolveProfileUrl(
  preferred: string | undefined,
  links: string[],
  kind: "linkedin" | "portfolio" | "github"
): string {
  if (preferred?.trim()) return preferred.trim();
  if (links.length === 0) return "";

  if (kind === "github") {
    return links.find((url) => /github\.com/i.test(url)) ?? links[0] ?? "";
  }
  if (kind === "linkedin") {
    return links.find((url) => /linkedin\.com/i.test(url)) ?? links[0] ?? "";
  }
  // Portfolio: prefer non-linkedin / non-github when possible.
  return (
    links.find((url) => !/linkedin\.com/i.test(url) && !/github\.com/i.test(url)) ??
    links.find((url) => !/linkedin\.com/i.test(url)) ??
    links[0] ??
    ""
  );
}

/** URL for a Lever urls[*] field, with fallback across available profile links. */
export function profileUrlValueFor(name: string, profile: BotProfileDetail): string {
  const kind = urlFieldKind(name);
  if (!kind) return "";
  const links = availableProfileLinks(profile);
  if (kind === "address") {
    return addressUrl(profile) || resolveProfileUrl(profile.website, links, "portfolio");
  }
  if (kind === "linkedin") return resolveProfileUrl(profile.linkedinT, links, "linkedin");
  if (kind === "portfolio") return resolveProfileUrl(profile.website, links, "portfolio");
  return resolveProfileUrl(profile.github, links, "github");
}

/**
 * Current employer for Lever's `org` input.
 * Application experience is newest-first; use that role's company.
 */
export function currentCompanyFromResume(resume?: BotApplicationResume | null): string {
  const items = resume?.experience ?? [];
  const primary = items.find((item) => item.title?.trim() || item.company?.trim());
  if (primary?.company?.trim()) return primary.company.trim();
  return items.find((item) => item.company?.trim())?.company?.trim() ?? "";
}

/** Fill values keyed by Lever input `name` attribute. */
export function buildProfileValuesByName(
  profile: BotProfileDetail,
  resume?: BotApplicationResume | null
): Record<string, string> {
  const values: Record<string, string> = {};

  const name = formatFullName(profile);
  if (name) values[LEVER_PROFILE_FIELDS.name] = name;
  if (profile.email?.trim()) values[LEVER_PROFILE_FIELDS.email] = profile.email.trim();
  if (profile.phone?.trim()) values[LEVER_PROFILE_FIELDS.phone] = profile.phone.trim();

  const org = currentCompanyFromResume(resume);
  if (org) values[LEVER_PROFILE_FIELDS.org] = org;

  // Preferred URLs only — fallbacks applied when filling required URL fields.
  const linkedin = profile.linkedinT?.trim();
  if (linkedin) values[LEVER_PROFILE_FIELDS.linkedin] = linkedin;
  const portfolio = profile.website?.trim();
  if (portfolio) values[LEVER_PROFILE_FIELDS.portfolio] = portfolio;
  const github = profile.github?.trim();
  if (github) values[LEVER_PROFILE_FIELDS.github] = github;

  const location = formatLocation(profile);
  if (location) values[LEVER_PROFILE_FIELDS.location] = location;

  values[LEVER_PROFILE_FIELDS.eeoGender] = "Male";
  values[LEVER_PROFILE_FIELDS.eeoRace] = "White (Not Hispanic or Latino)";
  values[LEVER_PROFILE_FIELDS.eeoVeteran] = "I am not a veteran";

  return values;
}
