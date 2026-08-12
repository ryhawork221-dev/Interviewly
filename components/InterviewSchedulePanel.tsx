"use client";

import {
  useLayoutEffect,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import Link from "next/link";
import { useDraggable, useDroppable, useDndContext } from "@dnd-kit/core";
import { CalendarPlus, GripVertical, Loader2Icon, Trash2, X } from "lucide-react";
import { ProfileNameLink } from "@/components/ProfileNameLink";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  SCHEDULE_QUEUE_LABELS,
  type InterviewDetails,
  type ScheduleQueueMode,
} from "@/types";
import { interviewDetailSlug } from "@/lib/interviewSlug";
import { resolveProfileColor } from "@/lib/profileTimelineColor";
import {
  SCHEDULE_DELETE_BIN_ID,
  SCHEDULE_DRAG_TYPE,
  isScheduleDragData,
  parseCalendarDayDropId,
  scheduleItemDragId,
  type ScheduleDragData,
} from "@/lib/scheduleDrag";
import { cn } from "@/lib/utils";

export interface SchedulePanelRow {
  _id: string;
  associatedApplication: string;
  associatedProfile: string;
  associatedJob: { company: string; title: string; link: string } | null;
  scheduleQueueMode?: ScheduleQueueMode | null;
  interview?: InterviewDetails | null;
  applicationCreatedAt?: string;
  updatedAt: string;
}

function roundLabel(iv: InterviewDetails | null | undefined): string | null {
  const r = iv?.round;
  if (r === undefined || r === null || `${r}`.trim() === "") return null;
  return String(r).trim();
}

function formatTimeAgo(iso: string): string {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const delta = Date.now() - t;
  const min = Math.floor(delta / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day}d ago`;
  const month = Math.floor(day / 30);
  if (month < 12) return `${month}mo ago`;
  return `${Math.floor(month / 12)}y ago`;
}

function jobPostHref(raw: string | null | undefined): string | null {
  const t = raw?.trim();
  if (!t) return null;
  if (/^(https?:|mailto:)/i.test(t)) return t;
  return `https://${t}`;
}

