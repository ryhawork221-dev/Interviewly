import { interviewWallClockMs } from "@/lib/appTimezone";

/**
 * Epoch ms for interview date + time (US Eastern wall clock).
 * Returns null when there is no schedulable date.
 */
export function interviewScheduledAtMs(
  interview: { date?: string; time?: string } | null | undefined
): number | null {
  if (!interview) return null;
  return interviewWallClockMs(interview.date, interview.time);
}

/** True when the interview slot is strictly before `nowMs` (Eastern wall clock). */
export function isInterviewPast(
  interview: { date?: string; time?: string } | null | undefined,
  nowMs: number = Date.now()
): boolean {
  const at = interviewScheduledAtMs(interview);
  return at !== null && at < nowMs;
}
