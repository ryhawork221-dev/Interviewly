import type { InterviewDetails } from "@/types";
import { normalizeInterviewForStorage } from "@/lib/interviewNormalize";

export function parseInterviewRound(
  iv: InterviewDetails | Record<string, unknown> | null | undefined
): number | undefined {
  if (!iv || typeof iv !== "object") return undefined;
  const r = (iv as InterviewDetails).round;
  if (r === undefined || r === null || `${r}`.trim() === "") return undefined;
  const n = typeof r === "number" ? r : Number(r);
  return Number.isFinite(n) ? n : undefined;
}

export function hasScheduledSlot(iv: InterviewDetails | Record<string, unknown>): boolean {
  const d = String((iv as InterviewDetails).date ?? "").trim();
  const t = String((iv as InterviewDetails).time ?? "").trim();
  return Boolean(d && t);
}

/**
 * Round number used when deciding whether a newer round supersedes this row.
 * Missing round on a row that already has a scheduled slot is treated as round 1 (legacy data).
 */
export function effectivePrevRoundForArchive(
  iv: InterviewDetails | Record<string, unknown>
): number | null {
  const r = parseInterviewRound(iv);
  if (r !== undefined) return r;
  if (hasScheduledSlot(iv)) return 1;
  return null;
}

/** True if the interview subdocument is worth preserving when advancing to a higher round. */
export function interviewHasTrackableContent(iv: InterviewDetails | Record<string, unknown>): boolean {
  const d = String((iv as InterviewDetails).date ?? "").trim();
  const t = String((iv as InterviewDetails).time ?? "").trim();
  const iid = String((iv as InterviewDetails).interviewerId ?? "").trim();
  const who = String((iv as InterviewDetails).who ?? "").trim();
  const n = String((iv as InterviewDetails).note ?? "").trim();
  const desc = String((iv as InterviewDetails).description ?? "").trim();
  return Boolean(d || t || iid || who || n || desc);
}

export function shouldArchivePreviousInterviewRound(
  prev: InterviewDetails | Record<string, unknown>,
  merged: InterviewDetails | Record<string, unknown>
): boolean {
  const nr = parseInterviewRound(merged as InterviewDetails);
  const prEff = effectivePrevRoundForArchive(prev as InterviewDetails);
  if (nr === undefined || prEff === null) return false;
  if (nr <= prEff) return false;
  return interviewHasTrackableContent(prev);
}

export function buildInterviewHistoryWithArchivedRound(
  existing: unknown[],
  prevFromDb: Record<string, unknown>,
  archivedAtIso: string
): InterviewDetails[] {
  const prevRound = effectivePrevRoundForArchive(prevFromDb as InterviewDetails);
  const prevNorm = normalizeInterviewForStorage({ ...prevFromDb }) as Record<string, unknown>;
  const snapshot = { ...prevNorm, archivedAt: archivedAtIso } as InterviewDetails;
  const prior = existing
    .filter((h) => h && typeof h === "object" && !Array.isArray(h))
    .map((h) => h as InterviewDetails)
    .filter((h) => prevRound === null || effectivePrevRoundForArchive(h) !== prevRound);
  const next = [...prior, snapshot];
  next.sort((a, b) => (parseInterviewRound(a) ?? 0) - (parseInterviewRound(b) ?? 0));
  return next;
}

export type InterviewRoundDocShape = {
  interview?: InterviewDetails | Record<string, unknown> | null;
  interviewHistory?: unknown;
};

/** Round for max() logic: explicit `round`, else 1 if a scheduled slot exists (legacy). */
export function effectiveRoundForHistory(
  iv: InterviewDetails | Record<string, unknown> | null | undefined
): number | undefined {
  if (!iv || typeof iv !== "object") return undefined;
  const r = parseInterviewRound(iv);
  if (r !== undefined) return r;
  if (hasScheduledSlot(iv)) return 1;
  return undefined;
}

/** Highest round seen on any interview row or archived snapshot for an application. */
export function maxRecordedInterviewRound(docs: InterviewRoundDocShape[]): number {
  let maxR = 0;
  for (const doc of docs) {
    const top = effectiveRoundForHistory(doc.interview ?? undefined);
    if (top !== undefined && top > maxR) maxR = top;
    if (Array.isArray(doc.interviewHistory)) {
      for (const h of doc.interviewHistory) {
        if (h && typeof h === "object" && !Array.isArray(h)) {
          const eh = effectiveRoundForHistory(h as InterviewDetails);
          if (eh !== undefined && eh > maxR) maxR = eh;
        }
      }
    }
  }
  return maxR;
}

/** Next `interview.round` for a newly inserted scheduling row (POST). Reschedule does not use this. */
export function nextInterviewRoundForNewRow(docs: InterviewRoundDocShape[]): number {
  return maxRecordedInterviewRound(docs) + 1;
}