function ScheduleItemCardContent({
  row,
  placed,
  profileName,
  profileDetailLink,
  profileColor,
  interactive,
  onToggleQueueMode,
}: {
  row: SchedulePanelRow;
  placed?: boolean;
  profileName: string;
  profileDetailLink?: string | null;
  profileColor?: string | null;
  /** When false (drag overlay), links/toggles are plain text. */
  interactive?: boolean;
  onToggleQueueMode?: (
    row: SchedulePanelRow,
    mode: ScheduleQueueMode
  ) => void;
}) {
  const company = row.associatedJob?.company?.trim() || "—";
  const title = row.associatedJob?.title?.trim() || "—";
  const mode = row.scheduleQueueMode ?? "todo";
  const round = roundLabel(row.interview);
  const updatedAgo = row.updatedAt ? formatTimeAgo(row.updatedAt) : "";
  const interviewHref = `/interviews/${interviewDetailSlug(
    row.associatedApplication,
    row._id
  )}`;
  const jobHref = jobPostHref(row.associatedJob?.link);

  const queueBadge = (
    <Badge
      variant={mode === "todo" ? "default" : "secondary"}
      className={cn(
        "h-auto px-1.5 py-px text-[10px]",
        interactive && !placed && "cursor-pointer"
      )}
    >
      {SCHEDULE_QUEUE_LABELS[mode]}
    </Badge>
  );

  return (
    <>
      <div className="flex items-start justify-between gap-2">
        {interactive ? (
          <Link
            href={interviewHref}
            className="min-w-0 truncate text-sm font-medium text-foreground underline-offset-2 hover:underline"
            onClick={(e) => e.stopPropagation()}
          >
            {company}
          </Link>
        ) : (
          <span className="min-w-0 truncate text-sm font-medium text-foreground">
            {company}
          </span>
        )}
        <div className="flex shrink-0 items-center gap-1">
          {placed ? (
            <Badge variant="outline" className="h-auto px-1.5 py-px text-[10px]">
              Placed
            </Badge>
          ) : null}
          {round ? (
            <Badge
              variant="outline"
              className="h-auto rounded-full px-1.5 py-px text-[10px] font-semibold tabular-nums"
              title={`Round ${round}`}
            >
              {round}
            </Badge>
          ) : null}
          {interactive && !placed && onToggleQueueMode ? (
            <button
              type="button"
              className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              title={`Switch to ${mode === "todo" ? "Waiting" : "Todo"}`}
              aria-label={`Queue ${SCHEDULE_QUEUE_LABELS[mode]}, click to toggle`}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onToggleQueueMode(row, mode === "todo" ? "waiting" : "todo");
              }}
            >
              {queueBadge}
            </button>
          ) : (
            queueBadge
          )}
        </div>
      </div>
      {interactive && jobHref ? (
        <a
          href={jobHref}
          target="_blank"
          rel="noopener noreferrer"
          className="min-w-0 truncate text-xs text-foreground/90 underline-offset-2 hover:underline"
          onClick={(e) => e.stopPropagation()}
        >
          {title}
        </a>
      ) : (
        <span className="min-w-0 truncate text-xs text-foreground/90">{title}</span>
      )}
      <div className="flex min-w-0 items-center justify-between gap-2">
        <ProfileNameLink
          profileId={row.associatedProfile}
          label={profileName}
          detailLink={interactive ? profileDetailLink : null}
          color={profileColor}
          className="h-auto max-w-[70%] px-1.5 py-px text-[10px]"
          onLinkClick={(e) => e.stopPropagation()}
        />
        {updatedAgo ? (
          <span
            className="shrink-0 text-[10px] text-muted-foreground"
            title={new Date(row.updatedAt).toLocaleString()}
          >
            {updatedAgo}
          </span>
        ) : null}
      </div>
    </>
  );
}

function ScheduleDraggableItem({
  row,
  placed,
  dragLocked,
  profileName,
  profileDetailLink,
  profileColor,
  onToggleQueueMode,
}: {
  row: SchedulePanelRow;
  placed: boolean;
  /** Another item is pending confirm — block starting a new drag. */
  dragLocked?: boolean;
  profileName: string;
  profileDetailLink?: string | null;
  profileColor?: string | null;
  onToggleQueueMode?: (
    row: SchedulePanelRow,
    mode: ScheduleQueueMode
  ) => void;
}) {
  const dragData: ScheduleDragData = {
    type: SCHEDULE_DRAG_TYPE,
    interviewId: row._id,
    applicationId: row.associatedApplication,
  };

  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: scheduleItemDragId(row._id),
    data: dragData,
    disabled: placed || Boolean(dragLocked),
  });

  return (
    <li
      ref={setNodeRef}
      // Hide the source while the DragOverlay follows the pointer.
      style={isDragging ? { opacity: 0 } : undefined}
    >
      <div
        className={cn(
          "flex w-full items-stretch rounded-lg border bg-card text-left transition-colors",
          placed
            ? "border-primary ring-1 ring-primary/40"
            : dragLocked
              ? "border-border/80 opacity-55"
              : "border-border/80 hover:bg-muted/40",
          isDragging && "ring-1 ring-primary/40"
        )}
      >
        <button
          type="button"
          className={cn(
            "flex shrink-0 items-center px-1.5 text-muted-foreground touch-none",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
            placed || dragLocked
              ? "cursor-not-allowed opacity-40"
              : "cursor-grab hover:text-foreground active:cursor-grabbing"
          )}
          aria-label="Drag to schedule on calendar"
          disabled={placed || Boolean(dragLocked)}
          {...(placed || dragLocked ? {} : { ...listeners, ...attributes })}
        >
          <GripVertical className="size-4" />
        </button>
        <div className="flex min-w-0 flex-1 flex-col gap-1 py-2 pr-2.5">
          <ScheduleItemCardContent
            row={row}
            placed={placed}
            profileName={profileName}
            profileDetailLink={profileDetailLink}
            profileColor={profileColor}
            interactive
            onToggleQueueMode={onToggleQueueMode}
          />
        </div>
      </div>
    </li>
  );
}

