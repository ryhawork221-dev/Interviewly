"use client";

import {
  format,
  startOfDay,
} from "date-fns";
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import {
  INTERVIEW_PLATFORM_LABELS,
  INTERVIEW_PLATFORMS,
  INTERVIEW_WORKFLOW_LABELS,
  INTERVIEW_WORKFLOW_STATUSES,
  type InterviewDetails,
  type InterviewPlatform,
  type InterviewWorkflowStatus,
} from "@/types";
import {
  addDaysToDayKey,
  appNowClock,
  appTzAbbrev,
  dateMatchesDayKey,
  dayKeyToReferenceDate,
  formatDayKey,
  formatHourLabelApp,
  interviewDayKey,
  sameAppDay,
  startOfWeekDayKey,
  todayDayKey,
  toDayKey,
  weekDayKeys,
} from "@/lib/appTimezone";
import {
  defaultInterviewDurationMinutes,
  interviewStartMinutesFromMidnight,
  TIMELINE_END_HOUR,
  TIMELINE_START_HOUR,
} from "@/lib/interviewTimeline";
import { isInterviewPast } from "@/lib/interviewScheduledAt";
import type { AvailabilityDay } from "@/lib/interviewAvailability";
import { interviewDetailSlug } from "@/lib/interviewSlug";
import {
  profileOutlineBorderStyle,
  profileSlotStyle,
  resolveProfileColor,
} from "@/lib/profileTimelineColor";
import { deleteInterview, updateInterview } from "@/lib/graphql/api";
import { toastPromise } from "@/lib/toast";
import { InterviewCalendarSlotHoverCard } from "@/components/InterviewCalendarSlotHoverCard";
import { InterviewDescriptionSheet } from "@/components/InterviewDescriptionSheet";
import type { ApplicationInterviewListRow } from "@/components/applicationDetailTypes";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { BubbleReactions } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { resolveAvatarUrl } from "@/lib/avatar";
import { cn } from "@/lib/utils";

/** Past-slot statuses that get a status bubble on the calendar. */
const PAST_STATUS_BUBBLE = new Set<InterviewWorkflowStatus>([
  "waiting_feedback",
  "failed",
  "pass",
]);

function pastStatusBubbleLabel(status: InterviewWorkflowStatus): string {
  if (status === "waiting_feedback") return "Waiting";
  return INTERVIEW_WORKFLOW_LABELS[status] ?? status;
}

function pastStatusBubbleClass(status: InterviewWorkflowStatus): string {
  switch (status) {
    case "pass":
      return "bg-emerald-500 text-white";
    case "failed":
      return "bg-destructive text-white";
    case "waiting_feedback":
      return "bg-sky-500 text-white";
    default:
      return "bg-muted text-foreground";
  }
}

/** Pixels per hour row; slot heights scale with this (e.g. 30 min = HOUR_PX / 2). */
const HOUR_PX = 60;
const MIN_TOTAL_MIN = (TIMELINE_END_HOUR - TIMELINE_START_HOUR) * 60;
const GRID_HEIGHT_PX = MIN_TOTAL_MIN * (HOUR_PX / 60);
export interface TimelineInterviewRow {
  _id: string;
  associatedApplication: string;
  associatedProfile: string;
  associatedJob: { company: string; title: string; link: string } | null;
  interview?: InterviewDetails | null;
  status?: InterviewWorkflowStatus;
}

type PlacedEvent = {
  row: TimelineInterviewRow;
  startMin: number;
  endMin: number;
  lane: number;
  laneCount: number;
};

