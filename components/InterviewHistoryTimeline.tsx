"use client";

import Link from "next/link";
import {
  CheckIcon,
  ClockIcon,
  EyeOff,
  FileAudio,
  RotateCcwIcon,
  XIcon,
} from "lucide-react";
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
import {
  interviewRecordingUrl,
  recordingKind,
} from "@/lib/interviewRecordingName";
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

function HistoryRecordingPreview({
  interviewId,
  recordings,
  onSelect,
}: {
  interviewId: string;
  recordings: string[];
  onSelect?: () => void;
}) {
  if (recordings.length === 0) {
    return (
      <div className="mt-2 flex items-center gap-2 text-muted-foreground">
        <EyeOff className="size-5 shrink-0" aria-hidden />
        <span className="text-sm">No recordings</span>
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col items-start gap-1.5">
      {recordings.map((filename) => {
        const kind = recordingKind(filename);
        const url = interviewRecordingUrl(interviewId, filename);
        const isAudio = kind === "audio";
        return (
          <button
            key={filename}
            type="button"
            title={filename}
            className={cn(
              "relative aspect-video w-[88%] overflow-hidden rounded-md text-left outline-none",
              isAudio
                ? "border border-dashed border-border bg-muted"
                : "border border-border bg-black"
            )}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onSelect?.();
            }}
          >
            {isAudio ? (
              <span className="flex size-full flex-col items-center justify-center gap-1 px-2">
                <FileAudio className="size-5 text-muted-foreground" />
                <span className="line-clamp-2 text-center text-[10px] leading-tight text-muted-foreground">
                  {filename}
                </span>
              </span>
            ) : (
              <video
                muted
                playsInline
                preload="metadata"
                src={`${url}#t=0.1`}
                className="size-full object-contain"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

export interface InterviewHistoryTimelineProps {
  applicationId: string;
  interviews: ApplicationInterviewListRow[];
  highlightInterviewId?: string;
  whoLabel: (interview: TimelineInterview) => string;
  /**
   * When set, selecting a row uses this instead of navigating to the interview detail page.
   */
  onSelectInterview?: (interview: ApplicationInterviewListRow) => void;
  /** Require a scheduled slot before selection (calendar focus). Default true. */
  requireScheduled?: boolean;
  /** Show compact recording thumbnails under each row. */
  showRecordingPreviews?: boolean;
}

export function InterviewHistoryTimeline({
  applicationId,
  interviews,
  highlightInterviewId,
  whoLabel,
  onSelectInterview,
  requireScheduled = true,
  showRecordingPreviews = false,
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
          const scheduled = interviewScheduledAtMs(iv.interview) != null;
          const canSelect = Boolean(
            onSelectInterview && (!requireScheduled || scheduled)
          );
          const recordings = (iv.recordings ?? []).filter(Boolean);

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
                <div className="flex w-full min-w-0 flex-col items-start gap-1.5 leading-none">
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
                            !canSelect && "cursor-default opacity-60 hover:no-underline"
                          )}
                          disabled={!canSelect}
                          title={
                            canSelect
                              ? requireScheduled
                                ? "Show on calendar"
                                : "View this interview"
                              : "Unscheduled — no calendar slot"
                          }
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (!canSelect) return;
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
                  {showRecordingPreviews ? (
                    <div className="w-full pt-1">
                      <HistoryRecordingPreview
                        interviewId={iv._id}
                        recordings={recordings}
                        onSelect={
                          onSelectInterview ? () => onSelectInterview(iv) : undefined
                        }
                      />
                    </div>
                  ) : null}
                </div>
              </TimelineHeader>
            </TimelineItem>
          );
        })}
      </Timeline>
    </div>
  );
}
