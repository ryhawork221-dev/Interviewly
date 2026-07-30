import type { Document } from "mongodb";
import { interviewScheduledAtMs, isInterviewPast } from "@/lib/interviewScheduledAt";
import {
  CONDUCTED_INTERVIEW_STATUSES,
  type InterviewTimingFilter,
  type InterviewWorkflowStatus,
} from "@/types";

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

/** Counts toward interviewee list/calendar tallies (excludes superseded reschedule rows). */
export function countsTowardRealInterviewTotal(
  status: InterviewWorkflowStatus | string | null | undefined,
  rescheduledToInterviewId?: unknown
): boolean {
  return !isSupersededRescheduleInterview(status, rescheduledToInterviewId);
}

export function interviewHasBeenConducted(
  status: InterviewWorkflowStatus | string | null | undefined
): boolean {
  return (CONDUCTED_INTERVIEW_STATUSES as readonly string[]).includes(String(status ?? ""));
}

/** Counts toward dashboard round columns: conducted, not superseded. */
export function countsTowardDashboardRound(
  status: InterviewWorkflowStatus | string | null | undefined,
  rescheduledToInterviewId?: unknown
): boolean {
  return (
    interviewHasBeenConducted(status) &&
    !isSupersededRescheduleInterview(status, rescheduledToInterviewId)
  );
}

export type DashboardRoundSourceRow = {
  groupKey: string;
  associatedApplication: string;
  status: InterviewWorkflowStatus | string;
  effectiveRound: number | null;
  rescheduledToInterviewId?: unknown;
  interview?: { date?: string; time?: string } | null;
};

export type DashboardRoundAgg = { byRound: Map<number, number>; other: number };

export const DASHBOARD_INTERVIEW_ROUND_CAP = 25;

/**
 * Funnel-style round column counts per interviewee (distinct applications):
 * - 1st round: conducted at round 1 only
 * - Nth round (N>1): passed at round N−1, plus upcoming or scheduling at round N
 */
export function computeDashboardRoundCountsByInterviewee(
  rows: DashboardRoundSourceRow[],
  opts?: { nowMs?: number; roundCap?: number }
): Map<string, DashboardRoundAgg> {
  const nowMs = opts?.nowMs ?? Date.now();
  const roundCap = opts?.roundCap ?? DASHBOARD_INTERVIEW_ROUND_CAP;
  const appsByIntervieweeRound = new Map<string, Map<number, Set<string>>>();
  const otherAppsByInterviewee = new Map<string, Set<string>>();

  function addApp(intervieweeKey: string, roundCol: number, appId: string) {
    const col = Math.min(Math.floor(roundCol), roundCap);
    if (col < 1) return;
    if (!appsByIntervieweeRound.has(intervieweeKey)) {
      appsByIntervieweeRound.set(intervieweeKey, new Map());
    }
    const byRound = appsByIntervieweeRound.get(intervieweeKey)!;
    if (!byRound.has(col)) byRound.set(col, new Set());
    byRound.get(col)!.add(appId);
  }

  function addOther(intervieweeKey: string, appId: string) {
    if (!otherAppsByInterviewee.has(intervieweeKey)) {
      otherAppsByInterviewee.set(intervieweeKey, new Set());
    }
    otherAppsByInterviewee.get(intervieweeKey)!.add(appId);
  }

  for (const row of rows) {
    if (isSupersededRescheduleInterview(row.status, row.rescheduledToInterviewId)) continue;
    const intervieweeKey = row.groupKey.trim();
    if (!intervieweeKey) continue;
    const appId = String(row.associatedApplication);
    const rawRound = row.effectiveRound;
    const conducted = interviewHasBeenConducted(row.status);
    const passed = row.status === "pass";
    const upcoming =
      row.status === "scheduled" &&
      matchesInterviewTimingFilter(row.interview, "upcoming", nowMs);
    const scheduling = row.status === "scheduling";

    if (rawRound == null || !Number.isFinite(rawRound) || rawRound < 1) {
      if (conducted || upcoming) addOther(intervieweeKey, appId);
      continue;
    }

    const round = Math.min(Math.floor(rawRound), roundCap);

    if (round === 1 && conducted) {
      addApp(intervieweeKey, 1, appId);
    }
    if (passed) {
      addApp(intervieweeKey, round + 1, appId);
    }
    if (round >= 2 && upcoming) {
      addApp(intervieweeKey, round, appId);
    }
    if (round >= 2 && scheduling) {
      addApp(intervieweeKey, round, appId);
    }
  }

  const result = new Map<string, DashboardRoundAgg>();
  const intervieweeKeys = new Set([
    ...appsByIntervieweeRound.keys(),
    ...otherAppsByInterviewee.keys(),
  ]);
  for (const intervieweeKey of intervieweeKeys) {
    const byRoundSets = appsByIntervieweeRound.get(intervieweeKey);
    const byRound = new Map<number, number>();
    if (byRoundSets) {
      for (const [roundCol, apps] of byRoundSets) {
        byRound.set(roundCol, apps.size);
      }
    }
    result.set(intervieweeKey, {
      byRound,
      other: otherAppsByInterviewee.get(intervieweeKey)?.size ?? 0,
    });
  }
  return result;
}

export function interviewIntervieweeKey(
  interview: { intervieweeId?: string; who?: string } | null | undefined
): string {
  const id = interview?.intervieweeId?.trim();
  if (id) return id;
  return interview?.who?.trim() ?? "";
}

export function matchesInterviewTimingFilter(
  interview: { date?: string; time?: string; durationMinutes?: number | null | string } | null | undefined,
  filter: InterviewTimingFilter,
  nowMs: number = Date.now()
): boolean {
  if (filter === "both") return true;
  const at = interviewScheduledAtMs(interview);
  if (at === null) return false;
  if (filter === "past") return isInterviewPast(interview, nowMs);
  return !isInterviewPast(interview, nowMs);
}

export type IntervieweeWorkflowCounts = {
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
  c: Pick<IntervieweeWorkflowCounts, "pass" | "failed" | "waiting_feedback">
): number {
  return c.pass + c.failed + c.waiting_feedback;
}

/** @deprecated Use dashboardInterviewTotalFromWorkflowCounts */
export function realInterviewTotalFromWorkflowCounts(c: IntervieweeWorkflowCounts): number {
  return dashboardInterviewTotalFromWorkflowCounts(c);
}

/** @deprecated Use computeDashboardRoundCountsByInterviewee */
export const mongoCountsTowardDashboardRound: Document = {
  $cond: [
    {
      $and: [
        { $in: ["$status", [...CONDUCTED_INTERVIEW_STATUSES]] },
        {
          $not: {
            $or: [
              { $eq: ["$status", "rescheduled"] },
              { $ne: [{ $ifNull: ["$rescheduledToInterviewId", null] }, null] },
            ],
          },
        },
      ],
    },
    1,
    0,
  ],
};
