"use client";

import Link from "next/link";
import { CheckIcon, ClockIcon, RotateCcwIcon, XIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Timeline,
  TimelineHeader,
  TimelineIndicator,
  TimelineItem,
  TimelineSeparator,
  TimelineTitle,
} from "@/components/reui/timeline";
import type { ApplicationInterviewListRow } from "@/components/applicationDetailTypes";
import { interviewDetailSlug } from "@/lib/interviewSlug";
import { interviewScheduledAtMs } from "@/lib/interviewScheduledAt";
import { defaultInterviewDurationMinutes } from "@/lib/interviewTimeline";
import { cn } from "@/lib/utils";
import {
  INTERVIEW_PLATFORM_LABELS,
  INTERVIEW_WORKFLOW_LABELS,
  type InterviewPlatform,
  type InterviewWorkflowStatus,
} from "@/types";

type TimelineInterview = NonNullable<ApplicationInterviewListRow["interview"]> | null | undefined;

const ACTIVE_STATUSES = new Set<InterviewWorkflowStatus>([
  "scheduling",
  "scheduled",
  "waiting_feedback",
]);

function statusBadgeClass(status: InterviewWorkflowStatus): string {
  switch (status) {
    case "pass":
      return "border-emerald-500/20 bg-emerald-500/10 text-emerald-800 dark:text-emerald-400";
    case "failed":
    case "canceled":
      return "border-destructive/20 bg-destructive/10 text-destructive";
    case "rescheduled":
      return "border-amber-500/20 bg-amber-500/10 text-amber-900 dark:text-amber-400";
    case "scheduling":
    case "scheduled":
    case "waiting_feedback":
      return "border-sky-500/20 bg-sky-500/10 text-sky-900 dark:text-sky-400";
    default:
      return "";
  }
}

function statusBadgeVariant(
  status: InterviewWorkflowStatus
): "secondary" | "outline" {
  switch (status) {
    case "pass":
    case "failed":
    case "canceled":
    case "rescheduled":
    case "scheduling":
    case "scheduled":
    case "waiting_feedback":
      return "outline";
    default:
      return "secondary";
  }
}

function statusIndicatorClass(status: InterviewWorkflowStatus): string {
  switch (status) {
    case "pass":
      return "bg-emerald-500 text-white";
    case "failed":
    case "canceled":
      return "bg-destructive text-white";
    case "rescheduled":
      return "bg-amber-500 text-white";
    case "scheduling":
    case "scheduled":
    case "waiting_feedback":
      return "bg-sky-500 text-white";
    default:
      return "bg-muted-foreground text-white";
  }
}

function StatusIcon({ status }: { status: InterviewWorkflowStatus }) {
  if (status === "pass") return <CheckIcon className="size-3.5" />;
  if (status === "failed" || status === "canceled") return <XIcon className="size-3.5" />;
  if (status === "rescheduled") return <RotateCcwIcon className="size-3.5" />;
  if (ACTIVE_STATUSES.has(status)) return <ClockIcon className="relative z-10 size-3.5" />;
  return <span className="size-1.5 rounded-full bg-white" />;
}

function formatInterviewTime(interview?: TimelineInterview): string {
  const date = interview?.date?.trim();
  if (!date) return "Unscheduled";
  const time = interview?.time?.trim();
  return time ? `${date} · ${time}` : date;
}

function formatPlatform(platform?: string | null): string {
  if (!platform?.trim()) return "—";
  const key = platform.trim().toLowerCase() as InterviewPlatform;
  return INTERVIEW_PLATFORM_LABELS[key] ?? platform.trim();
}

function formatDuration(interview?: TimelineInterview): string {
  const mins = defaultInterviewDurationMinutes(interview?.durationMinutes);
  return `${mins} min`;
}

function sortInterviewsNewestFirst(
  interviews: ApplicationInterviewListRow[]
): ApplicationInterviewListRow[] {
  return [...interviews].sort((a, b) => {
    const ta = interviewScheduledAtMs(a.interview);
    const tb = interviewScheduledAtMs(b.interview);
    if (ta !== null && tb !== null && ta !== tb) return tb - ta;
    if (ta !== null && tb === null) return -1;
    if (ta === null && tb !== null) return 1;
    const ua = Date.parse(a.updatedAt ?? "");
    const ub = Date.parse(b.updatedAt ?? "");
    const safeUa = Number.isFinite(ua) ? ua : 0;
    const safeUb = Number.isFinite(ub) ? ub : 0;
    return safeUb - safeUa;
  });
}

export interface InterviewHistoryTimelineProps {
  applicationId: string;
  interviews: ApplicationInterviewListRow[];
  highlightInterviewId?: string;
  whoLabel: (interview: TimelineInterview) => string;
  /**
   * When set (e.g. calendar hover), selecting a row uses this instead of
   * navigating to the interview detail page.
   */
  onSelectInterview?: (interview: ApplicationInterviewListRow) => void;
}

