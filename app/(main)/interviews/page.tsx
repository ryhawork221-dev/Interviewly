"use client";

import { addMonths, endOfMonth, startOfDay, subMonths } from "date-fns";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  InterviewCalendarTimeline,
  type TimelineInterviewRow,
  weekColumnDays,
} from "@/components/InterviewCalendarTimeline";
import { InterviewDescriptionSheet } from "@/components/InterviewDescriptionSheet";
import { InterviewMonthGrid, monthGridDateRange } from "@/components/InterviewMonthGrid";
import { VideoInterviewRecordingReminderDialog } from "@/components/VideoInterviewRecordingReminderDialog";
import {
  type InterviewDetails,
  type InterviewWorkflowStatus,
} from "@/types";
import { interviewDetailSlug } from "@/lib/interviewSlug";
import {
  addDaysToDayKey,
  dayKeyToReferenceDate,
  formatDayKey,
  interviewDayKey,
  monthStartDayKey,
  startOfWeekDayKey,
  todayDayKey,
  toDayKey,
} from "@/lib/appTimezone";
import { interviewInterviewerKey } from "@/lib/interviewMetrics";
import {
  interviewerCheckboxClassNames,
  profileCheckboxClassNames,
} from "@/lib/profileTimelineColor";
import { isVideoInterviewPlatform } from "@/lib/videoInterviewRecordingReminder";
import {
  loadInterviewerOptions,
  loadInterviews as loadInterviewsApi,
  loadProfileOptions,
} from "@/lib/graphql/api";

interface InterviewRow {
  _id: string;
  associatedApplication: string;
  associatedProfile: string;
  associatedJob: { company: string; title: string; link: string } | null;
  status: InterviewWorkflowStatus;
  interview?: InterviewDetails | null;
  applicationCreatedAt?: string;
  updatedAt: string;
}

const WEEKDAY_LABELS = ["S", "M", "T", "W", "T", "F", "S"] as const;

type CalendarPanelView = "month" | "week" | "day";

function isDayKey(raw: string | null | undefined): raw is string {
  return Boolean(raw && /^\d{4}-\d{2}-\d{2}$/.test(raw));
}

function parseViewport(raw: string | null | undefined): CalendarPanelView {
  if (raw === "day" || raw === "week" || raw === "month") return raw;
  return "week";
}

function selectedDayFromRange(viewport: CalendarPanelView, from: string): Date {
  if (viewport === "month") {
    return dayKeyToReferenceDate(monthStartDayKey(addDaysToDayKey(from, 14)));
  }
  return dayKeyToReferenceDate(from);
}

function rangeForViewportAndDay(
  viewport: CalendarPanelView,
  day: Date
): { from: string; to: string } {
  const key = toDayKey(day);
  if (viewport === "day") return { from: key, to: key };
  if (viewport === "week") {
    const start = startOfWeekDayKey(key);
    return { from: start, to: addDaysToDayKey(start, 6) };
  }
  const r = monthGridDateRange(day);
  return { from: r.dateFrom, to: r.dateTo };
}

const interviewToolbarShellClassName =
  "flex items-center rounded-lg border border-zinc-200 bg-zinc-50/80 p-0.5 dark:border-zinc-700 dark:bg-zinc-800/60";

const interviewToolbarControlClassName =
  "h-7 rounded-md bg-white px-2 text-xs font-semibold leading-none text-zinc-900 shadow-sm focus:outline-none focus:ring-1 focus:ring-zinc-400 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:ring-zinc-500";