function SchedulePanelHeader({
  count,
  onClose,
}: {
  count: number;
  onClose: () => void;
}) {
  const { active } = useDndContext();
  const scheduleDragging = isScheduleDragData(active?.data.current);
  const { setNodeRef, isOver } = useDroppable({
    id: SCHEDULE_DELETE_BIN_ID,
    disabled: !scheduleDragging,
  });

  return (
    <CardHeader
      ref={setNodeRef}
      className={cn(
        // Override card-header grid → flex so title + close stay vertically centered.
        "relative flex h-12 shrink-0 flex-row items-center rounded-t-xl border-b px-0 [.border-b]:pb-0",
        scheduleDragging &&
          (isOver
            ? "border-destructive/60 bg-destructive/15 text-destructive"
            : "border-destructive/40 bg-destructive/5 text-destructive/80")
      )}
      aria-label={scheduleDragging ? "Drop here to delete interview" : undefined}
    >
      <div
        className={cn(
          "flex h-full w-full items-center justify-between gap-2 px-(--card-spacing)",
          scheduleDragging && "invisible"
        )}
        aria-hidden={scheduleDragging}
      >
        <CardTitle className="flex items-center gap-2 leading-none">
          Schedule
          {count > 0 ? (
            <Badge variant="secondary" className="tabular-nums">
              {count}
            </Badge>
          ) : null}
        </CardTitle>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Close schedule panel"
          onClick={onClose}
          tabIndex={scheduleDragging ? -1 : undefined}
        >
          <X className="size-4" />
        </Button>
      </div>
      {scheduleDragging ? (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center gap-2 text-sm font-medium">
          <Trash2 className="size-4 shrink-0" />
          Drop to delete
        </div>
      ) : null}
    </CardHeader>
  );
}