export function InterviewHistoryTimeline({
  applicationId,
  interviews,
  highlightInterviewId,
  whoLabel,
  onSelectInterview,
}: InterviewHistoryTimelineProps) {
  const sorted = sortInterviewsNewestFirst(interviews);
  const activeStep =
    (highlightInterviewId
      ? sorted.findIndex((iv) => iv._id === highlightInterviewId) + 1
      : 0) || 1;

  if (sorted.length === 0) {
    return <p className="text-xs text-muted-foreground">No interview rows yet.</p>;
  }

  return (
    <div className="w-full">
      <Timeline defaultValue={activeStep} className="gap-0">
        {sorted.map((iv, index) => {
          const step = index + 1;
          const status = iv.status;
          const href = `/interviews/${interviewDetailSlug(applicationId, iv._id)}`;
          const highlighted = Boolean(highlightInterviewId && iv._id === highlightInterviewId);
          const isActiveStatus = ACTIVE_STATUSES.has(status);
          const who = whoLabel(iv.interview);
          const platform = formatPlatform(iv.interview?.platform);
          const duration = formatDuration(iv.interview);
          const timeLabel = formatInterviewTime(iv.interview);
          const canFocusOnCalendar = Boolean(
            onSelectInterview && interviewScheduledAtMs(iv.interview) != null
          );

          return (
            <TimelineItem
              key={iv._id}
              step={step}
              className="gap-0! group-data-[orientation=vertical]/timeline:ms-10 group-data-[orientation=vertical]/timeline:not-last:pb-4!"
            >
              <TimelineSeparator className="bg-input! group-data-[orientation=vertical]/timeline:-left-7 group-data-[orientation=vertical]/timeline:top-6! group-data-[orientation=vertical]/timeline:h-[calc(100%-1.5rem)]! group-data-[orientation=vertical]/timeline:translate-y-0! group-data-[orientation=vertical]/timeline:-translate-x-1/2" />
              <TimelineHeader className="relative min-h-6">
                <TimelineIndicator
                  className={cn(
                    "z-10 flex size-6 items-center justify-center overflow-visible border-none group-data-[orientation=vertical]/timeline:-left-7 group-data-[orientation=vertical]/timeline:top-0 group-data-[orientation=vertical]/timeline:-translate-x-1/2",
                    statusIndicatorClass(status)
                  )}
                >
                  {isActiveStatus ? (
                    <>
                      <span
                        aria-hidden
                        className="absolute inset-0 animate-ping rounded-full bg-sky-400/50"
                      />
                      <span
                        aria-hidden
                        className="absolute -inset-1 animate-ping rounded-full bg-sky-400/25 [animation-delay:300ms]"
                      />
                    </>
                  ) : null}
                  <StatusIcon status={status} />
                </TimelineIndicator>
                <div className="flex min-w-0 flex-col items-start gap-0 leading-none">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5 leading-none">
                    {highlighted ? (
                      <span
                        aria-hidden
                        className="size-1.5 shrink-0 rounded-full bg-emerald-500"
                      />
                    ) : null}
                    <TimelineTitle
                      className={cn(
                        "text-sm leading-none",
                        highlighted ? "text-primary" : undefined
                      )}
                    >
                      {onSelectInterview ? (
                        <button
                          type="button"
                          className={cn(
                            "text-left hover:underline",
                            !canFocusOnCalendar && "cursor-default opacity-60 hover:no-underline"
                          )}
                          disabled={!canFocusOnCalendar}
                          title={
                            canFocusOnCalendar
                              ? "Show on calendar"
                              : "Unscheduled — no calendar slot"
                          }
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (!canFocusOnCalendar) return;
                            onSelectInterview(iv);
                          }}
                        >
                          {timeLabel}
                        </button>
                      ) : (
                        <Link href={href} className="hover:underline">
                          {timeLabel}
                        </Link>
                      )}
                    </TimelineTitle>
                    <Badge
                      variant={statusBadgeVariant(status)}
                      className={cn("h-4.5 px-1.5 text-[0.625rem]", statusBadgeClass(status))}
                    >
                      {INTERVIEW_WORKFLOW_LABELS[status] ?? status}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 text-xs leading-none text-muted-foreground">
                    <span className="truncate">{who}</span>
                    <span aria-hidden>·</span>
                    <span>{platform}</span>
                    <span aria-hidden>·</span>
                    <span>{duration}</span>
                  </div>
                </div>
              </TimelineHeader>
            </TimelineItem>
          );
        })}
      </Timeline>
    </div>
  );
}
