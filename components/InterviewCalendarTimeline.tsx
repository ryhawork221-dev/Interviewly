"use client";

import {
  format,
  startOfDay,
} from "date-fns";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { useDroppable, useDndContext } from "@dnd-kit/core";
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
  HOUR_PX,
  interviewStartMinutesFromMidnight,
  clientPointToSlot,
  snapMinutes,
  TIMELINE_END_HOUR,
  TIMELINE_GRID_HEIGHT_PX,
  TIMELINE_SNAP_MINUTES,
  TIMELINE_START_HOUR,
} from "@/lib/interviewTimeline";
import {
  calendarDayDropId,
  isScheduleDragData,
} from "@/lib/scheduleDrag";
import { interviewScheduledAtMs, isInterviewPast, isInterviewStartInPast } from "@/lib/interviewScheduledAt";
import { formatMinutesClock, type AvailabilityDay } from "@/lib/interviewAvailability";
import {
  moveAvailabilityBlock,
  paintAvailabilityRange,
  removeAvailabilityBlock,
  resizeAvailabilityBlock,
} from "@/lib/userAvailability";
import { interviewDetailSlug } from "@/lib/interviewSlug";
import {
  profileOutlineBorderStyle,
  profileSlotStyle,
  resolveProfileColor,
} from "@/lib/profileTimelineColor";
import { createInterview, deleteInterview, updateInterview } from "@/lib/graphql/api";
import { toastPromise } from "@/lib/toast";
import { InterviewCalendarSlotHoverCard } from "@/components/InterviewCalendarSlotHoverCard";
import type { ApplicationInterviewListRow } from "@/components/applicationDetailTypes";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CalendarPlus, CircleDot, Eye, ListTodo, RotateCcw, Trash2, User, Video, X } from "lucide-react";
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

const GRID_HEIGHT_PX = TIMELINE_GRID_HEIGHT_PX;

function TimelineDayDropColumn({
  dayKeyStr,
  className,
  style,
  setColumnEl,
  onPointerDown,
  children,
}: {
  dayKeyStr: string;
  className?: string;
  style?: CSSProperties;
  setColumnEl: (el: HTMLDivElement | null) => void;
  onPointerDown?: (event: ReactPointerEvent<HTMLDivElement>) => void;
  children: ReactNode;
}) {
  const { setNodeRef } = useDroppable({
    id: calendarDayDropId(dayKeyStr),
    data: { dayKey: dayKeyStr },
  });

  return (
    <div
      ref={(el) => {
        setNodeRef(el);
        setColumnEl(el);
      }}
      data-timeline-day={dayKeyStr}
      className={className}
      style={style}
      onPointerDown={onPointerDown}
    >
      {children}
    </div>
  );
}

