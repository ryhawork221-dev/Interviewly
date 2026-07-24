"use client";

import { useState, type ReactElement } from "react";
import type { ApplicationInterviewListRow } from "@/components/applicationDetailTypes";
import { InterviewHistoryTimeline } from "@/components/InterviewHistoryTimeline";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Separator } from "@/components/ui/separator";
import { defaultInterviewDurationMinutes } from "@/lib/interviewTimeline";
import {
  INTERVIEW_PLATFORM_LABELS,
  INTERVIEW_WORKFLOW_LABELS,
  type InterviewDetails,
  type InterviewPlatform,
  type InterviewWorkflowStatus,
} from "@/types";

export type InterviewSlotHoverRow = {
  _id: string;
  associatedApplication: string;
  associatedJob: { company: string; title: string; link: string } | null;
  interview?: InterviewDetails | null;
  status?: InterviewWorkflowStatus;
};

/** Minimal shape for who resolution — accepts both InterviewDetails and list-row interviews. */
type WhoLabelInput = {
  interviewerId?: string;
  who?: string;
} | null | undefined;

type WhoLabelFn = (iv: WhoLabelInput) => string;

function platformLabel(platform?: string | null): string {
  if (!platform?.trim()) return "—";
  const key = platform.trim().toLowerCase() as InterviewPlatform;
  return INTERVIEW_PLATFORM_LABELS[key] ?? platform.trim();
}

function formatTime(interview?: InterviewDetails | null): string {
  const date = interview?.date?.trim();
  if (!date) return "Unscheduled";
  const time = interview?.time?.trim();
  return time ? `${date} · ${time}` : date;
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-xs">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate font-medium text-foreground">{value}</dd>
    </div>
  );
}

function InterviewSlotHoverBody({
  row,
  whoLabel,
  history,
}: {
  row: InterviewSlotHoverRow;
  whoLabel: WhoLabelFn;
  history: ApplicationInterviewListRow[];
}) {
  const iv = row.interview;
  const appId = row.associatedApplication;
  const company = row.associatedJob?.company?.trim() || "—";
  const title = row.associatedJob?.title?.trim() || "—";
  const who = whoLabel(iv);
  const round =
    iv?.round !== undefined && iv?.round !== null && `${iv.round}`.trim() !== ""
      ? String(iv.round).trim()
      : "—";
  const platform = platformLabel(iv?.platform);
  const time = formatTime(iv);
  const duration = `${defaultInterviewDurationMinutes(iv?.durationMinutes)} min`;
  const status =
    row.status != null
      ? (INTERVIEW_WORKFLOW_LABELS[row.status] ?? row.status)
      : "—";

  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="truncate text-sm font-semibold text-foreground">{company}</p>
        <p className="truncate text-xs text-muted-foreground">{title}</p>
      </div>
      <dl className="flex flex-col gap-1.5">
        <DetailRow label="Who" value={who} />
        <DetailRow label="Round" value={round} />
        <DetailRow label="Platform" value={platform} />
        <DetailRow label="Time" value={time} />
        <DetailRow label="Duration" value={duration} />
        <DetailRow label="Status" value={status} />
      </dl>
      <Separator />
      <div>
        <p className="mb-2 text-xs font-medium text-foreground">Interview history</p>
        <InterviewHistoryTimeline
          applicationId={appId}
          interviews={history}
          highlightInterviewId={row._id}
          whoLabel={whoLabel}
        />
      </div>
    </div>
  );
}

export function InterviewCalendarSlotHoverCard({
  row,
  whoLabel,
  history = [],
  children,
}: {
  row: InterviewSlotHoverRow;
  whoLabel: WhoLabelFn;
  history?: ApplicationInterviewListRow[];
  children: ReactElement;
}) {
  const [open, setOpen] = useState(false);

  return (
    <HoverCard open={open} onOpenChange={setOpen}>
      <HoverCardTrigger delay={0} closeDelay={0} render={children} />
      <HoverCardContent
        side="left"
        align="center"
        sideOffset={8}
        className="w-80 p-3"
      >
        <InterviewSlotHoverBody row={row} whoLabel={whoLabel} history={history} />
      </HoverCardContent>
    </HoverCard>
  );
}
