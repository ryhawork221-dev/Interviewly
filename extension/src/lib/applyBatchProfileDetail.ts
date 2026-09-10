import type { BotProfileDetailResult } from "../graphql";

export const APPLY_BATCH_PROFILE_DETAILS_KEY = "applyBatchProfileDetails";

export const PROFILE_DETAIL_SCALAR_FIELDS = [
  { key: "firstName", label: "First name" },
  { key: "middleName", label: "Middle name" },
  { key: "lastName", label: "Last name" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "addressLine1", label: "Address" },
  { key: "city", label: "City" },
  { key: "state", label: "State" },
  { key: "zipCode", label: "ZIP" },
  { key: "county", label: "County" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "linkedinT", label: "LinkedIn T" },
  { key: "github", label: "GitHub" },
  { key: "website", label: "Website" },
] as const;

export const PROFILE_DETAIL_JSON_FIELDS = [
  { key: "references", label: "References" },
] as const;

export const PROFILE_DETAIL_FIELDS = [
  ...PROFILE_DETAIL_SCALAR_FIELDS,
  ...PROFILE_DETAIL_JSON_FIELDS,
] as const;

export const PROFILE_REFERENCE_FIELDS = [
  { key: "name", label: "Name" },
  { key: "title", label: "Title" },
  { key: "company", label: "Company" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "type", label: "Type" },
  { key: "relationship", label: "Relationship" },
  { key: "linkedin", label: "LinkedIn" },
] as const;

export type ProfileDetailFieldKey = (typeof PROFILE_DETAIL_FIELDS)[number]["key"];

export type TrackedDetailField = {
  value: string;
  updatedAt: number | null;
};

export type TrackedProfileDetail = Record<ProfileDetailFieldKey, TrackedDetailField>;

export type ProfileReferenceView = Record<(typeof PROFILE_REFERENCE_FIELDS)[number]["key"], string>;

const DAY_MS = 24 * 60 * 60 * 1000;
const URL_FIELD_KEYS = new Set(["linkedin", "linkedinT", "github", "website"]);

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : value != null ? String(value).trim() : "";
}

function normalizeReference(raw: unknown): ProfileReferenceView | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const next = {} as ProfileReferenceView;
  let hasValue = false;
  for (const { key } of PROFILE_REFERENCE_FIELDS) {
    const value = str(row[key]);
    next[key] = value;
    if (value) hasValue = true;
  }
  return hasValue ? next : null;
}

export function parseReferences(value: string): ProfileReferenceView[] {
  if (!value.trim()) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => normalizeReference(item))
      .filter((item): item is ProfileReferenceView => item != null);
  } catch {
    return [];
  }
}

function referencesValue(detail: BotProfileDetailResult): string {
  const refs = Array.isArray(detail.references)
    ? detail.references
        .map((item) => normalizeReference(item))
        .filter((item): item is ProfileReferenceView => item != null)
    : [];
  return refs.length ? JSON.stringify(refs) : "";
}

export function valuesFromDetail(detail: BotProfileDetailResult): Record<ProfileDetailFieldKey, string> {
  return {
    firstName: str(detail.firstName),
    middleName: str(detail.middleName),
    lastName: str(detail.lastName),
    email: str(detail.email),
    phone: str(detail.phone),
    addressLine1: str(detail.addressLine1),
    city: str(detail.city),
    state: str(detail.state),
    zipCode: str(detail.zipCode),
    county: str(detail.county),
    linkedin: str(detail.linkedin),
    linkedinT: str(detail.linkedinT),
    github: str(detail.github),
    website: str(detail.website),
    references: referencesValue(detail),
  };
}

function isTrackedField(value: unknown): value is TrackedDetailField {
  if (!value || typeof value !== "object") return false;
  const row = value as TrackedDetailField;
  return typeof row.value === "string" && (row.updatedAt === null || typeof row.updatedAt === "number");
}

export function readTrackedProfileDetail(raw: unknown): TrackedProfileDetail | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const next = {} as TrackedProfileDetail;
  let hasAny = false;
  for (const { key } of PROFILE_DETAIL_FIELDS) {
    const field = row[key];
    if (isTrackedField(field)) {
      next[key] = { value: field.value, updatedAt: field.updatedAt };
      hasAny = true;
    } else {
      next[key] = { value: "", updatedAt: null };
    }
  }
  return hasAny ? next : null;
}

export function readDetailsStore(raw: unknown): Record<string, TrackedProfileDetail> {
  if (!raw || typeof raw !== "object") return {};
  const store: Record<string, TrackedProfileDetail> = {};
  for (const [profileId, value] of Object.entries(raw as Record<string, unknown>)) {
    const parsed = readTrackedProfileDetail(value);
    if (parsed) store[profileId] = parsed;
  }
  return store;
}

export function mergeTrackedDetail(
  previous: TrackedProfileDetail | undefined,
  incoming: Record<ProfileDetailFieldKey, string>,
  now = Date.now()
): TrackedProfileDetail {
  const next = {} as TrackedProfileDetail;
  for (const { key } of PROFILE_DETAIL_FIELDS) {
    const value = incoming[key] ?? "";
    const prior = previous?.[key];
    if (!previous || !prior) {
      next[key] = { value, updatedAt: null };
      continue;
    }
    if (prior.value === value) {
      next[key] = prior;
    } else {
      next[key] = { value, updatedAt: now };
    }
  }
  return next;
}

export function isFieldUpdatedRecently(updatedAt: number | null, now = Date.now()): boolean {
  return updatedAt != null && now - updatedAt < DAY_MS;
}

export function isUrlDetailField(key: string): boolean {
  return URL_FIELD_KEYS.has(key);
}

export function loadProfileDetailsStore(): Promise<Record<string, TrackedProfileDetail>> {
  return new Promise((resolve) => {
    chrome.storage.local.get(APPLY_BATCH_PROFILE_DETAILS_KEY, (data) => {
      resolve(readDetailsStore(data[APPLY_BATCH_PROFILE_DETAILS_KEY]));
    });
  });
}

export function saveProfileDetailsStore(store: Record<string, TrackedProfileDetail>): void {
  void chrome.storage.local.set({ [APPLY_BATCH_PROFILE_DETAILS_KEY]: store });
}
