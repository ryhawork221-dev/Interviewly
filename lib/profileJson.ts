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

export function normalizeProfileDetail(detail: unknown, legacyDetailLink?: unknown) {
  const d = (detail && typeof detail === "object" ? detail : {}) as Record<string, unknown>;
  const link =
    optionalStr(d.link) ??
    (typeof legacyDetailLink === "string" && legacyDetailLink.trim()
      ? legacyDetailLink.trim()
      : null);

  return {
    firstName: str(d.firstName),
    lastName: str(d.lastName),
    addressLine1: str(d.addressLine1),
    city: str(d.city),
    state: str(d.state),
    zipCode: str(d.zipCode),
    county: str(d.county),
    phone: str(d.phone),
    email: str(d.email),
    link,
    linkedin: optionalStr(d.linkedin),
  };
}

export function profileDetailLink(detail: { link?: string | null } | null | undefined): string {
  return detail?.link?.trim() ?? "";
}
