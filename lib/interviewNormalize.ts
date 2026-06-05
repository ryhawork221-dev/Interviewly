import type { InterviewDetails } from "@/types";
import { INTERVIEW_PLATFORMS } from "@/types";

/** Normalize interview subdocument before Mongo $set. */
export function normalizeInterviewForStorage(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...raw };
  if (out.round !== undefined && out.round !== null && out.round !== "") {
    const n = Number(out.round);
    if (Number.isFinite(n)) out.round = n;
  }
  if (typeof out.platform === "string") {
    const p = out.platform.trim().toLowerCase();
    if (p === "video" || p === "phone") {
      out.platform = p;
    } else if (p) {
      delete out.platform;
    }
  }
  if (typeof out.interviewerId === "string" && !out.interviewerId.trim()) {
    delete out.interviewerId;
  }
  if (typeof out.description === "string") {
    const d = out.description.trim();
    if (d) out.description = d;
    else delete out.description;
  }
  return out;
}

export function interviewDetailsForValidation(
  doc: InterviewDetails | Record<string, unknown> | undefined | null
): Record<string, unknown> {
  return (doc && typeof doc === "object" ? doc : {}) as Record<string, unknown>;
}

export function isInterviewPlatform(v: unknown): v is (typeof INTERVIEW_PLATFORMS)[number] {
  return typeof v === "string" && (INTERVIEW_PLATFORMS as readonly string[]).includes(v);
}
