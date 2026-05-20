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
