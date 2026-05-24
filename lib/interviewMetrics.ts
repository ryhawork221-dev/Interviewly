import type { Document } from "mongodb";
import type { InterviewWorkflowStatus } from "@/types";

/**
 * Prior interview row kept for history when a new scheduling row continues the process.
 * Linked via `rescheduledToInterviewId`; must not count as a second real interview.
 */
export function isSupersededRescheduleInterview(
  status: InterviewWorkflowStatus | string | null | undefined,
  rescheduledToInterviewId?: unknown
): boolean {
  if (status === "rescheduled") return true;
  if (rescheduledToInterviewId != null && rescheduledToInterviewId !== "") return true;
  return false;
}

/** Counts toward interviewer list/calendar tallies (excludes superseded reschedule rows). */
export function countsTowardRealInterviewTotal(
  status: InterviewWorkflowStatus | string | null | undefined,
  rescheduledToInterviewId?: unknown
): boolean {
  return !isSupersededRescheduleInterview(status, rescheduledToInterviewId);
}

export type InterviewerWorkflowCounts = {
  pass: number;
  failed: number;
  waiting_feedback: number;
  scheduled: number;
  canceled: number;
  otherWorkflow: number;
};

/**
 * Dashboard "Total" column: conducted outcomes only (pass, failed, waiting for feedback).
 */
export function dashboardInterviewTotalFromWorkflowCounts(
  c: Pick<InterviewerWorkflowCounts, "pass" | "failed" | "waiting_feedback">
): number {
  return c.pass + c.failed + c.waiting_feedback;
}

/** @deprecated Use dashboardInterviewTotalFromWorkflowCounts */
export function realInterviewTotalFromWorkflowCounts(c: InterviewerWorkflowCounts): number {
  return dashboardInterviewTotalFromWorkflowCounts(c);
}

/** MongoDB expression: 1 when the row counts toward dashboard round columns, else 0. */
export const mongoCountsTowardDashboardRound: Document = {
  $cond: [
    {
      $or: [
        { $eq: ["$status", "rescheduled"] },
        { $ne: [{ $ifNull: ["$rescheduledToInterviewId", null] }, null] },
      ],
    },
    0,
    1,
  ],
};
