"use client";

import {
  format,
  startOfDay,
} from "date-fns";
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import {
  INTERVIEW_WORKFLOW_LABELS,
  type InterviewDetails,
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
import { profileRescheduledBorderClass, profileSlotClassNames } from "@/lib/profileTimelineColor";
import { ProfileNameLink } from "@/components/ProfileNameLink";

/** Pixels per hour row; slot heights scale with this (e.g. 30 min = HOUR_PX / 2). */
const HOUR_PX = 48;
const MIN_TOTAL_MIN = (TIMELINE_END_HOUR - TIMELINE_START_HOUR) * 60;
const GRID_HEIGHT_PX = MIN_TOTAL_MIN * (HOUR_PX / 60);
const POPOVER_W = 288;
const POPOVER_MAX_H = 340;

const SCROLL_INVISIBLE =
  "[scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden";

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

function useNowTick(ms: number) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

function useMounted() {
  const [m, setM] = useState(false);
  useEffect(() => setM(true), []);
  return m;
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
  const tone =
    variant === "filled"
      ? "border-white/75 text-white"
      : variant === "canceled"
        ? "border-zinc-500 text-zinc-700 dark:border-zinc-400 dark:text-zinc-200"
        : "border-zinc-500 text-zinc-800 dark:border-zinc-400 dark:text-zinc-100";
  return (
    <span
      className={`shrink-0 rounded-full border px-1 py-px text-[9px] font-semibold leading-none tabular-nums ${tone}`}
      title={`Round ${round}`}
    >
      {round}
    </span>
  );
}

function InterviewSlotDetailPopover({
  row,
  profileMap,
  profileDetailLinks,
  whoLabel,
  onClose,
  onOpenInterview,
  position,
}: {
  row: TimelineInterviewRow;
  profileMap: Record<string, string>;
  profileDetailLinks?: Record<string, string>;
  whoLabel: (iv: InterviewDetails | null | undefined) => string;
  onClose: () => void;
  onOpenInterview: (row: TimelineInterviewRow) => void;
  position: { top: number; left: number };
}) {
  const iv = row.interview;
  const name = profileMap[row.associatedProfile] ?? "Interview";
  const company = row.associatedJob?.company?.trim() || "—";
  const title = row.associatedJob?.title?.trim() || "—";
  const dur = defaultInterviewDurationMinutes(iv?.durationMinutes);

  return (
    <div
      data-slot-popover
      role="dialog"
      aria-modal="true"
      aria-labelledby="interview-slot-popover-title"
      className={`fixed z-[100] w-[min(calc(100vw-16px),18rem)] rounded-xl border border-zinc-200 bg-white p-3 text-sm shadow-xl dark:border-zinc-600 dark:bg-zinc-900 ${SCROLL_INVISIBLE}`}
      style={{
        top: position.top,
        left: position.left,
        maxHeight: POPOVER_MAX_H,
        overflowY: "auto",
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <h2
          id="interview-slot-popover-title"
          className="font-semibold leading-snug text-zinc-900 dark:text-zinc-100"
        >
          <ProfileNameLink
            profileId={row.associatedProfile}
            label={name}
            detailLink={profileDetailLinks?.[row.associatedProfile]}
            className="font-semibold leading-snug text-zinc-900 dark:text-zinc-100"
            linkClassName="text-sm font-semibold"
          />
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 rounded-md p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          aria-label="Close"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <dl className="mt-2 space-y-1.5 text-xs text-zinc-600 dark:text-zinc-300">
        <div>
          <dt className="font-medium text-zinc-500 dark:text-zinc-400">Company</dt>
          <dd>{company}</dd>
        </div>
        <div>
          <dt className="font-medium text-zinc-500 dark:text-zinc-400">Role</dt>
          <dd className="line-clamp-3">{title}</dd>
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          <span>
            <span className="font-medium text-zinc-500 dark:text-zinc-400">Date </span>
            {iv?.date ?? "—"}
          </span>
          <span>
            <span className="font-medium text-zinc-500 dark:text-zinc-400">Time </span>
            {iv?.time ?? "—"}
          </span>
          <span>
            <span className="font-medium text-zinc-500 dark:text-zinc-400">Duration </span>
            {dur} min
          </span>
        </div>
        <div>
          <dt className="font-medium text-zinc-500 dark:text-zinc-400">Who</dt>
          <dd>{whoLabel(iv)}</dd>
        </div>
        {row.status != null ? (
          <div>
            <dt className="font-medium text-zinc-500 dark:text-zinc-400">Interview status</dt>
            <dd>{INTERVIEW_WORKFLOW_LABELS[row.status]}</dd>
          </div>
        ) : null}
        {iv?.round !== undefined && iv?.round !== null && iv.round !== "" ? (
          <div>
            <dt className="font-medium text-zinc-500 dark:text-zinc-400">Round</dt>
            <dd>{String(iv.round)}</dd>
          </div>
        ) : null}
        {iv?.platform ? (
          <div>
            <dt className="font-medium text-zinc-500 dark:text-zinc-400">Platform</dt>
            <dd>{String(iv.platform)}</dd>
          </div>
        ) : null}
        {iv?.note?.trim() ? (
          <div>
            <dt className="font-medium text-zinc-500 dark:text-zinc-400">Note</dt>
            <dd className="whitespace-pre-wrap break-words text-zinc-700 dark:text-zinc-200">{iv.note.trim()}</dd>
          </div>
        ) : null}
      </dl>
      <div className="mt-3 flex gap-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
        <button
          type="button"
          onClick={() => {
            onOpenInterview(row);
            onClose();
          }}
          className="flex-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600"
        >
          Open interview
        </button>
      </div>
    </div>
  );
}

function computePopoverPosition(anchor: DOMRect): { top: number; left: number } {
  const w = Math.min(POPOVER_W, typeof window !== "undefined" ? window.innerWidth - 16 : POPOVER_W);
  let left = anchor.left + anchor.width / 2 - w / 2;
  const maxL = (typeof window !== "undefined" ? window.innerWidth : 400) - w - 8;
  left = Math.max(8, Math.min(left, maxL));

  let top = anchor.bottom + 8;
  if (typeof window !== "undefined" && top + POPOVER_MAX_H > window.innerHeight - 8) {
    top = Math.max(8, anchor.top - POPOVER_MAX_H - 8);
  }
  return { top, left };
}

export function InterviewCalendarTimeline({
  mode,
  columnDays,
  viewWeekStart,
  onViewWeekStartChange,
  selectedDay,
  onSelectDay,
  interviews,
  profileMap,
  profileDetailLinks,
  whoLabel,
  onOpenInterview,
  selectedSlotId = null,
  onSelectSlot,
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
  profileMap: Record<string, string>;
  profileDetailLinks?: Record<string, string>;
  whoLabel: (iv: InterviewDetails | null | undefined) => string;
  onOpenInterview: (row: TimelineInterviewRow) => void;
  /** When set, slot clicks open an external panel instead of the inline popover. */
  selectedSlotId?: string | null;
  onSelectSlot?: (row: TimelineInterviewRow) => void;
  /** Hide built-in Today / prev / next header when the parent page owns navigation. */
  hideHeader?: boolean;
  /** Stretch to fill parent height (scroll inside the grid). */
  fillHeight?: boolean;
}) {
  const now = useNowTick(60_000);
  const mounted = useMounted();
  const tz = useMemo(() => appTzAbbrev(), []);

  const [detail, setDetail] = useState<{ row: TimelineInterviewRow; position: { top: number; left: number } } | null>(
    null
  );

  const dayKey = useCallback((d: Date) => format(startOfDay(d), "yyyy-MM-dd"), []);

  const placedByCol = useMemo(() => eventsForColumns(columnDays, interviews), [columnDays, interviews]);

  const hours = useMemo(() => {
    const h: number[] = [];
    for (let x = TIMELINE_START_HOUR; x < TIMELINE_END_HOUR; x++) h.push(x);
    return h;
  }, []);

  const nowClock = useMemo(() => appNowClock(), [now]);

  const nowLine = useMemo(() => {
    const mins = nowClock.minutesFromMidnight;
    const startAbs = TIMELINE_START_HOUR * 60;
    const endAbs = TIMELINE_END_HOUR * 60;
    if (mins < startAbs || mins >= endAbs) return null;
    const rel = mins - startAbs;
    const topPx = (rel / 60) * HOUR_PX;
    return { topPx };
  }, [nowClock]);

  const weekStartKey = startOfWeekDayKey(toDayKey(viewWeekStart));
  const weekEndKey = addDaysToDayKey(weekStartKey, 6);
  const anchorDay = columnDays[0] ?? dayKeyToReferenceDate(todayDayKey());

  const goPrev = () => {
    setDetail(null);
    if (mode === "week") {
      onViewWeekStartChange(dayKeyToReferenceDate(addDaysToDayKey(weekStartKey, -7)));
    } else {
      onSelectDay(dayKeyToReferenceDate(addDaysToDayKey(toDayKey(anchorDay), -1)));
    }
  };

  const goNext = () => {
    setDetail(null);
    if (mode === "week") {
      onViewWeekStartChange(dayKeyToReferenceDate(addDaysToDayKey(weekStartKey, 7)));
    } else {
      onSelectDay(dayKeyToReferenceDate(addDaysToDayKey(toDayKey(anchorDay), 1)));
    }
  };

  const goToToday = () => {
    setDetail(null);
    onSelectDay(dayKeyToReferenceDate(todayDayKey()));
  };

  const useExternalSlotDetail = Boolean(onSelectSlot);

  const toggleSlotDetail = useCallback(
    (row: TimelineInterviewRow, anchorEl: HTMLElement) => {
      if (onSelectSlot) {
        onSelectSlot(row);
        return;
      }
      setDetail((prev) => {
        if (prev?.row._id === row._id) return null;
        const rect = anchorEl.getBoundingClientRect();
        return { row, position: computePopoverPosition(rect) };
      });
    },
    [onSelectSlot]
  );

  useEffect(() => {
    if (!detail || useExternalSlotDetail) return;
    const onDocDown = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el) return;
      if (el.closest("[data-slot-popover]")) return;
      if (el.closest("[data-interview-slot]")) return;
      setDetail(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDetail(null);
    };
    document.addEventListener("mousedown", onDocDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [detail, useExternalSlotDetail]);

  const slotSelectedClass = (id: string) =>
    selectedSlotId === id ? "ring-2 ring-blue-500 ring-offset-1 dark:ring-blue-400" : "";

  return (
    <div
      className={[
        "w-full overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-700 dark:bg-zinc-950",
        fillHeight ? "flex h-full min-h-0 flex-col" : "",
      ].join(" ")}
    >
      {!hideHeader ? (
      <div className="flex shrink-0 items-center gap-1 border-b border-zinc-100 px-2 py-2 dark:border-zinc-800">
        <button
          type="button"
          aria-label={mode === "week" ? "Previous week" : "Previous day"}
          onClick={goPrev}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <div className="min-w-0 flex-1 text-center text-xs font-semibold text-zinc-900 dark:text-zinc-100">
          {mode === "week" ? (
            <>
              <div>{formatDayKey(weekStartKey, { month: "short", day: "numeric" })}</div>
              <div className="font-normal text-zinc-500 dark:text-zinc-400">
                – {formatDayKey(weekEndKey, { month: "short", day: "numeric", year: "numeric" })}
              </div>
            </>
          ) : (
            <>
              <div>{formatDayKey(toDayKey(anchorDay), { weekday: "long" })}</div>
              <div className="font-normal text-zinc-500 dark:text-zinc-400">
                {formatDayKey(toDayKey(anchorDay), { month: "long", day: "numeric", year: "numeric" })}
              </div>
            </>
          )}
        </div>
        <button
          type="button"
          onClick={goToToday}
          className="shrink-0 rounded-md border border-zinc-200 bg-zinc-50 px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-zinc-600 hover:bg-zinc-100 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
        >
          Today
        </button>
        <button
          type="button"
          aria-label={mode === "week" ? "Next week" : "Next day"}
          onClick={goNext}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
      ) : null}

      <div
        className={[
          "min-h-0 min-w-0 overflow-auto",
          fillHeight ? "flex-1" : "max-h-[min(72vh,680px)]",
        ].join(" ")}
      >
        <div className="min-w-[48rem]">
          {/* Date bar — sticky on Y; corner + day headers stay visible while scrolling content */}
          <div className="sticky top-0 z-30 flex border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
            <div className="sticky left-0 z-40 flex w-11 shrink-0 items-end justify-center border-r border-zinc-200 bg-white pb-1 text-[10px] font-medium uppercase text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-500">
              {tz}
            </div>
            <div className={`grid min-w-0 flex-1 ${mode === "week" ? "grid-cols-7" : "grid-cols-1"}`}>
              {columnDays.map((day) => {
                const sel = selectedDay != null && sameAppDay(day, selectedDay);
                const today = dateMatchesDayKey(day, nowClock.dayKey);
                return (
                  <button
                    key={dayKey(day)}
                    type="button"
                    onClick={() => {
                      setDetail(null);
                      onSelectDay(startOfDay(day));
                    }}
                    className={[
                      "border-l border-zinc-100 px-0.5 py-2 text-center transition-colors first:border-l-0 dark:border-zinc-800",
                      sel
                        ? "bg-blue-50 dark:bg-blue-950/40"
                        : "bg-white hover:bg-zinc-50 dark:bg-zinc-950 dark:hover:bg-zinc-900/80",
                    ].join(" ")}
                  >
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                      {formatDayKey(toDayKey(day), { weekday: "short" })}
                    </div>
                    <div
                      className={[
                        "mx-auto mt-0.5 flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold tabular-nums",
                        today
                          ? "bg-blue-600 text-white dark:bg-blue-500"
                          : "text-zinc-900 dark:text-zinc-100",
                      ].join(" ")}
                    >
                      {formatDayKey(toDayKey(day), { day: "numeric" })}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex">
            {/* Time axis — sticky on X */}
            <div className="sticky left-0 z-20 w-11 shrink-0 border-r border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
              {hours.map((h) => (
                <div
                  key={h}
                  className="box-border flex items-start justify-end pr-1 pt-0 text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400"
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
                  const isTodayCol = dateMatchesDayKey(day, nowClock.dayKey);
                  const showNowHere = isTodayCol && nowLine != null;
                  return (
                    <div
                      key={dayKey(day)}
                      className="relative border-l border-zinc-100 first:border-l-0 dark:border-zinc-800"
                      style={{ minHeight: GRID_HEIGHT_PX }}
                    >
                      {hours.map((h) => (
                        <div
                          key={h}
                          className="box-border border-b border-zinc-100 dark:border-zinc-800/80"
                          style={{ height: HOUR_PX }}
                        />
                      ))}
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
                        const subtitle = "";
                        const round = slotRoundLabel(iv);
                        const palette = profileSlotClassNames(ev.row.associatedProfile);
                        const st = ev.row.status;
                        const isRescheduled = st === "rescheduled";
                        const isCanceled = st === "canceled";
                        const rb = profileRescheduledBorderClass(ev.row.associatedProfile);

                        const slotStyle: CSSProperties = {
                          top,
                          height,
                          left: `calc(${left}% + 1px)`,
                          width: `calc(${w}% - 2px)`,
                          boxSizing: "border-box",
                        };

                        if (isRescheduled) {
                          return (
                            <button
                              key={ev.row._id}
                              type="button"
                              data-interview-slot={ev.row._id}
                              aria-expanded={
                                useExternalSlotDetail
                                  ? selectedSlotId === ev.row._id
                                  : detail?.row._id === ev.row._id
                              }
                              aria-haspopup="dialog"
                              aria-label={`Rescheduled: ${headline}${round ? `, round ${round}` : ""}`}
                              title={`Rescheduled · ${headline}${round ? ` · Round ${round}` : ""}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleSlotDetail(ev.row, e.currentTarget);
                              }}
                              className={`absolute z-[5] min-h-0 overflow-hidden rounded-md border border-dashed bg-transparent px-0.5 text-left shadow-none hover:z-10 ${rb} ${slotSelectedClass(ev.row._id)}`}
                              style={slotStyle}
                            >
                              <span className="flex items-start justify-between gap-0.5">
                                <span className="line-clamp-2 min-w-0 flex-1 text-[10px] font-semibold leading-tight text-zinc-800 dark:text-zinc-100">
                                  {headline}
                                </span>
                                {round ? <SlotRoundBadge round={round} variant="outline" /> : null}
                              </span>
                              {subtitle ? (
                                <span className="block truncate text-[9px] text-zinc-600 dark:text-zinc-400">
                                  {subtitle}
                                </span>
                              ) : null}
                            </button>
                          );
                        }

                        if (isCanceled) {
                          return (
                            <button
                              key={ev.row._id}
                              type="button"
                              data-interview-slot={ev.row._id}
                              aria-expanded={
                                useExternalSlotDetail
                                  ? selectedSlotId === ev.row._id
                                  : detail?.row._id === ev.row._id
                              }
                              aria-haspopup="dialog"
                              aria-label={`Canceled: ${headline}${round ? `, round ${round}` : ""}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleSlotDetail(ev.row, e.currentTarget);
                              }}
                              className={`absolute z-[5] min-h-0 overflow-hidden rounded-md border border-zinc-500 bg-transparent px-0.5 text-left shadow-none hover:z-10 dark:border-zinc-400 ${slotSelectedClass(ev.row._id)}`}
                              style={slotStyle}
                            >
                              <span className="relative z-[1] flex items-start justify-between gap-0.5">
                                <span className="line-clamp-2 min-w-0 flex-1 text-[10px] font-semibold leading-tight text-zinc-700 line-through decoration-red-500 dark:text-zinc-200 dark:decoration-red-400">
                                  {headline}
                                </span>
                                {round ? <SlotRoundBadge round={round} variant="canceled" /> : null}
                              </span>
                              {subtitle ? (
                                <span className="relative z-[1] mt-0.5 block truncate text-[9px] text-zinc-600 line-through decoration-zinc-500 dark:text-zinc-400 dark:decoration-zinc-500">
                                  {subtitle}
                                </span>
                              ) : null}
                            </button>
                          );
                        }

                        return (
                          <button
                            key={ev.row._id}
                            type="button"
                            data-interview-slot={ev.row._id}
                            aria-expanded={
                              useExternalSlotDetail
                                ? selectedSlotId === ev.row._id
                                : detail?.row._id === ev.row._id
                            }
                            aria-haspopup="dialog"
                            aria-label={`${headline}${round ? `, round ${round}` : ""}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleSlotDetail(ev.row, e.currentTarget);
                            }}
                            className={`absolute z-[5] min-h-0 overflow-hidden rounded-md border px-0.5 text-left text-[10px] leading-tight text-white shadow-sm hover:z-10 ${palette} ${slotSelectedClass(ev.row._id)}`}
                            style={slotStyle}
                          >
                            <span className="flex items-start justify-between gap-0.5">
                              <span className="line-clamp-2 min-w-0 flex-1 font-semibold text-white">
                                {headline}
                              </span>
                              {round ? <SlotRoundBadge round={round} variant="filled" /> : null}
                            </span>
                            {subtitle ? (
                              <span className="block truncate text-white/85">{subtitle}</span>
                            ) : null}
                          </button>
                        );
                      })}
                      {showNowHere ? (
                        <div
                          className="pointer-events-none absolute left-0 right-0 z-[15]"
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

      {mounted && detail && !useExternalSlotDetail
        ? createPortal(
            <InterviewSlotDetailPopover
              row={detail.row}
              profileMap={profileMap}
              profileDetailLinks={profileDetailLinks}
              whoLabel={whoLabel}
              onClose={() => setDetail(null)}
              onOpenInterview={onOpenInterview}
              position={detail.position}
            />,
            document.body
          )
        : null}
    </div>
  );
}

export function weekColumnDays(viewWeekStart: Date): Date[] {
  const startKey = startOfWeekDayKey(toDayKey(viewWeekStart));
  return weekDayKeys(startKey).map(dayKeyToReferenceDate);
}
