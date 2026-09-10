import { normalizeResumeBody } from "@/lib/applicationJson";

export function normalizeProfileBody(profile: unknown) {
  return normalizeResumeBody(profile);
}

function str(v: unknown): string {
  return typeof v === "string" ? v : v != null ? String(v) : "";
}

function optionalStr(v: unknown): string | null {
  const s = str(v).trim();
  return s ? s : null;
}

/** Normalize to `#RRGGBB` or null. */
export function normalizeHexColor(v: unknown): string | null {
  const raw = str(v).trim();
  if (!raw) return null;
  const withHash = raw.startsWith("#") ? raw : `#${raw}`;
  if (!/^#[0-9A-Fa-f]{6}$/.test(withHash)) return null;
  return withHash.toUpperCase();
}

/** Saturated random hex suitable for calendar slots. */
export function randomProfileColor(): string {
  const h = Math.floor(Math.random() * 360);
  const s = 0.62 + Math.random() * 0.2;
  const l = 0.42 + Math.random() * 0.12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const color = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`.toUpperCase();
}

export function normalizeProfileReference(raw: unknown) {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const ref = {
    name: str(r.name).trim(),
    title: str(r.title).trim(),
    company: str(r.company).trim(),
    email: str(r.email).trim(),
    phone: str(r.phone).trim(),
    type: str(r.type).trim(),
    relationship: str(r.relationship).trim(),
    linkedin: str(r.linkedin).trim(),
  };
  if (!Object.values(ref).some(Boolean)) return null;
  return ref;
}

export function normalizeProfileReferences(raw: unknown) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => normalizeProfileReference(item))
    .filter((item): item is NonNullable<typeof item> => item != null);
}

export function normalizeProfileDetail(detail: unknown) {
  const d = (detail && typeof detail === "object" ? detail : {}) as Record<string, unknown>;

  return {
    firstName: str(d.firstName),
    middleName: str(d.middleName),
    lastName: str(d.lastName),
    addressLine1: str(d.addressLine1),
    city: str(d.city),
    state: str(d.state),
    zipCode: str(d.zipCode),
    county: str(d.county),
    phone: str(d.phone),
    email: str(d.email),
    linkedin: optionalStr(d.linkedin),
    linkedinT: optionalStr(d.linkedinT),
    github: optionalStr(d.github),
    website: optionalStr(d.website),
    references: normalizeProfileReferences(d.references),
    color: normalizeHexColor(d.color),
  };
}

/** Profile-level detail link. */
export function normalizeDetailLink(detailLink: unknown): string {
  return optionalStr(detailLink) ?? "";
}