function InterviewMonthCalendar({
  selectedDay,
  onSelectDay,
  countsByDayKey,
  compact = false,
}: {
  selectedDay: Date | null;
  onSelectDay: (day: Date) => void;
  countsByDayKey: Map<string, number>;
  compact?: boolean;
}) {
  const [visibleMonthKey, setVisibleMonthKey] = useState(() => monthStartDayKey(todayDayKey()));

  useEffect(() => {
    if (selectedDay) {
      setVisibleMonthKey(monthStartDayKey(toDayKey(selectedDay)));
    }
  }, [selectedDay]);

  const goToToday = () => {
    const todayKey = todayDayKey();
    setVisibleMonthKey(monthStartDayKey(todayKey));
    onSelectDay(dayKeyToReferenceDate(todayKey));
  };

  const monthRef = dayKeyToReferenceDate(visibleMonthKey);
  const monthEndKey = toDayKey(endOfMonth(monthRef));
  const monthPrefix = visibleMonthKey.slice(0, 7);
  const gridStartKey = startOfWeekDayKey(visibleMonthKey);
  const gridEndKey = addDaysToDayKey(startOfWeekDayKey(monthEndKey), 6);
  const days: string[] = [];
  for (let k = gridStartKey; k <= gridEndKey; k = addDaysToDayKey(k, 1)) {
    days.push(k);
  }

  return (
    <div
      className={
        compact
          ? "w-full"
          : "rounded-xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-700 dark:bg-zinc-900"
      }
    >
      <div
        className={
          compact
            ? "flex items-center justify-between px-1 py-1"
            : "flex items-center justify-between border-b border-zinc-100 px-2 py-2 dark:border-zinc-800"
        }
      >
        <button
          type="button"
          aria-label="Previous month"
          onClick={() =>
            setVisibleMonthKey(monthStartDayKey(toDayKey(subMonths(monthRef, 1))))
          }
          className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <div className="flex flex-col items-center gap-1">
          <div
            className={
              compact
                ? "text-sm font-medium text-zinc-900 dark:text-zinc-100"
                : "text-sm font-semibold text-zinc-900 dark:text-zinc-100"
            }
          >
            {formatDayKey(visibleMonthKey, { month: "long", year: "numeric" })}
          </div>
          {!compact ? (
            <button
              type="button"
              onClick={goToToday}
              className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-600 hover:bg-zinc-100 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
            >
              Today
            </button>
          ) : null}
        </div>
        <button
          type="button"
          aria-label="Next month"
          onClick={() =>
            setVisibleMonthKey(monthStartDayKey(toDayKey(addMonths(monthRef, 1))))
          }
          className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
      <div className={compact ? "px-0.5 pb-1 pt-1" : "px-2 pb-2 pt-2"}>
        <div
          className={[
            "mb-1 grid grid-cols-7 text-center font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400",
            compact ? "text-[10px]" : "text-[11px]",
          ].join(" ")}
        >
          {WEEKDAY_LABELS.map((d, i) => (
            <div key={`${d}-${i}`} className={compact ? "py-0.5" : "py-1"}>
              {d}
            </div>
          ))}
        </div>
        <div className={["grid grid-cols-7 text-center", compact ? "gap-y-0" : "gap-y-1"].join(" ")}>
          {days.map((dayKey) => {
            const inMonth = dayKey.startsWith(monthPrefix);
            const count = countsByDayKey.get(dayKey) ?? 0;
            const isSelected = selectedDay != null && toDayKey(selectedDay) === dayKey;
            const isToday = dayKey === todayDayKey();

            return (
              <button
                key={dayKey}
                type="button"
                onClick={() => {
                  onSelectDay(dayKeyToReferenceDate(dayKey));
                  if (!dayKey.startsWith(monthPrefix)) {
                    setVisibleMonthKey(monthStartDayKey(dayKey));
                  }
                }}
                aria-label={
                  count > 0
                    ? `${formatDayKey(dayKey, { month: "long", day: "numeric", year: "numeric" })}, ${count} interviews`
                    : formatDayKey(dayKey, { month: "long", day: "numeric", year: "numeric" })
                }
                className={[
                  "relative flex w-full flex-col items-center transition-colors",
                  compact
                    ? "h-8 justify-center rounded-full text-xs"
                    : "h-12 justify-between rounded-lg px-0.5 pb-1 pt-1 text-[13px]",
                  inMonth
                    ? "text-zinc-900 dark:text-zinc-100"
                    : "text-zinc-300 dark:text-zinc-600",
                  // Today: strong filled mark. Selected (not today): dimmed mark.
                  isToday
                    ? compact
                      ? "bg-blue-600 font-semibold text-white hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600"
                      : "bg-blue-600 font-semibold text-white hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600"
                    : isSelected
                      ? compact
                        ? "bg-blue-200 font-semibold text-blue-900 hover:bg-blue-300 dark:bg-blue-700/80 dark:text-blue-100 dark:hover:bg-blue-600/80"
                        : "bg-blue-200 font-semibold text-blue-900 hover:bg-blue-300 dark:bg-blue-700/80 dark:text-blue-100 dark:hover:bg-blue-600/80"
                      : "hover:bg-zinc-100 dark:hover:bg-zinc-800",
                ].join(" ")}
              >
                <span className="leading-none">{formatDayKey(dayKey, { day: "numeric" })}</span>
                {!compact ? (
                  count > 0 ? (
                    <span
                      className={[
                        "flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold leading-none",
                        isToday ? "bg-white text-red-600" : "bg-red-600 text-white",
                      ].join(" ")}
                    >
                      {count > 99 ? "99+" : count}
                    </span>
                  ) : (
                    <span className="h-4" aria-hidden />
                  )
                ) : count > 0 && !isToday ? (
                  <span
                    className={[
                      "absolute bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full",
                      isSelected ? "bg-blue-500/70" : "bg-blue-500",
                    ].join(" ")}
                    aria-hidden
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function CalendarFilterSection({
  title,
  items,
  hiddenIds,
  onToggle,
  colorForId,
  defaultOpen = true,
}: {
  title: string;
  items: { id: string; name: string; href?: string }[];
  hiddenIds: Set<string>;
  onToggle: (id: string) => void;
  colorForId: (id: string) => string;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="border-t border-zinc-200 pt-2 dark:border-zinc-700">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between rounded-md px-1 py-1.5 text-left text-sm font-medium text-zinc-800 hover:bg-zinc-100 dark:text-zinc-100 dark:hover:bg-zinc-800"
        aria-expanded={open}
      >
        <span>{title}</span>
        <svg
          className={["h-4 w-4 text-zinc-500 transition-transform", open ? "rotate-0" : "-rotate-90"].join(" ")}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden
        >
          <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open ? (
        <ul className="mt-0.5 space-y-0.5">
          {items.length === 0 ? (
            <li className="px-1 py-1 text-xs text-zinc-500 dark:text-zinc-400">None</li>
          ) : (
            items.map((item) => {
              const checked = !hiddenIds.has(item.id);
              const color = colorForId(item.id);
              const href = item.href?.trim();
              const externalHref = href
                ? /^(https?:|mailto:)/i.test(href)
                  ? href
                  : `https://${href}`
                : null;
              return (
                <li key={item.id}>
                  <div className="flex items-center gap-0.5 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800">
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-1 py-1 text-sm text-zinc-800 dark:text-zinc-200">
                      <input
                        type="checkbox"
                        className="sr-only"
                        checked={checked}
                        onChange={() => onToggle(item.id)}
                      />
                      <span
                        className={[
                          "flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border-2",
                          checked ? color : "border-zinc-400 bg-transparent dark:border-zinc-500",
                        ].join(" ")}
                        aria-hidden
                      >
                        {checked ? (
                          <svg className="h-2.5 w-2.5 text-white" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="3">
                            <path d="M3 8.5l3.5 3.5L13 4" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        ) : null}
                      </span>
                      <span className="min-w-0 truncate">{item.name}</span>
                    </label>
                    {externalHref ? (
                      <a
                        href={externalHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open ${item.name} profile`}
                        title="Open profile"
                        className="mr-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded text-zinc-400 hover:bg-zinc-200 hover:text-blue-600 dark:text-zinc-500 dark:hover:bg-zinc-700 dark:hover:text-blue-400"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" strokeLinecap="round" strokeLinejoin="round" />
                          <path d="M15 3h6v6" strokeLinecap="round" strokeLinejoin="round" />
                          <path d="M10 14L21 3" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </a>
                    ) : null}
                  </div>
                </li>
              );
            })
          )}
        </ul>
      ) : null}
    </div>
  );
}

function InterviewsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [interviews, setInterviews] = useState<InterviewRow[]>([]);
  const [profiles, setProfiles] = useState<
    { _id: string; detailLink?: string; profileName: string }[]
  >([]);
  const [interviewers, setInterviewers] = useState<{ _id: string; name: string }[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [calendarRefreshing, setCalendarRefreshing] = useState(false);
  const fetchGenRef = useRef(0);

  const paramViewport = searchParams.get("viewport");
  const paramFrom = searchParams.get("from");
  const paramTo = searchParams.get("to");
  const urlReady =
    (paramViewport === "day" || paramViewport === "week" || paramViewport === "month") &&
    isDayKey(paramFrom) &&
    isDayKey(paramTo) &&
    paramFrom <= paramTo;

  const calendarView = parseViewport(paramViewport);

  const fetchRange = useMemo(() => {
    if (urlReady) return { dateFrom: paramFrom, dateTo: paramTo };
    const today = todayDayKey();
    const start = startOfWeekDayKey(today);
    return { dateFrom: start, dateTo: addDaysToDayKey(start, 6) };
  }, [urlReady, paramFrom, paramTo]);

  const [selectedDay, setSelectedDay] = useState<Date>(() => {
    if (isDayKey(paramFrom)) return selectedDayFromRange(calendarView, paramFrom);
    return dayKeyToReferenceDate(todayDayKey());
  });
  const [hiddenInterviewerIds, setHiddenInterviewerIds] = useState<Set<string>>(() => new Set());
  const [hiddenProfileIds, setHiddenProfileIds] = useState<Set<string>>(() => new Set());
  const [selectedSlotRow, setSelectedSlotRow] = useState<TimelineInterviewRow | null>(null);
  const [videoReminderRow, setVideoReminderRow] = useState<TimelineInterviewRow | null>(null);

  // Fill missing/invalid URL params once (defaults to current week).
  useEffect(() => {
    if (urlReady) return;
    const today = todayDayKey();
    const r = rangeForViewportAndDay("week", dayKeyToReferenceDate(today));
    const params = new URLSearchParams();
    params.set("viewport", "week");
    params.set("from", r.from);
    params.set("to", r.to);
    router.replace(`/interviews?${params.toString()}`, { scroll: false });
  }, [urlReady, router]);

  const navigateCalendar = useCallback(
    (viewport: CalendarPanelView, day: Date) => {
      const r = rangeForViewportAndDay(viewport, day);
      setSelectedDay(day);
      const next = new URLSearchParams();
      next.set("viewport", viewport);
      next.set("from", r.from);
      next.set("to", r.to);
      const qs = next.toString();
      if (
        searchParams.get("viewport") === viewport &&
        searchParams.get("from") === r.from &&
        searchParams.get("to") === r.to
      ) {
        return;
      }
      router.replace(`/interviews?${qs}`, { scroll: false });
    },
    [router, searchParams]
  );

  // Back/forward / URL range change: keep selectedDay inside the visible range.
  useEffect(() => {
    if (!urlReady) return;
    setSelectedDay((prev) => {
      const key = toDayKey(prev);
      if (key >= fetchRange.dateFrom && key <= fetchRange.dateTo) return prev;
      return selectedDayFromRange(calendarView, fetchRange.dateFrom);
    });
  }, [urlReady, fetchRange.dateFrom, fetchRange.dateTo, calendarView]);

  const viewWeekStart = useMemo(
    () => dayKeyToReferenceDate(startOfWeekDayKey(fetchRange.dateFrom)),
    [fetchRange.dateFrom]
  );

  const weekRange = fetchRange;

  const loadInterviews = useCallback(
    (opts?: { dateFrom?: string; dateTo?: string; initial?: boolean }) => {
      const dateFrom = opts?.dateFrom ?? fetchRange.dateFrom;
      const dateTo = opts?.dateTo ?? fetchRange.dateTo;
      const initial = Boolean(opts?.initial);
      const gen = ++fetchGenRef.current;
      if (initial) setInitialLoading(true);
      else setCalendarRefreshing(true);

      return loadInterviewsApi({
        interviewsTab: true,
        pageSize: 5000,
        page: 1,
        dateFrom,
        dateTo,
      })
        .then((data) => {
          if (gen !== fetchGenRef.current) return;
          setInterviews((data.interviews ?? []) as unknown as InterviewRow[]);
        })
        .catch(() => {
          if (gen !== fetchGenRef.current) return;
          setInterviews([]);
        })
        .finally(() => {
          if (gen !== fetchGenRef.current) return;
          if (initial) setInitialLoading(false);
          setCalendarRefreshing(false);
        });
    },
    [fetchRange.dateFrom, fetchRange.dateTo]
  );

  const initialFetchDoneRef = useRef(false);
  useEffect(() => {
    if (!urlReady) return;
    const initial = !initialFetchDoneRef.current;
    initialFetchDoneRef.current = true;
    void loadInterviews({
      dateFrom: fetchRange.dateFrom,
      dateTo: fetchRange.dateTo,
      initial,
    });
  }, [loadInterviews, fetchRange.dateFrom, fetchRange.dateTo, urlReady]);

  useEffect(() => {
    loadProfileOptions().then(setProfiles).catch(() => { });
  }, []);

  useEffect(() => {
    loadInterviewerOptions()
      .then((data) => {
        if (Array.isArray(data)) setInterviewers(data);
      })
      .catch(() => { });
  }, []);

  const profileMap = Object.fromEntries(profiles.map((p) => [p._id, p.profileName || p._id]));
  const profileDetailLinks = useMemo(
    () => Object.fromEntries(profiles.map((p) => [p._id, p.detailLink ?? ""])),
    [profiles]
  );
  const interviewerMap = Object.fromEntries(interviewers.map((p) => [p._id, p.name || p._id]));

  const whoLabel = useCallback((iv: InterviewDetails | null | undefined): string => {
    if (!iv) return "—";
    if (iv.interviewerId && interviewerMap[iv.interviewerId]) return interviewerMap[iv.interviewerId];
    if (iv.who?.trim()) return iv.who.trim();
    return "—";
  }, [interviewerMap]);

  const intervieweeFilterItems = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of interviewers) {
      map.set(p._id, p.name?.trim() || p._id);
    }
    for (const row of interviews) {
      const key = interviewInterviewerKey(row.interview ?? undefined);
      if (!key || map.has(key)) continue;
      const label = whoLabel(row.interview);
      map.set(key, label !== "—" ? label : key);
    }
    return [...map.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [interviewers, interviews, whoLabel]);

  const profileFilterItems = useMemo(() => {
    const ids = new Set<string>();
    for (const row of interviews) {
      if (row.associatedProfile) ids.add(row.associatedProfile);
    }
    for (const p of profiles) ids.add(p._id);
    return [...ids]
      .map((id) => ({
        id,
        name: profileMap[id] || id,
        href: profileDetailLinks[id] || undefined,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [interviews, profiles, profileMap, profileDetailLinks]);

  const toggleHiddenInterviewer = useCallback((id: string) => {
    setHiddenInterviewerIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleHiddenProfile = useCallback((id: string) => {
    setHiddenProfileIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const listFilteredInterviews = useMemo(() => {
    return interviews.filter((row) => {
      const interviewerKey = interviewInterviewerKey(row.interview ?? undefined);
      if (interviewerKey && hiddenInterviewerIds.has(interviewerKey)) return false;
      if (hiddenProfileIds.has(row.associatedProfile)) return false;
      return true;
    });
  }, [interviews, hiddenInterviewerIds, hiddenProfileIds]);

  const countsByDayKey = useMemo(() => {
    const m = new Map<string, number>();
    for (const row of listFilteredInterviews) {
      const k = interviewDayKey(row.interview?.date);
      if (!k) continue;
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return m;
  }, [listFilteredInterviews]);

  const weekTimelineDays = useMemo(() => weekColumnDays(viewWeekStart), [viewWeekStart]);
  const dayTimelineDays = useMemo(() => [startOfDay(selectedDay)], [selectedDay]);

  const periodLabel = useMemo(() => {
    if (calendarView === "day") {
      return formatDayKey(toDayKey(selectedDay), {
        month: "long",
        day: "numeric",
        year: "numeric",
      });
    }
    if (calendarView === "month") {
      return formatDayKey(monthStartDayKey(toDayKey(selectedDay)), {
        month: "long",
        year: "numeric",
      });
    }
    const start = weekRange.dateFrom;
    const end = weekRange.dateTo;
    const startLabel = formatDayKey(start, { month: "short", day: "numeric" });
    const endLabel = formatDayKey(end, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    return `${startLabel} – ${endLabel}`;
  }, [calendarView, selectedDay, weekRange.dateFrom, weekRange.dateTo]);

  const onSelectDay = useCallback(
    (day: Date) => {
      navigateCalendar(calendarView, day);
    },
    [navigateCalendar, calendarView]
  );

  const goToToday = useCallback(() => {
    navigateCalendar(calendarView, dayKeyToReferenceDate(todayDayKey()));
  }, [navigateCalendar, calendarView]);

  const goPrevPeriod = useCallback(() => {
    const key = toDayKey(selectedDay);
    if (calendarView === "day") {
      navigateCalendar(calendarView, dayKeyToReferenceDate(addDaysToDayKey(key, -1)));
    } else if (calendarView === "month") {
      navigateCalendar(
        calendarView,
        dayKeyToReferenceDate(monthStartDayKey(toDayKey(subMonths(selectedDay, 1))))
      );
    } else {
      navigateCalendar(
        calendarView,
        dayKeyToReferenceDate(addDaysToDayKey(startOfWeekDayKey(key), -7))
      );
    }
  }, [calendarView, selectedDay, navigateCalendar]);

  const goNextPeriod = useCallback(() => {
    const key = toDayKey(selectedDay);
    if (calendarView === "day") {
      navigateCalendar(calendarView, dayKeyToReferenceDate(addDaysToDayKey(key, 1)));
    } else if (calendarView === "month") {
      navigateCalendar(
        calendarView,
        dayKeyToReferenceDate(monthStartDayKey(toDayKey(addMonths(selectedDay, 1))))
      );
    } else {
      navigateCalendar(
        calendarView,
        dayKeyToReferenceDate(addDaysToDayKey(startOfWeekDayKey(key), 7))
      );
    }
  }, [calendarView, selectedDay, navigateCalendar]);

  const openInterviewFromTimeline = useCallback((row: TimelineInterviewRow) => {
    router.push(`/interviews/${interviewDetailSlug(row.associatedApplication, row._id)}`);
  }, [router]);

  const handleSelectSlot = useCallback((row: TimelineInterviewRow) => {
    if (selectedSlotRow?._id === row._id && !videoReminderRow) {
      setSelectedSlotRow(null);
      return;
    }
    if (videoReminderRow?._id === row._id) {
      setVideoReminderRow(null);
      return;
    }
    if (isVideoInterviewPlatform(row.interview?.platform)) {
      setSelectedSlotRow(null);
      setVideoReminderRow(row);
      return;
    }
    setVideoReminderRow(null);
    setSelectedSlotRow(row);
  }, [selectedSlotRow, videoReminderRow]);

  const closeVideoReminder = useCallback(() => {
    setVideoReminderRow(null);
  }, []);

  const continueFromVideoReminder = useCallback(() => {
    if (!videoReminderRow) return;
    setSelectedSlotRow(videoReminderRow);
    setVideoReminderRow(null);
  }, [videoReminderRow]);

  const handleDescriptionSaved = useCallback((interviewId: string, description: string) => {
    setInterviews((prev) =>
      prev.map((row) => {
        if (row._id !== interviewId) return row;
        const iv = row.interview && typeof row.interview === "object" ? row.interview : {};
        return {
          ...row,
          interview: { ...iv, description },
        };
      })
    );
    setSelectedSlotRow((prev) =>
      prev && prev._id === interviewId
        ? {
          ...prev,
          interview: { ...(prev.interview ?? {}), description },
        }
        : prev
    );
  }, []);

  return (
    <div className="box-border flex h-full min-h-0 flex-col overflow-hidden px-4 py-3">
      {initialLoading ? (
        <p className="text-zinc-500">Loading...</p>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-[15rem_minmax(0,1fr)] gap-4 overflow-hidden">
          <aside className="min-h-0 w-60 overflow-x-hidden overflow-y-auto overscroll-contain space-y-3">
            <InterviewMonthCalendar
              selectedDay={selectedDay}
              onSelectDay={onSelectDay}
              countsByDayKey={countsByDayKey}
              compact
            />
            <CalendarFilterSection
              title="Interviewees"
              items={intervieweeFilterItems}
              hiddenIds={hiddenInterviewerIds}
              onToggle={toggleHiddenInterviewer}
              colorForId={interviewerCheckboxClassNames}
              defaultOpen
            />
            <CalendarFilterSection
              title="Profiles"
              items={profileFilterItems}
              hiddenIds={hiddenProfileIds}
              onToggle={toggleHiddenProfile}
              colorForId={profileCheckboxClassNames}
              defaultOpen
            />
          </aside>

          <section className="grid min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)] gap-3 overflow-hidden">
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={goToToday}
                className="h-8 rounded-full border border-zinc-300 bg-white px-3 text-sm font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
              >
                Today
              </button>
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  aria-label={
                    calendarView === "day"
                      ? "Previous day"
                      : calendarView === "month"
                        ? "Previous month"
                        : "Previous week"
                  }
                  onClick={goPrevPeriod}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                <button
                  type="button"
                  aria-label={
                    calendarView === "day"
                      ? "Next day"
                      : calendarView === "month"
                        ? "Next month"
                        : "Next week"
                  }
                  onClick={goNextPeriod}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>
              <div className="min-w-0 flex-1 text-base font-semibold text-zinc-900 dark:text-zinc-100 sm:text-lg">
                {periodLabel}
              </div>
              <div className={interviewToolbarShellClassName}>
                <select
                  aria-label="Calendar period"
                  value={calendarView}
                  onChange={(e) => {
                    const next = e.target.value as CalendarPanelView;
                    if (next === "month") setSelectedSlotRow(null);
                    navigateCalendar(next, selectedDay);
                  }}
                  className={`${interviewToolbarControlClassName} min-w-[96px] border-0`}
                >
                  <option value="day">Day</option>
                  <option value="week">Week</option>
                  <option value="month">Month</option>
                </select>
              </div>
            </div>
            <div className="relative min-h-0 min-w-0 overflow-hidden">
              {calendarRefreshing ? (
                <div
                  className="pointer-events-none absolute inset-0 z-40 bg-white/50 dark:bg-zinc-950/50"
                  aria-hidden
                />
              ) : null}
              {calendarView === "month" ? (
                <InterviewMonthGrid
                  selectedDay={selectedDay}
                  onSelectDay={onSelectDay}
                  interviews={listFilteredInterviews}
                  onSelectInterview={handleSelectSlot}
                />
              ) : null}
              {calendarView === "week" ? (
                <InterviewCalendarTimeline
                  mode="week"
                  columnDays={weekTimelineDays}
                  viewWeekStart={viewWeekStart}
                  onViewWeekStartChange={onSelectDay}
                  selectedDay={selectedDay}
                  onSelectDay={onSelectDay}
                  interviews={listFilteredInterviews}
                  profileMap={profileMap}
                  profileDetailLinks={profileDetailLinks}
                  whoLabel={whoLabel}
                  onOpenInterview={openInterviewFromTimeline}
                  selectedSlotId={selectedSlotRow?._id ?? videoReminderRow?._id ?? null}
                  onSelectSlot={handleSelectSlot}
                  hideHeader
                  fillHeight
                />
              ) : null}
              {calendarView === "day" ? (
                <InterviewCalendarTimeline
                  mode="day"
                  columnDays={dayTimelineDays}
                  viewWeekStart={viewWeekStart}
                  onViewWeekStartChange={onSelectDay}
                  selectedDay={selectedDay}
                  onSelectDay={onSelectDay}
                  interviews={listFilteredInterviews}
                  profileMap={profileMap}
                  profileDetailLinks={profileDetailLinks}
                  whoLabel={whoLabel}
                  onOpenInterview={openInterviewFromTimeline}
                  selectedSlotId={selectedSlotRow?._id ?? videoReminderRow?._id ?? null}
                  onSelectSlot={handleSelectSlot}
                  hideHeader
                  fillHeight
                />
              ) : null}
            </div>
          </section>
        </div>
      )}
      {selectedSlotRow ? (
        <InterviewDescriptionSheet
          row={selectedSlotRow}
          profileMap={profileMap}
          profileDetailLinks={profileDetailLinks}
          onClose={() => setSelectedSlotRow(null)}
          onOpenInterview={() => openInterviewFromTimeline(selectedSlotRow)}
          onSaved={(description) => handleDescriptionSaved(selectedSlotRow._id, description)}
        />
      ) : null}
      <VideoInterviewRecordingReminderDialog
        open={videoReminderRow != null}
        onContinue={continueFromVideoReminder}
        onClose={closeVideoReminder}
      />
    </div>
  );
}

export default function InterviewsPage() {
  return (
    <Suspense
      fallback={
        <div className="box-border flex h-full min-h-0 items-center px-4 py-3">
          <p className="text-zinc-500">Loading...</p>
        </div>
      }
    >
      <InterviewsPageContent />
    </Suspense>
  );
}