export function InterviewSchedulePanel({
  rows,
  loading,
  profileMap,
  profileDetailLinks,
  profileColors,
  onClose,
  onToggleQueueMode,
  placedIds,
}: {
  rows: SchedulePanelRow[];
  loading?: boolean;
  profileMap: Record<string, string>;
  profileDetailLinks?: Record<string, string>;
  profileColors?: Record<string, string>;
  onClose: () => void;
  onToggleQueueMode?: (
    row: SchedulePanelRow,
    mode: ScheduleQueueMode
  ) => void;
  /** Locally placed on calendar but not confirmed yet — stay in list, highlighted. */
  placedIds?: ReadonlySet<string>;
}) {
  const hasPendingPlacement = Boolean(placedIds && placedIds.size > 0);
  const sorted = [...rows].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );

  return (
    <div className="relative flex h-full min-h-0 flex-col p-px">
      <Card
        size="sm"
        className="flex h-full min-h-0 w-full flex-col gap-0 overflow-hidden pt-0"
      >
        <SchedulePanelHeader count={sorted.length} onClose={onClose} />

        <CardContent className="relative flex min-h-0 flex-1 flex-col overflow-hidden p-0">
          {loading ? (
            <div className="flex flex-1 items-center justify-center py-8">
              <Loader2Icon className="size-6 animate-spin text-muted-foreground" />
            </div>
          ) : sorted.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">
              No interviews to schedule
            </p>
          ) : (
            <ScrollArea className="min-h-0 flex-1">
              <ul className="flex flex-col gap-1.5 p-2">
                {sorted.map((row) => {
                  const placed = Boolean(placedIds?.has(row._id));
                  return (
                    <ScheduleDraggableItem
                      key={row._id}
                      row={row}
                      placed={placed}
                      dragLocked={hasPendingPlacement && !placed}
                      profileName={
                        profileMap[row.associatedProfile] ||
                        row.associatedProfile ||
                        "—"
                      }
                      profileDetailLink={
                        profileDetailLinks?.[row.associatedProfile]
                      }
                      profileColor={
                        profileColors?.[row.associatedProfile] ??
                        resolveProfileColor(row.associatedProfile)
                      }
                      onToggleQueueMode={onToggleQueueMode}
                    />
                  );
                })}
              </ul>
            </ScrollArea>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** Full list-item card shown under the pointer in DragOverlay. */
export function ScheduleDragOverlayCard({
  row,
  profileName,
  profileColor,
  pointerRef,
  dropBlocked,
}: {
  row: SchedulePanelRow;
  profileName: string;
  profileColor?: string | null;
  /** Live pointer — used to lock scale origin to the grab point inside this card. */
  pointerRef: MutableRefObject<{ x: number; y: number } | null>;
  /** True when hovering a past time region on the calendar. */
  dropBlocked?: boolean;
}) {
  const { over } = useDndContext();
  const overDelete = over?.id === SCHEDULE_DELETE_BIN_ID;
  const overCalendar = Boolean(parseCalendarDayDropId(over?.id)) && !overDelete;
  const rootRef = useRef<HTMLDivElement>(null);
  const [grabOrigin, setGrabOrigin] = useState<{ x: number; y: number } | null>(
    null
  );

  // Measure once at mount (scale = 1) so origin is in this card's local space,
  // not the active-node rect / Tailwind default center.
  useLayoutEffect(() => {
    const el = rootRef.current;
    const pointer = pointerRef.current;
    if (!el || !pointer) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    setGrabOrigin({
      x: pointer.x - rect.left,
      y: pointer.y - rect.top,
    });
  }, [pointerRef]);

  const ox = grabOrigin?.x ?? 0;
  const oy = grabOrigin?.y ?? 0;
  const scale = overDelete ? 0.42 : 1;

  return (
    <div
      ref={rootRef}
      className="relative box-border h-full w-full cursor-grabbing"
      style={{
        transformOrigin: "0 0",
        transform: `translate(${ox}px, ${oy}px) scale(${scale}) translate(${-ox}px, ${-oy}px)`,
        transition: grabOrigin
          ? "transform 200ms ease-out"
          : "none",
      }}
    >
      {overCalendar ? (
        <div
          className={cn(
            "pointer-events-none absolute bottom-full left-1/2 z-10 mb-2",
            "-translate-x-1/2 animate-bounce"
          )}
        >
          <div
            className={cn(
              "flex max-w-55 items-center gap-1.5 rounded-md border px-2.5 py-1.5",
              "text-[11px] font-medium leading-tight shadow-md",
              dropBlocked
                ? "border-destructive/50 bg-destructive text-destructive-foreground"
                : "border-primary/40 bg-primary text-primary-foreground"
            )}
          >
            {dropBlocked ? (
              <span>Can&apos;t drop in the past</span>
            ) : (
              <>
                <CalendarPlus className="size-3.5 shrink-0" aria-hidden />
                <span>Drop here to add to calendar</span>
              </>
            )}
          </div>
        </div>
      ) : null}
      <div
        className={cn(
          "flex h-full w-full items-stretch rounded-lg border border-border/80 bg-card shadow-lg ring-1",
          overDelete
            ? "border-destructive/60 ring-destructive/40 transition-colors duration-200"
            : dropBlocked && overCalendar
              ? "ring-destructive/40"
              : overCalendar
                ? "ring-primary/50"
                : "ring-primary/40"
        )}
      >
        <div className="flex shrink-0 items-center px-1.5 text-muted-foreground">
          <GripVertical className="size-4" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1 py-2 pr-2.5">
          <ScheduleItemCardContent
            row={row}
            profileName={profileName}
            profileColor={profileColor}
          />
        </div>
      </div>
    </div>
  );
}
