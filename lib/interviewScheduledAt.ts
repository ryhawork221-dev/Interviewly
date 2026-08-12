import { interviewWallClockMs } from "@/lib/appTimezone";
import { defaultInterviewDurationMinutes } from "@/lib/interviewTimeline";

export type InterviewScheduleFields = {
  date?: string;
  time?: string;
  durationMinutes?: number | null | string;
};

/**
 * Epoch ms for interview date + start time (US Eastern wall clock).
 * Returns null when there is no schedulable date.
 */
export function interviewScheduledAtMs(
  interview: InterviewScheduleFields | null | undefined
): number | null {
  if (!interview) return null;
  return interviewWallClockMs(interview.date, interview.time);
}

/**
 * Epoch ms when the interview slot ends (start + duration, Eastern wall clock).
 * Duration defaults to 60 minutes when missing/invalid.
 */
export function interviewEndsAtMs(
  interview: InterviewScheduleFields | null | undefined
): number | null {
  const start = interviewScheduledAtMs(interview);
  if (start === null) return null;
  const durationMin = defaultInterviewDurationMinutes(interview?.durationMinutes);
  return start + durationMin * 60 * 1000;
}

/** True when the interview slot has ended (end time strictly before `nowMs`, Eastern). */
export function isInterviewPast(
  interview: InterviewScheduleFields | null | undefined,
  nowMs: number = Date.now()
): boolean {
  const endsAt = interviewEndsAtMs(interview);
  return endsAt !== null && endsAt < nowMs;
}

/** True when the slot start is strictly before `nowMs` (Eastern wall clock). */
export function isInterviewStartInPast(
  date?: string | null,
  time?: string | null,
  nowMs: number = Date.now()
): boolean {
  const start = interviewWallClockMs(date, time);
  return start !== null && start < nowMs;
}
