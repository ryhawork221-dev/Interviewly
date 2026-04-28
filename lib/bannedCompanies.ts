import type { Db } from "mongodb";
import { collections } from "@/lib/db";

export type BannedCompaniesGlobalDoc = {
  _id: string;
  companies?: string[];
  updatedAt?: Date;
};

/** Lowercase trim — must match application check normalization. */
export function normalizeCompanyName(s: string): string {
  return (s || "").trim().toLowerCase();
}

export function bannedCompanySetFromDoc(value: unknown): Set<string> {
  if (!Array.isArray(value)) return new Set();
  const out = new Set<string>();
  for (const item of value) {
    const n = normalizeCompanyName(String(item));
    if (n) out.add(n);
  }
  return out;
}

export const BANNED_COMPANIES_GLOBAL_DOC_ID = "global" as const;

export async function loadGlobalBannedCompanySet(db: Db): Promise<Set<string>> {
  const doc = await db
    .collection<BannedCompaniesGlobalDoc>(collections.bannedCompaniesGlobal)
    .findOne({ _id: BANNED_COMPANIES_GLOBAL_DOC_ID }, { projection: { companies: 1 } });
  return bannedCompanySetFromDoc(doc?.companies);
}

const MAX_ENTRIES = 300;
const MAX_NAME_LEN = 120;

export function sanitizeBannedCompaniesBody(body: unknown): { companies: string[] } | { error: string } {
  if (typeof body !== "object" || body === null) {
    return { error: "Expected JSON body" };
  }
  const companiesRaw = (body as { companies?: unknown }).companies;
  if (!Array.isArray(companiesRaw)) {
    return { error: "Expected { companies: string[] }" };
  }
  if (companiesRaw.length > MAX_ENTRIES) {
    return { error: `At most ${MAX_ENTRIES} companies` };
  }
  const seen = new Set<string>();
  const companies: string[] = [];
  for (const c of companiesRaw) {
    const t = String(c ?? "").trim();
    if (!t) continue;
    if (t.length > MAX_NAME_LEN) {
      return { error: `Each company name must be at most ${MAX_NAME_LEN} characters` };
    }
    const key = normalizeCompanyName(t);
    if (seen.has(key)) continue;
    seen.add(key);
    companies.push(t);
  }
  return { companies };
}
