import type { InterviewDetails } from "@/types";

function numRound(round: unknown): number | undefined {
  if (round === undefined || round === null || `${round}`.trim() === "") return undefined;
  const n = typeof round === "number" ? round : Number(round);
  return Number.isFinite(n) ? n : undefined;
}

function numDuration(dm: unknown): number | undefined {
  if (dm === undefined || dm === null || `${dm}`.trim() === "") return undefined;
  const n = typeof dm === "number" ? dm : Number(dm);
  return Number.isFinite(n) ? n : undefined;
}

/** When round or duration are present, they must be at least 1. */
export function validateInterviewOptionalNumericFields(
  iv: InterviewDetails | Record<string, unknown>
): string | null {
  const r = numRound((iv as InterviewDetails).round);
  if (r !== undefined && r < 1) {
    return "Round must be at least 1.";
  }
  const d = numDuration((iv as InterviewDetails).durationMinutes);
  if (d !== undefined && d < 1) {
    return "Duration must be at least 1 minute (or leave duration blank).";
  }
  return null;
}

/** For scheduled interviews: round and duration are required and must be at least 1. */
export function validateInterviewScheduledNumerics(
  iv: InterviewDetails | Record<string, unknown>
): string | null {
  const partial = validateInterviewOptionalNumericFields(iv);
  if (partial) return partial;
  const r = numRound((iv as InterviewDetails).round);
  if (r === undefined || r < 1) {
    return "Round is required and must be at least 1.";
  }
  const d = numDuration((iv as InterviewDetails).durationMinutes);
  if (d === undefined || d < 1) {
    return "Duration is required and must be at least 1 minute.";
  }
  return null;
}