export interface TimelineInterviewRow {
  _id: string;
  associatedApplication: string;
  associatedProfile: string;
  associatedJob: { company: string; title: string; link: string } | null;
  interview?: InterviewDetails | null;
  status?: InterviewWorkflowStatus;
  recordings?: string[] | null;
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

function eventsForColumns(
  columns: Date[],
  interviews: TimelineInterviewRow[],
  soloIds?: ReadonlySet<string>
): Map<number, PlacedEvent[]> {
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
    const events = byCol.get(i) ?? [];
    const normal = events.filter((e) => !soloIds?.has(e.row._id));
    const solo = events.filter((e) => soloIds?.has(e.row._id));
    // Pending scheduling placements stay full-width and do not share lanes
    // with regular calendar interviews.
    const placedNormal = assignLanes(normal);
    const placedSolo: PlacedEvent[] = solo.map((e) => ({
      ...e,
      lane: 0,
      laneCount: 1,
    }));
    out.set(i, [...placedNormal, ...placedSolo]);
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

/** Latest interview slot for an application: highest round, then latest start. */
function latestTimeSlotId(
  rows: {
    _id: string;
    interview?: {
      date?: string;
      time?: string;
      round?: number | string | null;
    } | null;
  }[]
): string | null {
  let bestId: string | null = null;
  let bestStart = -Infinity;
  let bestRound = -Infinity;
  for (const row of rows) {
    const start = interviewScheduledAtMs(row.interview);
    if (start === null) continue;
    const roundRaw = row.interview?.round;
    const round =
      roundRaw === undefined || roundRaw === null || `${roundRaw}`.trim() === ""
        ? 0
        : Number(roundRaw);
    const roundN = Number.isFinite(round) ? round : 0;
    if (roundN > bestRound || (roundN === bestRound && start >= bestStart)) {
      bestStart = start;
      bestRound = roundN;
      bestId = row._id;
    }
  }
  return bestId;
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
  whoLabel,
  avatarUrl,
  history,
  intervieweeOptions,
  onOpenInterview,
  onOpenRecording,
  onOpenDescription,
  onStatusChanged,
  onInterviewDetailsChanged,
  onDeleted,
  placementEditable,
  placementHoverOpen,
  onPlacementHoverOpenChange,
  placementConfirming,
  onConfirmPlacement,
  onCancelPlacement,
  onPlacementMoveStart,
  onPlacementMoveEnd,
  onGeometryCommit,
  resolveDropPoint,
  onSelectHistoryInterview,
  isLatestInterview,
  onScheduleCreated,
  onCreateTask,
}: {
  row: TimelineInterviewRow;
  headline: string;
  subtitle: string;
  round: string | null;
  style: CSSProperties;
  selected?: boolean;
  profileColor: string;
  profileMap: Record<string, string>;
  whoLabel: (iv: InterviewDetails | null | undefined) => string;
  avatarUrl: string;
  history?: ApplicationInterviewListRow[];
  intervieweeOptions: { id: string; name: string; avatar?: string | null }[];
  onOpenInterview: (row: TimelineInterviewRow) => void;
  onOpenRecording: (interviewId: string) => void;
  onOpenDescription: (interviewId: string) => void;
  onStatusChanged: (interviewId: string, status: InterviewWorkflowStatus) => void;
  onInterviewDetailsChanged: (
    interviewId: string,
    patch: Partial<InterviewDetails>
  ) => void;
  onDeleted: (interviewId: string) => void;
  placementEditable?: boolean;
  placementHoverOpen?: boolean;
  onPlacementHoverOpenChange?: (open: boolean) => void;
  placementConfirming?: boolean;
  onConfirmPlacement?: (patch: {
    platform: InterviewPlatform;
    intervieweeId: string;
    description: string;
    time: string;
    durationMinutes: number;
  }) => void;
  onCancelPlacement?: () => void;
  onPlacementMoveStart?: () => void;
  onPlacementMoveEnd?: () => void;
  onGeometryCommit?: (patch: Partial<InterviewDetails>) => void;
  resolveDropPoint?: (
    clientX: number,
    clientY: number,
    durationMinutes: number
  ) => { date: string; time: string; startMinutes: number } | null;
  onSelectHistoryInterview?: (interview: ApplicationInterviewListRow) => void;
  isLatestInterview?: boolean;
  onScheduleCreated?: () => void;
  onCreateTask?: (applicationId: string) => void;
}) {
  const st = row.status;
  const isRescheduled = st === "rescheduled";
  const isCanceled = st === "canceled";
  const isPast = isInterviewPast(row.interview);
  const selectedClass = selected
    ? "z-[130]! ring-2 ring-blue-500 ring-offset-2 shadow-[0_0_0_4px_rgba(59,130,246,0.35)] dark:ring-blue-400 dark:shadow-[0_0_0_4px_rgba(96,165,250,0.35)]"
    : "";
  const focusClass =
    "outline-none focus:z-[130]! focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 focus:shadow-[0_0_0_4px_rgba(59,130,246,0.35)] dark:focus:ring-blue-400 dark:focus:shadow-[0_0_0_4px_rgba(96,165,250,0.35)]";
  const showStatusBubble =
    isPast && st != null && PAST_STATUS_BUBBLE.has(st);
  const showRecordingBubble = (row.recordings?.length ?? 0) > 0;
  const gestureRef = useRef<{
    kind: "move" | "resize";
    pointerId: number;
    originY: number;
    /** Pointer Y offset from the top of the slot when the move began. */
    grabOffsetY: number;
    originStartMin: number;
    originDuration: number;
    lastPatch: Partial<InterviewDetails>;
  } | null>(null);
  const rafRef = useRef(0);
  const pendingPatchRef = useRef<Partial<InterviewDetails> | null>(null);
  const listenersRef = useRef<{
    move: (e: PointerEvent) => void;
    up: (e: PointerEvent) => void;
  } | null>(null);
  const [queueBusy, setQueueBusy] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"schedule" | "reschedule" | null>(null);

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
      focusClass,
      selectedClass,
      isPast && "opacity-60",
      placementEditable && "cursor-grab active:cursor-grabbing"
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
      focusClass,
      selectedClass,
      isPast && "opacity-60",
      placementEditable && "cursor-grab active:cursor-grabbing"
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
      "relative flex h-full w-full min-h-0 cursor-pointer rounded-md border px-0.5 text-left text-[10px] leading-tight text-white hover:ring-1 hover:ring-foreground",
      bottomShadowClass,
      focusClass,
      isPast ? "opacity-60" : "hover:opacity-90",
      selectedClass,
      placementEditable && "cursor-grab active:cursor-grabbing"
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

  const showQueueActions = Boolean(isLatestInterview) && !placementEditable;

  const handleSchedule = async () => {
    const appId = row.associatedApplication?.trim();
    if (!appId || queueBusy) return;
    setQueueBusy(true);
    try {
      await toastPromise(createInterview(appId), {
        loading: "Adding to schedule…",
        success: "Added to schedule queue",
        error: (e) => (e instanceof Error ? e.message : "Failed to schedule"),
      });
      if (isPast && (st === "scheduled" || st === "waiting_feedback")) {
        onStatusChanged(row._id, "pass");
      }
      setConfirmAction(null);
      onScheduleCreated?.();
    } catch {
      // toastPromise surfaced the error
    } finally {
      setQueueBusy(false);
    }
  };

  const handleReschedule = async () => {
    if (queueBusy) return;
    setQueueBusy(true);
    try {
      await toastPromise(updateInterview({ slug, reschedule: true }), {
        loading: "Rescheduling…",
        success: "Interview rescheduled",
        error: (e) => (e instanceof Error ? e.message : "Reschedule failed"),
      });
      onStatusChanged(row._id, "rescheduled");
      setConfirmAction(null);
      onScheduleCreated?.();
    } catch {
      // toastPromise surfaced the error
    } finally {
      setQueueBusy(false);
    }
  };

  const detachGestureListeners = () => {
    const listeners = listenersRef.current;
    if (!listeners) return;
    window.removeEventListener("pointermove", listeners.move);
    window.removeEventListener("pointerup", listeners.up);
    window.removeEventListener("pointercancel", listeners.up);
    listenersRef.current = null;
  };

  const queuePatch = (patch: Partial<InterviewDetails>) => {
    pendingPatchRef.current = patch;
    if (gestureRef.current) gestureRef.current.lastPatch = patch;
    if (!rafRef.current) {
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = 0;
        const next = pendingPatchRef.current;
        if (!next) return;
        pendingPatchRef.current = null;
        onInterviewDetailsChanged(row._id, next);
      });
    }
  };

  const endGesture = () => {
    const g = gestureRef.current;
    if (!g) return;
    const wasMove = g.kind === "move";
    const lastPatch = g.lastPatch;
    gestureRef.current = null;
    detachGestureListeners();
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (pendingPatchRef.current) {
      const patch = pendingPatchRef.current;
      pendingPatchRef.current = null;
      onInterviewDetailsChanged(row._id, patch);
    }
    if (Object.keys(lastPatch).length > 0) {
      onGeometryCommit?.(lastPatch);
    }
    if (wasMove) onPlacementMoveEnd?.();
  };

  const onMovePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!placementEditable || !resolveDropPoint) return;
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const iv = row.interview;
    const originStartMin = interviewStartMinutesFromMidnight(iv?.time);
    const originDuration = defaultInterviewDurationMinutes(iv?.durationMinutes);
    const slotTop = e.currentTarget.getBoundingClientRect().top;
    gestureRef.current = {
      kind: "move",
      pointerId: e.pointerId,
      originY: e.clientY,
      grabOffsetY: e.clientY - slotTop,
      originStartMin,
      originDuration,
      lastPatch: {},
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Window listeners are the primary tracking path.
    }
    onPlacementMoveStart?.();

    const onMove = (ev: PointerEvent) => {
      const g = gestureRef.current;
      if (!g || g.pointerId !== ev.pointerId || g.kind !== "move") return;
      ev.preventDefault();
      // Map the slot's top edge (not the pointer) so the grab point stays under the cursor.
      const point = resolveDropPoint(
        ev.clientX,
        ev.clientY - g.grabOffsetY,
        g.originDuration
      );
      if (!point) return;
      if (isInterviewStartInPast(point.date, point.time)) return;
      queuePatch({
        date: point.date,
        time: point.time,
        durationMinutes: g.originDuration,
      });
    };
    const onUp = (ev: PointerEvent) => {
      const g = gestureRef.current;
      if (!g || g.pointerId !== ev.pointerId) return;
      endGesture();
    };
    detachGestureListeners();
    listenersRef.current = { move: onMove, up: onUp };
    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const onResizePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!placementEditable) return;
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const iv = row.interview;
    const originStartMin = interviewStartMinutesFromMidnight(iv?.time);
    const originDuration = defaultInterviewDurationMinutes(iv?.durationMinutes);
    gestureRef.current = {
      kind: "resize",
      pointerId: e.pointerId,
      originY: e.clientY,
      grabOffsetY: 0,
      originStartMin,
      originDuration,
      lastPatch: {},
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Window listeners are the primary tracking path.
    }

    const onMove = (ev: PointerEvent) => {
      const g = gestureRef.current;
      if (!g || g.pointerId !== ev.pointerId || g.kind !== "resize") return;
      ev.preventDefault();
      const deltaMin = ((ev.clientY - g.originY) / HOUR_PX) * 60;
      let nextDur = snapMinutes(g.originDuration + deltaMin, TIMELINE_SNAP_MINUTES);
      nextDur = Math.max(TIMELINE_SNAP_MINUTES, Math.min(8 * 60, nextDur));
      const maxEnd = TIMELINE_END_HOUR * 60;
      if (g.originStartMin + nextDur > maxEnd) {
        nextDur = snapMinutes(maxEnd - g.originStartMin, TIMELINE_SNAP_MINUTES);
        nextDur = Math.max(TIMELINE_SNAP_MINUTES, nextDur);
      }
      queuePatch({ durationMinutes: nextDur });
    };
    const onUp = (ev: PointerEvent) => {
      const g = gestureRef.current;
      if (!g || g.pointerId !== ev.pointerId) return;
      endGesture();
    };
    detachGestureListeners();
    listenersRef.current = { move: onMove, up: onUp };
    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  useEffect(() => {
    return () => {
      // Don't detach active window gesture listeners here: moving a slot to
      // another day remounts this component under a different column, and
      // endGesture() is responsible for cleanup when the pointer is released.
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return (
    <>
    <ContextMenu>
      <InterviewCalendarSlotHoverCard
        row={row}
        whoLabel={whoLabel}
        avatarUrl={avatarUrl}
        history={history}
        profileName={
          profileMap[row.associatedProfile] || row.associatedProfile || undefined
        }
        mode={placementEditable ? "place" : "view"}
        open={placementEditable ? placementHoverOpen : undefined}
        onOpenChange={
          placementEditable ? onPlacementHoverOpenChange : undefined
        }
        intervieweeOptions={intervieweeOptions}
        confirming={placementConfirming}
        onConfirmPlacement={onConfirmPlacement}
        onCancelPlacement={onCancelPlacement}
        onDraftChange={
          placementEditable
            ? (patch) => onInterviewDetailsChanged(row._id, patch)
            : undefined
        }
        onSelectHistoryInterview={onSelectHistoryInterview}
      >
        <ContextMenuTrigger
          data-interview-slot={row._id}
          className={wrapperClass}
          style={style}
          onClick={(e) => e.stopPropagation()}
        >
          {placementEditable ? (
            <button
              type="button"
              aria-label={ariaLabel}
              title={title}
              className={slotClass}
              style={colorStyle}
              onPointerDown={onMovePointerDown}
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
                  <span className="flex w-full items-start justify-between gap-0.5">
                    <span className={headlineClass}>{headline}</span>
                    {round ? <SlotRoundBadge round={round} variant={badgeVariant} /> : null}
                  </span>
                  {subtitle ? <span className={subtitleClass}>{subtitle}</span> : null}
                </span>
              </span>
              <div
                role="separator"
                aria-orientation="horizontal"
                aria-label="Resize duration"
                className="absolute inset-x-0 bottom-0 z-10 h-2.5 cursor-ns-resize"
                onPointerDown={onResizePointerDown}
              />
            </button>
          ) : isPast ? (
            <button
              type="button"
              aria-haspopup="dialog"
              aria-label={ariaLabel}
              title={title}
              className={slotClass}
              style={colorStyle}
              onClick={() => onOpenRecording(row._id)}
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
          ) : (
            <button
              type="button"
              aria-haspopup="dialog"
              aria-label={ariaLabel}
              title={title}
              className={slotClass}
              style={colorStyle}
              onClick={() => onOpenDescription(row._id)}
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
          )}
          {showRecordingBubble || (showStatusBubble && st) ? (
            <div className="pointer-events-none absolute right-2.5 bottom-0 z-10 flex translate-y-1/2 items-center gap-1.5">
              {showRecordingBubble ? (
                <span
                  className="flex size-4 items-center justify-center rounded-full bg-foreground text-background ring-1 ring-background"
                  title="Recording"
                  aria-label="Has recording"
                >
                  <Video className="size-2.5" />
                </span>
              ) : null}
              {showStatusBubble && st ? (
                <span
                  className={cn(
                    "flex h-4 items-center rounded-full px-1.5 text-[9px] font-semibold leading-none ring-1 ring-background",
                    pastStatusBubbleClass(st)
                  )}
                >
                  {pastStatusBubbleLabel(st)}
                </span>
              ) : null}
            </div>
          ) : null}
        </ContextMenuTrigger>
      </InterviewCalendarSlotHoverCard>
      <ContextMenuContent className="min-w-48">
        <ContextMenuItem onClick={() => onOpenInterview(row)}>
          <Eye />
          View
        </ContextMenuItem>
        {onCreateTask && row.associatedApplication ? (
          <ContextMenuItem onClick={() => onCreateTask(row.associatedApplication)}>
            <ListTodo />
            Create task
          </ContextMenuItem>
        ) : null}
        {showQueueActions ? (
          <>
            <ContextMenuItem
              disabled={queueBusy}
              onClick={() => setConfirmAction("schedule")}
            >
              <CalendarPlus />
              Schedule
            </ContextMenuItem>
            <ContextMenuItem
              disabled={queueBusy}
              onClick={() => setConfirmAction("reschedule")}
            >
              <RotateCcw />
              Reschedule
            </ContextMenuItem>
          </>
        ) : null}
        <ContextMenuSub>
          <ContextMenuSubTrigger>
            <CircleDot />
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
            <User />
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
            <Video />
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
          <Trash2 />
          Delete
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
    <Dialog
      open={confirmAction != null}
      onOpenChange={(open) => {
        if (!open && !queueBusy) setConfirmAction(null);
      }}
    >
      <DialogContent className="sm:max-w-md" showCloseButton={!queueBusy}>
        <DialogHeader>
          <DialogTitle>
            {confirmAction === "reschedule"
              ? "Reschedule interview?"
              : "Schedule new interview?"}
          </DialogTitle>
          <DialogDescription>
            {confirmAction === "reschedule"
              ? "This interview will stay on file as “Rescheduled” with the same details, and a new scheduling row will appear in the Interviews schedule panel for a new slot."
              : "A new row will appear in the Interviews schedule panel so you can pick a date and time."}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={queueBusy}
            onClick={() => setConfirmAction(null)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={queueBusy}
            onClick={() => {
              void (confirmAction === "reschedule"
                ? handleReschedule()
                : handleSchedule());
            }}
          >
            {queueBusy
              ? confirmAction === "reschedule"
                ? "Rescheduling…"
                : "Scheduling…"
              : confirmAction === "reschedule"
                ? "Reschedule"
                : "Schedule"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}

const AVAILABILITY_STRIPE = `repeating-linear-gradient(
  -45deg,
  transparent,
  transparent 3px,
  color-mix(in oklab, var(--muted-foreground) 22%, transparent) 3px,
  color-mix(in oklab, var(--muted-foreground) 22%, transparent) 6px
)`;

function EditableAvailabilityBlock({
  dayKey,
  startMin,
  endMin,
  top,
  height,
  onDragStart,
  onRemove,
}: {
  dayKey: string;
  startMin: number;
  endMin: number;
  top: number;
  height: number;
  onDragStart: (
    kind: "move" | "resize",
    dayKey: string,
    startMin: number,
    endMin: number,
    clientY: number
  ) => void;
  onRemove: (dayKey: string, startMin: number) => void;
}) {
  const startDrag =
    (kind: "move" | "resize") => (event: ReactPointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.stopPropagation();
      onDragStart(kind, dayKey, startMin, endMin, event.clientY);
    };

  return (
    <div
      data-availability-block
      className="absolute inset-x-1 z-[110] cursor-grab overflow-hidden rounded-md border border-primary/40 active:cursor-grabbing"
      style={{ top, height, backgroundImage: AVAILABILITY_STRIPE }}
      onPointerDown={startDrag("move")}
    >
      <span className="pointer-events-none absolute top-0.5 right-5 left-1 truncate text-[10px] leading-none font-medium text-foreground">
        {formatMinutesClock(startMin)} – {formatMinutesClock(endMin)}
      </span>
      <button
        type="button"
        aria-label="Remove availability"
        className="absolute top-0.5 right-0.5 z-10 flex size-4 items-center justify-center rounded-full bg-background text-foreground shadow-sm hover:bg-destructive hover:text-white"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          onRemove(dayKey, startMin);
        }}
      >
        <X className="size-3" />
      </button>
      <div
        role="slider"
        tabIndex={0}
        aria-label="Extend availability"
        aria-valuemin={startMin + 30}
        aria-valuemax={24 * 60}
        aria-valuenow={endMin}
        aria-valuetext={formatMinutesClock(endMin)}
        className="absolute inset-x-0 bottom-0 z-10 flex h-2 cursor-ns-resize items-end justify-center"
        onPointerDown={startDrag("resize")}
      >
        <span className="mb-px flex w-4 flex-col gap-px" aria-hidden>
          <span className="h-px w-full rounded-full bg-foreground/75" />
          <span className="h-px w-full rounded-full bg-foreground/75" />
        </span>
      </div>
    </div>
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
  profileColors,
  whoLabel,
  avatarMap,
  intervieweeOptions = [],
  onOpenInterview,
  onOpenRecording,
  onOpenDescription,
  onStatusChanged,
  onInterviewDetailsChanged,
  onDeleted,
  availabilityDays = [],
  availabilityEditable = false,
  onAvailabilityDaysChange,
  selectedSlotId = null,
  hideHeader = false,
  fillHeight = false,
  placementSlotIds,
  placementHoverId = null,
  placementMovingId = null,
  onPlacementHoverIdChange,
  placementConfirmingId = null,
  onConfirmPlacement,
  onCancelPlacement,
  onPlacementMoveStart,
  onPlacementMoveEnd,
  onSlotGeometryCommit,
  onSelectHistoryInterview,
  onScheduleCreated,
  onCreateTask,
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
  profileColors?: Record<string, string>;
  whoLabel: (iv: InterviewDetails | null | undefined) => string;
  /** intervieweeId → avatar path (null/missing uses default). */
  avatarMap?: Record<string, string | null | undefined>;
  intervieweeOptions?: { id: string; name: string; avatar?: string | null }[];
  onOpenInterview: (row: TimelineInterviewRow) => void;
  onOpenRecording: (interviewId: string) => void;
  onOpenDescription: (interviewId: string) => void;
  onStatusChanged: (interviewId: string, status: InterviewWorkflowStatus) => void;
  onInterviewDetailsChanged: (
    interviewId: string,
    patch: Partial<InterviewDetails>
  ) => void;
  onDeleted: (interviewId: string) => void;
  /** Free availability windows to preview as striped blocks on the grid. */
  availabilityDays?: AvailabilityDay[];
  /** When set, preview blocks can be added, extended, and removed. */
  availabilityEditable?: boolean;
  onAvailabilityDaysChange?: (days: AvailabilityDay[]) => void;
  selectedSlotId?: string | null;
  /** Hide built-in Today / prev / next header when the parent page owns navigation. */
  hideHeader?: boolean;
  /** Stretch to fill parent height (scroll inside the grid). */
  fillHeight?: boolean;
  placementSlotIds?: ReadonlySet<string>;
  placementHoverId?: string | null;
  placementMovingId?: string | null;
  onPlacementHoverIdChange?: (id: string | null) => void;
  placementConfirmingId?: string | null;
  onConfirmPlacement?: (
    row: TimelineInterviewRow,
    patch: {
      platform: InterviewPlatform;
      intervieweeId: string;
      description: string;
      time: string;
      durationMinutes: number;
    }
  ) => void;
  onCancelPlacement?: (row: TimelineInterviewRow) => void;
  onPlacementMoveStart?: (row: TimelineInterviewRow) => void;
  onPlacementMoveEnd?: (row: TimelineInterviewRow) => void;
  onSlotGeometryCommit?: (
    row: TimelineInterviewRow,
    patch: Partial<InterviewDetails>
  ) => void;
  /** Jump calendar to another interview from the slot hover history list. */
  onSelectHistoryInterview?: (interview: ApplicationInterviewListRow) => void;
  /** After Schedule / Reschedule, e.g. open the schedule panel and refresh the queue. */
  onScheduleCreated?: () => void;
  onCreateTask?: (applicationId: string) => void;
}) {
  const now = useNowTick(60_000);
  const tz = useMemo(() => appTzAbbrev(), []);
  const columnElsRef = useRef<(HTMLDivElement | null)[]>([]);
  const { active } = useDndContext();
  const scheduleDragging = isScheduleDragData(active?.data.current);
  const showPastOverlay =
    scheduleDragging || Boolean(placementSlotIds && placementSlotIds.size > 0);

  const dayKey = useCallback((d: Date) => format(startOfDay(d), "yyyy-MM-dd"), []);

  const placedByCol = useMemo(
    () => eventsForColumns(columnDays, interviews, placementSlotIds),
    [columnDays, interviews, placementSlotIds]
  );

  const latestSlotIdByApplication = useMemo(() => {
    const byApp: Record<string, Parameters<typeof latestTimeSlotId>[0]> = {};
    for (const row of interviews) {
      const appId = row.associatedApplication;
      if (!appId) continue;
      (byApp[appId] ??= []).push(row);
    }
    if (historyByApplication) {
      for (const [appId, rows] of Object.entries(historyByApplication)) {
        if (rows.length) byApp[appId] = rows;
      }
    }
    const latest: Record<string, string> = {};
    for (const [appId, rows] of Object.entries(byApp)) {
      const id = latestTimeSlotId(rows);
      if (id) latest[appId] = id;
    }
    return latest;
  }, [historyByApplication, interviews]);

  const resolveDropPoint = useCallback(
    (clientX: number, clientY: number, durationMinutes: number) => {
      const els = columnElsRef.current;
      for (let i = 0; i < columnDays.length; i++) {
        const el = els[i];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (clientX < rect.left || clientX >= rect.right) continue;
        if (clientY < rect.top || clientY >= rect.bottom) {
          // Still allow vertical move slightly outside while keeping the column.
        }
        const day = toDayKey(columnDays[i]!);
        const point = clientPointToSlot({
          columnEl: el,
          clientY,
          dayKey: day,
          durationMinutes,
        });
        return point;
      }
      // Fallback: pick nearest column by X.
      let bestIdx = -1;
      let bestDist = Number.POSITIVE_INFINITY;
      for (let i = 0; i < columnDays.length; i++) {
        const el = els[i];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const mid = (rect.left + rect.right) / 2;
        const dist = Math.abs(clientX - mid);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }
      if (bestIdx < 0) return null;
      const el = els[bestIdx]!;
      return clientPointToSlot({
        columnEl: el,
        clientY,
        dayKey: toDayKey(columnDays[bestIdx]!),
        durationMinutes,
      });
    },
    [columnDays]
  );

  const availabilityDaysRef = useRef(availabilityDays);
  availabilityDaysRef.current = availabilityDays;

  const commitAvailability = useCallback(
    (next: AvailabilityDay[]) => {
      onAvailabilityDaysChange?.(next);
    },
    [onAvailabilityDaysChange]
  );

  const availabilityDragRef = useRef<{
    kind: "move" | "resize" | "create";
    snapshot: AvailabilityDay[];
    fromDayKey: string;
    fromStartMin: number;
    originMin: number;
    originY: number;
    duration: number;
    moved: boolean;
  } | null>(null);

  const dayKeyAtClientX = useCallback(
    (clientX: number) => {
      const els = columnElsRef.current;
      for (let i = 0; i < columnDays.length; i++) {
        const el = els[i];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (clientX >= rect.left && clientX <= rect.right) return toDayKey(columnDays[i]!);
      }
      return null;
    },
    [columnDays]
  );

  const minutesInDay = useCallback((dayKey: string, clientY: number): number | null => {
    const idx = columnDays.findIndex((day) => toDayKey(day) === dayKey);
    const el = idx >= 0 ? columnElsRef.current[idx] : null;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const rel = clientY - rect.top;
    const abs = TIMELINE_START_HOUR * 60 + (rel / HOUR_PX) * 60;
    return Math.min(TIMELINE_END_HOUR * 60, Math.max(TIMELINE_START_HOUR * 60, abs));
  }, [columnDays]);

  const applyAvailabilityDrag = useCallback(
    (clientX: number, clientY: number, merge: boolean) => {
      const drag = availabilityDragRef.current;
      if (!drag) return;
      if (Math.abs(clientY - drag.originY) > 3) drag.moved = true;
      if (drag.kind === "create") {
        if (!drag.moved) {
          if (merge) commitAvailability(drag.snapshot);
          return;
        }
        const pointerMin = minutesInDay(drag.fromDayKey, clientY);
        if (pointerMin == null) return;
        const next = paintAvailabilityRange(
          drag.snapshot,
          drag.fromDayKey,
          drag.originMin,
          pointerMin,
          merge
        );
        if (next) commitAvailability(next);
        return;
      }
      const deltaMin = ((clientY - drag.originY) / HOUR_PX) * 60;
      if (drag.kind === "resize") {
        commitAvailability(
          resizeAvailabilityBlock(
            drag.snapshot,
            drag.fromDayKey,
            drag.fromStartMin,
            drag.fromStartMin + drag.duration + deltaMin,
            merge
          )
        );
        return;
      }
      const toDay = dayKeyAtClientX(clientX) ?? drag.fromDayKey;
      if (toDay !== drag.fromDayKey) drag.moved = true;
      commitAvailability(
        moveAvailabilityBlock(
          drag.snapshot,
          drag.fromDayKey,
          drag.fromStartMin,
          toDay,
          drag.fromStartMin + deltaMin,
          merge
        )
      );
    },
    [commitAvailability, dayKeyAtClientX, minutesInDay]
  );

  const handleAvailabilityPaintStart = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>, dayKey: string) => {
      if (!availabilityEditable) return;
      const target = event.target as HTMLElement;
      if (target.closest("[data-availability-block], button, a")) return;
      event.preventDefault();
      const originMin = minutesInDay(dayKey, event.clientY);
      if (originMin == null) return;
      availabilityDragRef.current = {
        kind: "create",
        snapshot: availabilityDaysRef.current,
        fromDayKey: dayKey,
        fromStartMin: 0,
        originMin,
        originY: event.clientY,
        duration: 0,
        moved: false,
      };
    },
    [availabilityEditable, minutesInDay]
  );

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      if (!availabilityDragRef.current) return;
      applyAvailabilityDrag(event.clientX, event.clientY, false);
    };
    const onUp = (event: PointerEvent) => {
      const drag = availabilityDragRef.current;
      if (!drag) return;
      applyAvailabilityDrag(event.clientX, event.clientY, true);
      availabilityDragRef.current = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [applyAvailabilityDrag]);

  const handleAvailabilityDragStart = useCallback(
    (
      kind: "move" | "resize",
      dayKey: string,
      startMin: number,
      endMin: number,
      clientY: number
    ) => {
      availabilityDragRef.current = {
        kind,
        snapshot: availabilityDaysRef.current,
        fromDayKey: dayKey,
        fromStartMin: startMin,
        originMin: startMin,
        originY: clientY,
        duration: endMin - startMin,
        moved: false,
      };
    },
    []
  );

  const handleAvailabilityRemove = useCallback(
    (dayKey: string, startMin: number) => {
      commitAvailability(
        removeAvailabilityBlock(availabilityDaysRef.current, dayKey, startMin)
      );
    },
    [commitAvailability]
  );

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
                  const dayKeyStr = toDayKey(day);
                  const isTodayCol =
                    nowClock != null && dateMatchesDayKey(day, nowClock.dayKey);
                  const showNowHere = isTodayCol && nowLine != null;
                  const isPastDay =
                    nowClock != null && dayKeyStr < nowClock.dayKey;
                  const pastHeightPx = isPastDay
                    ? GRID_HEIGHT_PX
                    : isTodayCol && nowLine != null
                      ? nowLine.topPx
                      : 0;
                  return (
                    <TimelineDayDropColumn
                      key={dayKey(day)}
                      dayKeyStr={dayKeyStr}
                      className={`relative border-l border-border first:border-l-0${availabilityEditable ? " cursor-crosshair" : ""}`}
                      style={{ minHeight: GRID_HEIGHT_PX }}
                      setColumnEl={(el) => {
                        columnElsRef.current[colIdx] = el;
                      }}
                      onPointerDown={
                        availabilityEditable
                          ? (event) => handleAvailabilityPaintStart(event, dayKeyStr)
                          : undefined
                      }
                    >
                      {hours.map((h) => (
                        <div
                          key={h}
                          className="box-border border-b border-border/80"
                          style={{ height: HOUR_PX }}
                        />
                      ))}
                      {showPastOverlay && pastHeightPx > 0 ? (
                        <div
                          aria-hidden
                          className="pointer-events-none absolute inset-x-0 top-0 z-1"
                          style={{
                            height: pastHeightPx,
                            backgroundImage: `repeating-linear-gradient(
                              -45deg,
                              transparent,
                              transparent 14px,
                              color-mix(in oklab, var(--destructive) 42%, transparent) 14px,
                              color-mix(in oklab, var(--destructive) 42%, transparent) 15px
                            )`,
                          }}
                        />
                      ) : null}
                      {(availabilityByCol.get(colIdx) ?? []).map((block) => {
                        const top = (block.startMin / 60) * HOUR_PX;
                        const height = Math.max(
                          ((block.endMin - block.startMin) / 60) * HOUR_PX,
                          2
                        );
                        if (!availabilityEditable) {
                          return (
                            <div
                              key={`avail-${block.startMin}-${block.endMin}`}
                              className="pointer-events-none absolute inset-x-0 z-1 overflow-hidden"
                              style={{ top, height, backgroundImage: AVAILABILITY_STRIPE }}
                            >
                              <span className="absolute top-0.5 right-1 left-1 truncate text-[10px] leading-none font-medium text-foreground">
                                {formatMinutesClock(block.startMin)} – {formatMinutesClock(block.endMin)}
                              </span>
                            </div>
                          );
                        }
                        return (
                          <EditableAvailabilityBlock
                            key={`avail-${dayKeyStr}-${block.startMin}`}
                            dayKey={dayKeyStr}
                            startMin={block.startMin}
                            endMin={block.endMin}
                            top={top}
                            height={height}
                            onDragStart={handleAvailabilityDragStart}
                            onRemove={handleAvailabilityRemove}
                          />
                        );
                      })}
                      {availabilityEditable
                        ? null
                        : (placedByCol.get(colIdx) ?? []).map((ev) => {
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
                        const placementEditable = Boolean(
                          placementSlotIds?.has(ev.row._id)
                        );

                        const slotStyle: CSSProperties = {
                          top,
                          height,
                          left: placementEditable
                            ? "1px"
                            : `calc(${left}% + 1px)`,
                          width: placementEditable
                            ? "calc(100% - 2px)"
                            : `calc(${w}% - 2px)`,
                          boxSizing: "border-box",
                          // Keep below sticky day header (z-200). Placement
                          // drafts float above regular slots; earlier slots
                          // still stack above later ones within their group.
                          ["--slot-z" as string]: String(
                            (placementEditable ? 80 : 10) +
                              Math.max(0, Math.floor((1440 - ev.startMin) / 15))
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
                            whoLabel={whoLabel}
                            avatarUrl={avatarUrl}
                            history={historyByApplication?.[ev.row.associatedApplication]}
                            intervieweeOptions={intervieweeOptions}
                            onOpenInterview={onOpenInterview}
                            onOpenRecording={onOpenRecording}
                            onOpenDescription={onOpenDescription}
                            onStatusChanged={onStatusChanged}
                            onInterviewDetailsChanged={onInterviewDetailsChanged}
                            onDeleted={onDeleted}
                            placementEditable={placementEditable}
                            placementHoverOpen={
                              placementEditable
                                ? placementHoverId === ev.row._id &&
                                  placementMovingId !== ev.row._id
                                : undefined
                            }
                            onPlacementHoverOpenChange={
                              placementEditable
                                ? (open) => {
                                    // Stay open while pending unless parent clears hover id.
                                    if (open) onPlacementHoverIdChange?.(ev.row._id);
                                  }
                                : undefined
                            }
                            placementConfirming={
                              placementConfirmingId === ev.row._id
                            }
                            onConfirmPlacement={
                              placementEditable && onConfirmPlacement
                                ? (patch) => onConfirmPlacement(ev.row, patch)
                                : undefined
                            }
                            onCancelPlacement={
                              placementEditable && onCancelPlacement
                                ? () => onCancelPlacement(ev.row)
                                : undefined
                            }
                            onPlacementMoveStart={
                              placementEditable && onPlacementMoveStart
                                ? () => onPlacementMoveStart(ev.row)
                                : undefined
                            }
                            onPlacementMoveEnd={
                              placementEditable && onPlacementMoveEnd
                                ? () => onPlacementMoveEnd(ev.row)
                                : undefined
                            }
                            onGeometryCommit={
                              placementEditable && onSlotGeometryCommit
                                ? (patch) => onSlotGeometryCommit(ev.row, patch)
                                : undefined
                            }
                            resolveDropPoint={
                              placementEditable ? resolveDropPoint : undefined
                            }
                            onSelectHistoryInterview={onSelectHistoryInterview}
                            isLatestInterview={
                              latestSlotIdByApplication[ev.row.associatedApplication] ===
                              ev.row._id
                            }
                            onScheduleCreated={onScheduleCreated}
                            onCreateTask={onCreateTask}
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
                    </TimelineDayDropColumn>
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