function assignLanes(events: { row: TimelineInterviewRow; startMin: number; endMin: number }[]): PlacedEvent[] {
  const sorted = [...events].sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  const laneEnds: number[] = [];
  const placed: PlacedEvent[] = [];
  for (const e of sorted) {
    let lane = 0;
    while (lane < laneEnds.length && laneEnds[lane]! > e.startMin) lane++;
    if (lane === laneEnds.length) laneEnds.push(e.endMin);
    else laneEnds[lane] = e.endMin;
    placed.push({ ...e, lane, laneCount: 1 });
  }

  // Only share width within a connected overlap cluster — isolated slots stay full width.
  const n = placed.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => {
    let x = i;
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]!]!;
      x = parent[x]!;
    }
    return x;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  for (let i = 0; i < n; i++) {
    const a = placed[i]!;
    for (let j = i + 1; j < n; j++) {
      const b = placed[j]!;
      if (b.startMin >= a.endMin) break;
      if (a.startMin < b.endMin && b.startMin < a.endMin) union(i, j);
    }
  }

  const clusterMaxLane = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const root = find(i);
    clusterMaxLane.set(root, Math.max(clusterMaxLane.get(root) ?? 0, placed[i]!.lane));
  }

  return placed.map((p, i) => ({
    ...p,
    laneCount: (clusterMaxLane.get(find(i)) ?? 0) + 1,
  }));
}

function eventsForColumns(columns: Date[], interviews: TimelineInterviewRow[]): Map<number, PlacedEvent[]> {
  const startAbs = TIMELINE_START_HOUR * 60;
  const endAbs = TIMELINE_END_HOUR * 60;

  const byCol = new Map<number, { row: TimelineInterviewRow; startMin: number; endMin: number }[]>();
  for (let i = 0; i < columns.length; i++) {
    byCol.set(i, []);
  }

  for (const row of interviews) {
    const iv = row.interview;
    const dKey = interviewDayKey(iv?.date);
    if (!dKey) continue;
    const colIdx = columns.findIndex((c) => toDayKey(c) === dKey);
    if (colIdx < 0) continue;

    const absStart = interviewStartMinutesFromMidnight(iv?.time);
    const dur = defaultInterviewDurationMinutes(iv?.durationMinutes);
    let absEnd = absStart + dur;
    if (absEnd <= absStart) absEnd = absStart + 15;

    const clipStart = Math.max(absStart, startAbs);
    const clipEnd = Math.min(absEnd, endAbs);
    if (clipEnd <= clipStart) continue;

    const startMin = clipStart - startAbs;
    const endMin = clipEnd - startAbs;
    byCol.get(colIdx)!.push({ row, startMin, endMin });
  }

  const out = new Map<number, PlacedEvent[]>();
  for (let i = 0; i < columns.length; i++) {
    out.set(i, assignLanes(byCol.get(i) ?? []));
  }
  return out;
}

/** Client-only clock so SSR and first paint match (avoids now-line hydration mismatch). */
function useNowTick(ms: number) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}


function slotRoundLabel(iv: InterviewDetails | null | undefined): string | null {
  const r = iv?.round;
  if (r === undefined || r === null || `${r}`.trim() === "") return null;
  return String(r).trim();
}

function SlotRoundBadge({
  round,
  variant,
}: {
  round: string;
  variant: "filled" | "outline" | "canceled";
}) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "h-auto shrink-0 rounded-full px-1 py-px text-[9px] font-semibold leading-none tabular-nums",
        variant === "filled" && "border-white/75 text-white",
        variant === "outline" && "border-border text-foreground",
        variant === "canceled" && "border-muted-foreground text-muted-foreground"
      )}
      title={`Round ${round}`}
    >
      {round}
    </Badge>
  );
}

function slotInitials(label: string): string {
  const trimmed = label.trim();
  if (!trimmed || trimmed === "—") return "?";
  const parts = trimmed.split(/[\s—\-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0]![0]! + parts[1]![0]!).toUpperCase();
  }
  return trimmed.slice(0, 2).toUpperCase();
}

function InterviewTimelineSlot({
  row,
  headline,
  subtitle,
  round,
  style,
  selected,
  profileColor,
  profileMap,
  profileDetailLinks,
  profileColors,
  whoLabel,
  avatarUrl,
  history,
  intervieweeOptions,
  onOpenInterview,
  onDescriptionSaved,
  onBeforeOpen,
  onStatusChanged,
  onInterviewDetailsChanged,
  onDeleted,
}: {
  row: TimelineInterviewRow;
  headline: string;
  subtitle: string;
  round: string | null;
  style: CSSProperties;
  selected?: boolean;
  profileColor: string;
  profileMap: Record<string, string>;
  profileDetailLinks?: Record<string, string>;
  profileColors?: Record<string, string>;
  whoLabel: (iv: InterviewDetails | null | undefined) => string;
  avatarUrl: string;
  history?: ApplicationInterviewListRow[];
  intervieweeOptions: { id: string; name: string }[];
  onOpenInterview: (row: TimelineInterviewRow) => void;
  onDescriptionSaved: (interviewId: string, description: string) => void;
  onBeforeOpen?: (row: TimelineInterviewRow, open: () => void) => boolean;
  onStatusChanged: (interviewId: string, status: InterviewWorkflowStatus) => void;
  onInterviewDetailsChanged: (
    interviewId: string,
    patch: Partial<InterviewDetails>
  ) => void;
  onDeleted: (interviewId: string) => void;
}) {
  const st = row.status;
  const isRescheduled = st === "rescheduled";
  const isCanceled = st === "canceled";
  const isPast = isInterviewPast(row.interview);
  const selectedClass = selected
    ? "ring-2 ring-blue-500 ring-offset-1 dark:ring-blue-400"
    : "";
  const showStatusBubble =
    isPast && st != null && PAST_STATUS_BUBBLE.has(st);

  let slotClass: string;
  let headlineClass: string;
  let subtitleClass: string;
  let badgeVariant: "outline" | "canceled" | "filled";
  let ariaLabel: string;
  let title: string | undefined;
  let colorStyle: CSSProperties = {};

  const bottomShadowClass =
    "shadow-[0_1px_0_0_rgba(0,0,0,0.1),0_3px_6px_-2px_rgba(0,0,0,0.12)] dark:shadow-[0_1px_0_0_rgba(0,0,0,0.3),0_3px_6px_-2px_rgba(0,0,0,0.35)]";
  const wrapperClass =
    "absolute z-[var(--slot-z,10)] min-h-0 hover:z-[120]!";

  if (isRescheduled) {
    slotClass = cn(
      "flex h-full w-full min-h-0 cursor-pointer rounded-md border-2 bg-transparent px-0.5 text-left hover:ring-1 hover:ring-foreground",
      bottomShadowClass,
      selectedClass,
      isPast && "opacity-60"
    );
    colorStyle = profileOutlineBorderStyle(profileColor);
    headlineClass =
      "line-clamp-2 min-w-0 flex-1 text-[10px] font-semibold leading-tight text-foreground";
    subtitleClass = "block truncate text-[9px] text-muted-foreground";
    badgeVariant = "outline";
    ariaLabel = `Rescheduled: ${headline}${round ? `, round ${round}` : ""}`;
    title = `Rescheduled · ${headline}${round ? ` · Round ${round}` : ""}`;
  } else if (isCanceled) {
    slotClass = cn(
      "flex h-full w-full min-h-0 cursor-pointer rounded-md border-2 bg-transparent px-0.5 text-left hover:ring-1 hover:ring-foreground",
      bottomShadowClass,
      selectedClass,
      isPast && "opacity-60"
    );
    colorStyle = profileOutlineBorderStyle(profileColor);
    headlineClass =
      "line-clamp-2 min-w-0 flex-1 text-[10px] font-semibold leading-tight text-foreground line-through";
    subtitleClass =
      "relative z-[1] mt-0.5 block truncate text-[9px] text-muted-foreground line-through";
    badgeVariant = "canceled";
    ariaLabel = `Canceled: ${headline}${round ? `, round ${round}` : ""}`;
    title = undefined;
  } else {
    slotClass = cn(
      "flex h-full w-full min-h-0 cursor-pointer rounded-md border px-0.5 text-left text-[10px] leading-tight text-white hover:ring-1 hover:ring-foreground",
      bottomShadowClass,
      isPast ? "opacity-60" : "hover:opacity-90",
      selectedClass
    );
    colorStyle = profileSlotStyle(profileColor);
    headlineClass = "line-clamp-2 min-w-0 flex-1 font-semibold text-white";
    subtitleClass = "block truncate text-white/85";
    badgeVariant = "filled";
    ariaLabel = `${headline}${round ? `, round ${round}` : ""}`;
    title = undefined;
  }

  if (showStatusBubble && st) {
    ariaLabel = `${INTERVIEW_WORKFLOW_LABELS[st]}: ${ariaLabel}`;
  }

  const slug = interviewDetailSlug(row.associatedApplication, row._id);
  const statusLabel =
    st != null ? (INTERVIEW_WORKFLOW_LABELS[st] ?? st) : "—";
  const whoValue = whoLabel(row.interview);
  const platformRaw = row.interview?.platform?.trim().toLowerCase() ?? "";
  const platformValue =
    platformRaw === "phone" || platformRaw === "video"
      ? (platformRaw as InterviewPlatform)
      : "";
  const platformLabelText = platformValue
    ? INTERVIEW_PLATFORM_LABELS[platformValue]
    : "—";
  const intervieweeId = row.interview?.intervieweeId?.trim() ?? "";

  const changeStatus = async (status: InterviewWorkflowStatus) => {
    if (status === st) return;
    try {
      await toastPromise(updateInterview({ slug, status }), {
        loading: "Updating status…",
        success: "Status updated",
        error: (e) => (e instanceof Error ? e.message : "Update failed"),
      });
      onStatusChanged(row._id, status);
    } catch {
      // toastPromise surfaced the error
    }
  };

  const changeInterviewDetails = async (patch: Partial<InterviewDetails>) => {
    const iv = (row.interview && typeof row.interview === "object" ? row.interview : {}) as InterviewDetails;
    try {
      await toastPromise(
        updateInterview({
          slug,
          interview: { ...iv, ...patch },
        }),
        {
          loading: "Updating interview…",
          success: "Interview updated",
          error: (e) => (e instanceof Error ? e.message : "Update failed"),
        }
      );
      onInterviewDetailsChanged(row._id, patch);
    } catch {
      // toastPromise surfaced the error
    }
  };

  const handleDelete = async () => {
    if (
      !confirm(
        "Delete this interview? The application will stay; only this interview row is removed."
      )
    ) {
      return;
    }
    try {
      await toastPromise(deleteInterview(slug), {
        loading: "Deleting…",
        success: "Interview deleted",
        error: (e) => (e instanceof Error ? e.message : "Delete failed"),
      });
      onDeleted(row._id);
    } catch {
      // toastPromise surfaced the error
    }
  };

  return (
    <ContextMenu>
      <InterviewCalendarSlotHoverCard
        row={row}
        whoLabel={whoLabel}
        avatarUrl={avatarUrl}
        history={history}
      >
        <ContextMenuTrigger
          data-interview-slot={row._id}
          className={wrapperClass}
          style={style}
          onClick={(e) => e.stopPropagation()}
        >
          <InterviewDescriptionSheet
            row={row}
            profileMap={profileMap}
            profileDetailLinks={profileDetailLinks}
            profileColors={profileColors}
            onOpenInterview={() => onOpenInterview(row)}
            onSaved={(description) => onDescriptionSaved(row._id, description)}
            onBeforeOpen={
              onBeforeOpen ? (open) => onBeforeOpen(row, open) : undefined
            }
          >
            <button
              type="button"
              aria-haspopup="dialog"
              aria-label={ariaLabel}
              title={title}
              className={slotClass}
              style={colorStyle}
            >
              <span className="flex h-full w-full min-h-0 items-start gap-1 overflow-hidden">
                <Avatar
                  size="sm"
                  className="mt-px size-4 shrink-0 after:border-white/40 data-[size=sm]:size-4"
                >
                  <AvatarImage src={avatarUrl} alt="" />
                  <AvatarFallback className="text-[7px] leading-none">
                    {slotInitials(whoLabel(row.interview))}
                  </AvatarFallback>
                </Avatar>
                <span className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                  <span
                    className={
                      isCanceled
                        ? "relative z-1 flex w-full items-start justify-between gap-0.5"
                        : "flex w-full items-start justify-between gap-0.5"
                    }
                  >
                    <span className={headlineClass}>{headline}</span>
                    {round ? <SlotRoundBadge round={round} variant={badgeVariant} /> : null}
                  </span>
                  {subtitle ? <span className={subtitleClass}>{subtitle}</span> : null}
                </span>
              </span>
            </button>
          </InterviewDescriptionSheet>
          {showStatusBubble && st ? (
            <BubbleReactions
              side="bottom"
              align="end"
              className={cn(
                "pointer-events-none right-2.5 left-auto h-4 min-w-0 translate-y-1/2 px-1.5 text-[9px] font-semibold leading-none ring-1 ring-background",
                pastStatusBubbleClass(st)
              )}
              aria-hidden
            >
              {pastStatusBubbleLabel(st)}
            </BubbleReactions>
          ) : null}
        </ContextMenuTrigger>
      </InterviewCalendarSlotHoverCard>
      <ContextMenuContent className="min-w-48">
        <ContextMenuItem onClick={() => onOpenInterview(row)}>View</ContextMenuItem>
        <ContextMenuSub>
          <ContextMenuSubTrigger>
            Status: <span className="text-muted-foreground">{statusLabel}</span>
          </ContextMenuSubTrigger>
          <ContextMenuSubContent className="min-w-44">
            <ContextMenuRadioGroup
              value={st ?? ""}
              onValueChange={(value) => {
                if (!value) return;
                void changeStatus(value as InterviewWorkflowStatus);
              }}
            >
              {INTERVIEW_WORKFLOW_STATUSES.map((status) => (
                <ContextMenuRadioItem key={status} value={status}>
                  {INTERVIEW_WORKFLOW_LABELS[status]}
                </ContextMenuRadioItem>
              ))}
            </ContextMenuRadioGroup>
          </ContextMenuSubContent>
        </ContextMenuSub>
        <ContextMenuSub>
          <ContextMenuSubTrigger>
            Who: <span className="text-muted-foreground">{whoValue}</span>
          </ContextMenuSubTrigger>
          <ContextMenuSubContent className="min-w-44">
            <ContextMenuRadioGroup
              value={intervieweeId}
              onValueChange={(value) => {
                if (!value || value === intervieweeId) return;
                void changeInterviewDetails({ intervieweeId: value });
              }}
            >
              {intervieweeOptions.map((opt) => (
                <ContextMenuRadioItem key={opt.id} value={opt.id}>
                  {opt.name}
                </ContextMenuRadioItem>
              ))}
            </ContextMenuRadioGroup>
          </ContextMenuSubContent>
        </ContextMenuSub>
        <ContextMenuSub>
          <ContextMenuSubTrigger>
            Platform: <span className="text-muted-foreground">{platformLabelText}</span>
          </ContextMenuSubTrigger>
          <ContextMenuSubContent className="min-w-36">
            <ContextMenuRadioGroup
              value={platformValue}
              onValueChange={(value) => {
                if (!value || value === platformValue) return;
                void changeInterviewDetails({
                  platform: value as InterviewPlatform,
                });
              }}
            >
              {INTERVIEW_PLATFORMS.map((platform) => (
                <ContextMenuRadioItem key={platform} value={platform}>
                  {INTERVIEW_PLATFORM_LABELS[platform]}
                </ContextMenuRadioItem>
              ))}
            </ContextMenuRadioGroup>
          </ContextMenuSubContent>
        </ContextMenuSub>
        <ContextMenuSeparator />
        <ContextMenuItem variant="destructive" onClick={() => void handleDelete()}>
          Delete
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

export function InterviewCalendarTimeline({
  mode,
  columnDays,
  viewWeekStart,
  onViewWeekStartChange,
  selectedDay,
  onSelectDay,
  interviews,
  historyByApplication,
  profileMap,
  profileDetailLinks,
  profileColors,
  whoLabel,
  avatarMap,
  intervieweeOptions = [],
  onOpenInterview,
  onDescriptionSaved,
  onBeforeOpenSheet,
  onStatusChanged,
  onInterviewDetailsChanged,
  onDeleted,
  availabilityDays = [],
  selectedSlotId = null,
  hideHeader = false,
  fillHeight = false,
}: {
  mode: "week" | "day";
  columnDays: Date[];
  viewWeekStart: Date;
  onViewWeekStartChange: (d: Date) => void;
  selectedDay: Date | null;
  onSelectDay: (d: Date) => void;
  interviews: TimelineInterviewRow[];
  historyByApplication?: Record<string, ApplicationInterviewListRow[]>;
  profileMap: Record<string, string>;
  profileDetailLinks?: Record<string, string>;
  profileColors?: Record<string, string>;
  whoLabel: (iv: InterviewDetails | null | undefined) => string;
  /** intervieweeId → avatar path (null/missing uses default). */
  avatarMap?: Record<string, string | null | undefined>;
  intervieweeOptions?: { id: string; name: string }[];
  onOpenInterview: (row: TimelineInterviewRow) => void;
  onDescriptionSaved: (interviewId: string, description: string) => void;
  /** Return false to defer sheet open (call `open` later, e.g. after a gate dialog). */
  onBeforeOpenSheet?: (row: TimelineInterviewRow, open: () => void) => boolean;
  onStatusChanged: (interviewId: string, status: InterviewWorkflowStatus) => void;
  onInterviewDetailsChanged: (
    interviewId: string,
    patch: Partial<InterviewDetails>
  ) => void;
  onDeleted: (interviewId: string) => void;
  /** Free availability windows to preview as striped blocks on the grid. */
  availabilityDays?: AvailabilityDay[];
  selectedSlotId?: string | null;
  /** Hide built-in Today / prev / next header when the parent page owns navigation. */
  hideHeader?: boolean;
  /** Stretch to fill parent height (scroll inside the grid). */
  fillHeight?: boolean;
}) {
  const now = useNowTick(60_000);
  const tz = useMemo(() => appTzAbbrev(), []);

  const dayKey = useCallback((d: Date) => format(startOfDay(d), "yyyy-MM-dd"), []);

  const placedByCol = useMemo(() => eventsForColumns(columnDays, interviews), [columnDays, interviews]);

  const availabilityByCol = useMemo(() => {
    const startAbs = TIMELINE_START_HOUR * 60;
    const endAbs = TIMELINE_END_HOUR * 60;
    const map = new Map<number, { startMin: number; endMin: number }[]>();
    for (let i = 0; i < columnDays.length; i++) map.set(i, []);
    for (const day of availabilityDays) {
      const colIdx = columnDays.findIndex((c) => toDayKey(c) === day.dayKey);
      if (colIdx < 0) continue;
      for (const block of day.free) {
        const clipStart = Math.max(block.startMin, startAbs);
        const clipEnd = Math.min(block.endMin, endAbs);
        if (clipEnd <= clipStart) continue;
        map.get(colIdx)!.push({
          startMin: clipStart - startAbs,
          endMin: clipEnd - startAbs,
        });
      }
    }
    return map;
  }, [availabilityDays, columnDays]);

  const hours = useMemo(() => {
    const h: number[] = [];
    for (let x = TIMELINE_START_HOUR; x < TIMELINE_END_HOUR; x++) h.push(x);
    return h;
  }, []);

  const nowClock = useMemo(() => (now ? appNowClock() : null), [now]);

  const nowLine = useMemo(() => {
    if (!nowClock) return null;
    const mins = nowClock.minutesFromMidnight;
    const startAbs = TIMELINE_START_HOUR * 60;
    const endAbs = TIMELINE_END_HOUR * 60;
    if (mins < startAbs || mins >= endAbs) return null;
    const rel = mins - startAbs;
    const topPx = Math.round((rel / 60) * HOUR_PX * 100) / 100;
    return { topPx };
  }, [nowClock]);

  const weekStartKey = startOfWeekDayKey(toDayKey(viewWeekStart));
  const weekEndKey = addDaysToDayKey(weekStartKey, 6);
  const anchorDay = columnDays[0] ?? dayKeyToReferenceDate(todayDayKey());

  const goPrev = () => {
    if (mode === "week") {
      onViewWeekStartChange(dayKeyToReferenceDate(addDaysToDayKey(weekStartKey, -7)));
    } else {
      onSelectDay(dayKeyToReferenceDate(addDaysToDayKey(toDayKey(anchorDay), -1)));
    }
  };

  const goNext = () => {
    if (mode === "week") {
      onViewWeekStartChange(dayKeyToReferenceDate(addDaysToDayKey(weekStartKey, 7)));
    } else {
      onSelectDay(dayKeyToReferenceDate(addDaysToDayKey(toDayKey(anchorDay), 1)));
    }
  };

  const goToToday = () => {
    onSelectDay(dayKeyToReferenceDate(todayDayKey()));
  };
  return (
    <div
      className={[
        "w-full overflow-hidden rounded-xl border border-border bg-background",
        fillHeight ? "flex h-full min-h-0 flex-col" : "",
      ].join(" ")}
      onContextMenu={(e) => e.preventDefault()}
    >
      {!hideHeader ? (
        <div className="flex shrink-0 items-center gap-1 border-b border-border px-2 py-2">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={mode === "week" ? "Previous week" : "Previous day"}
            onClick={goPrev}
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Button>
          <div className="min-w-0 flex-1 text-center text-xs font-semibold text-foreground">
            {mode === "week" ? (
              <>
                <div>{formatDayKey(weekStartKey, { month: "short", day: "numeric" })}</div>
                <div className="font-normal text-muted-foreground">
                  – {formatDayKey(weekEndKey, { month: "short", day: "numeric", year: "numeric" })}
                </div>
              </>
            ) : (
              <>
                <div>{formatDayKey(toDayKey(anchorDay), { weekday: "long" })}</div>
                <div className="font-normal text-muted-foreground">
                  {formatDayKey(toDayKey(anchorDay), { month: "long", day: "numeric", year: "numeric" })}
                </div>
              </>
            )}
          </div>
          <Button type="button" variant="outline" size="xs" onClick={goToToday} className="shrink-0 uppercase">
            Today
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={mode === "week" ? "Next week" : "Next day"}
            onClick={goNext}
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Button>
        </div>
      ) : null}

      <div
        className={[
          "min-h-0 min-w-0 overflow-auto",
          fillHeight ? "flex-1" : "max-h-[min(72vh,680px)]",
        ].join(" ")}
      >
        <div className="min-w-3xl">
          {/* Date bar — sticky on Y; must sit above all time slots (max ~106, hover 120). */}
          <div className="sticky top-0 z-200 flex border-b border-border bg-background">
            <div className="sticky left-0 z-210 flex w-11 shrink-0 items-end justify-center border-r border-border bg-background pb-1 text-[10px] font-medium uppercase text-muted-foreground">
              {tz}
            </div>
            <div className={`grid min-w-0 flex-1 bg-background ${mode === "week" ? "grid-cols-7" : "grid-cols-1"}`}>
              {columnDays.map((day) => {
                const sel = selectedDay != null && sameAppDay(day, selectedDay);
                const today = nowClock != null && dateMatchesDayKey(day, nowClock.dayKey);
                return (
                  <button
                    key={dayKey(day)}
                    type="button"
                    onClick={() => {
                      onSelectDay(startOfDay(day));
                    }}
                    className={cn(
                      "border-l border-border bg-background px-0.5 py-2 text-center transition-colors first:border-l-0",
                      sel && "bg-primary/10",
                      !sel && "hover:bg-muted/50"
                    )}
                  >
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                      {formatDayKey(toDayKey(day), { weekday: "short" })}
                    </div>
                    <div
                      className={cn(
                        "mx-auto mt-0.5 flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold tabular-nums",
                        today ? "bg-primary text-primary-foreground" : "text-foreground"
                      )}
                    >
                      {formatDayKey(toDayKey(day), { day: "numeric" })}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex">
            {/* Time axis — sticky on X; above slots, below day header */}
            <div className="sticky left-0 z-150 w-11 shrink-0 border-r border-border bg-background">
              {hours.map((h) => (
                <div
                  key={h}
                  className="box-border flex items-start justify-end pr-1 pt-0 text-[10px] tabular-nums text-muted-foreground"
                  style={{ height: HOUR_PX }}
                >
                  {formatHourLabelApp(h)}
                </div>
              ))}
            </div>

            <div className="relative min-w-0 flex-1">
              <div
                className={`grid ${mode === "week" ? "grid-cols-7" : "grid-cols-1"}`}
                style={{ minHeight: GRID_HEIGHT_PX }}
              >
                {columnDays.map((day, colIdx) => {
                  const isTodayCol =
                    nowClock != null && dateMatchesDayKey(day, nowClock.dayKey);
                  const showNowHere = isTodayCol && nowLine != null;
                  return (
                    <div
                      key={dayKey(day)}
                      className="relative border-l border-border first:border-l-0"
                      style={{ minHeight: GRID_HEIGHT_PX }}
                    >
                      {hours.map((h) => (
                        <div
                          key={h}
                          className="box-border border-b border-border/80"
                          style={{ height: HOUR_PX }}
                        />
                      ))}
                      {(availabilityByCol.get(colIdx) ?? []).map((block) => {
                        const top = (block.startMin / 60) * HOUR_PX;
                        const height = Math.max(
                          ((block.endMin - block.startMin) / 60) * HOUR_PX,
                          2
                        );
                        return (
                          <div
                            key={`avail-${block.startMin}-${block.endMin}`}
                            aria-hidden
                            className="pointer-events-none absolute inset-x-0 z-1"
                            style={{
                              top,
                              height,
                              backgroundImage: `repeating-linear-gradient(
                                -45deg,
                                transparent,
                                transparent 3px,
                                color-mix(in oklab, var(--muted-foreground) 22%, transparent) 3px,
                                color-mix(in oklab, var(--muted-foreground) 22%, transparent) 6px
                              )`,
                            }}
                          />
                        );
                      })}
                      {(placedByCol.get(colIdx) ?? []).map((ev) => {
                        const top = (ev.startMin / 60) * HOUR_PX;
                        const durationMin = ev.endMin - ev.startMin;
                        const rawHeight = (durationMin / 60) * HOUR_PX;
                        const height = Math.max(rawHeight, 3);
                        const w = 100 / ev.laneCount;
                        const left = (100 / ev.laneCount) * ev.lane;
                        const iv = ev.row.interview;
                        const company = ev.row.associatedJob?.company?.trim() || "";
                        const who = whoLabel(iv);
                        const platformSuffix =
                          iv?.platform === "phone" ? " 📞" : iv?.platform === "video" ? " 💻" : "";
                        const headlineParts = [company, who]
                          .map((s) => String(s).trim())
                          .filter((s) => s.length > 0 && s !== "—");
                        const headline =
                          (headlineParts.join(" — ") + platformSuffix).trim() || "—";
                        const round = slotRoundLabel(iv);
                        const avatarUrl = resolveAvatarUrl(
                          iv?.intervieweeId ? avatarMap?.[iv.intervieweeId] : null
                        );

                        const slotStyle: CSSProperties = {
                          top,
                          height,
                          left: `calc(${left}% + 1px)`,
                          width: `calc(${w}% - 2px)`,
                          boxSizing: "border-box",
                          // Keep below sticky day header (z-200). Earlier slots still stack above later ones.
                          ["--slot-z" as string]: String(
                            10 + Math.max(0, Math.floor((1440 - ev.startMin) / 15))
                          ),
                        };

                        return (
                          <InterviewTimelineSlot
                            key={ev.row._id}
                            row={ev.row}
                            headline={headline}
                            subtitle=""
                            round={round}
                            style={slotStyle}
                            selected={selectedSlotId === ev.row._id}
                            profileColor={resolveProfileColor(
                              ev.row.associatedProfile,
                              profileColors?.[ev.row.associatedProfile],
                            )}
                            profileMap={profileMap}
                            profileDetailLinks={profileDetailLinks}
                            profileColors={profileColors}
                            whoLabel={whoLabel}
                            avatarUrl={avatarUrl}
                            history={historyByApplication?.[ev.row.associatedApplication]}
                            intervieweeOptions={intervieweeOptions}
                            onOpenInterview={onOpenInterview}
                            onDescriptionSaved={onDescriptionSaved}
                            onBeforeOpen={onBeforeOpenSheet}
                            onStatusChanged={onStatusChanged}
                            onInterviewDetailsChanged={onInterviewDetailsChanged}
                            onDeleted={onDeleted}
                          />
                        );
                      })}
                      {showNowHere ? (
                        <div
                          className="pointer-events-none absolute left-0 right-0 z-15"
                          style={{ top: nowLine.topPx }}
                        >
                          <div className="flex items-center">
                            <div
                              className="h-2 w-2 shrink-0 rounded-full bg-red-500 shadow-sm"
                              style={{ marginLeft: -4 }}
                            />
                            <div className="h-0.5 flex-1 bg-red-500" />
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function weekColumnDays(viewWeekStart: Date): Date[] {
  const startKey = startOfWeekDayKey(toDayKey(viewWeekStart));
  return weekDayKeys(startKey).map(dayKeyToReferenceDate);
}
