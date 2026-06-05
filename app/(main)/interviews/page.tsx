"use client";

import { addMonths, endOfMonth, format, startOfDay, subMonths } from "date-fns";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  InterviewCalendarTimeline,
  type TimelineInterviewRow,
  weekColumnDays,
} from "@/components/InterviewCalendarTimeline";
import { InterviewDescriptionSheet } from "@/components/InterviewDescriptionSheet";
import { JobTitleLink } from "@/components/JobTitleLink";
import { ProfileNameLink } from "@/components/ProfileNameLink";
import {
  INTERVIEW_TIMING_FILTER_LABELS,
  INTERVIEW_WORKFLOW_LABELS,
  type InterviewDetails,
  type InterviewTimingFilter,
  type InterviewWorkflowStatus,
} from "@/types";
import { applicationStageLabel } from "@/types";
import { interviewDetailSlug } from "@/lib/interviewSlug";
import {
  addDaysToDayKey,
  appTzAbbrev,
  dayKeyToReferenceDate,
  formatDayKey,
  interviewDayKey,
  monthStartDayKey,
  startOfWeekDayKey,
  todayDayKey,
  toDayKey,
} from "@/lib/appTimezone";
import {
  interviewInterviewerKey,
  matchesInterviewTimingFilter,
} from "@/lib/interviewMetrics";

interface InterviewRow {
  _id: string;
  associatedApplication: string;
  associatedProfile: string;
  associatedJob: { company: string; title: string; link: string } | null;
  stage: string;
  status: InterviewWorkflowStatus;
  interview?: InterviewDetails | null;
  applicationCreatedAt?: string;
  updatedAt: string;
}

function interviewStatusBadgeClass(status: InterviewWorkflowStatus): string {
  switch (status) {
    case "canceled":
      return "bg-zinc-300 text-zinc-900 dark:bg-zinc-600 dark:text-zinc-100";
    case "rescheduled":
      return "bg-amber-100 text-amber-950 dark:bg-amber-900/45 dark:text-amber-100";
    case "failed":
      return "bg-red-100 text-red-900 dark:bg-red-950/50 dark:text-red-200";
    case "pass":
      return "bg-sky-100 text-sky-900 dark:bg-sky-900/40 dark:text-sky-100";
    case "waiting_feedback":
      return "bg-violet-100 text-violet-900 dark:bg-violet-900/40 dark:text-violet-100";
    case "scheduling":
      return "bg-orange-100 text-orange-900 dark:bg-orange-900/40 dark:text-orange-100";
    default:
      return "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-200";
  }
}

/** Table display: YYYY/MM/DD when parseable, else trimmed raw or em dash. */
function formatInterviewDateTable(raw?: string | null): string {
  if (!raw?.trim()) return "—";
  const key = interviewDayKey(raw);
  if (key) return key.replace(/-/g, "/");
  return raw.trim();
}

function MonitorIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <rect width="20" height="14" x="2" y="3" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </svg>
  );
}

function PhoneHandsetIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <rect width="14" height="20" x="5" y="2" rx="2" ry="2" />
      <path d="M12 18h.01" />
    </svg>
  );
}

function PlatformCell({ iv }: { iv: InterviewDetails | null | undefined }) {
  const p = iv?.platform;
  const iconClass = "h-4 w-4 text-zinc-600 dark:text-zinc-400";
  if (p === "video") {
    return (
      <span className="inline-flex items-center justify-center" title="Video (PC)">
        💻
        <span className="sr-only">Video</span>
      </span>
    );
  }
  if (p === "phone") {
    return (
      <span className="inline-flex items-center justify-center" title="Phone">
        📞
        <span className="sr-only">Phone</span>
      </span>
    );
  }
  if (typeof p === "string" && p.trim()) {
    return (
      <span className="text-xs text-zinc-600 dark:text-zinc-400" title={p}>
        {p}
      </span>
    );
  }
  return <span className="text-zinc-400">—</span>;
}

const WEEKDAY_LABELS = ["S", "M", "T", "W", "T", "F", "S"] as const;

type CalendarPanelView = "month" | "week" | "day";

const interviewToolbarShellClassName =
  "flex items-center rounded-lg border border-zinc-200 bg-zinc-50/80 p-0.5 dark:border-zinc-700 dark:bg-zinc-800/60";

const interviewToolbarControlClassName =
  "h-7 rounded-md bg-white px-2 text-xs font-semibold leading-none text-zinc-900 shadow-sm focus:outline-none focus:ring-1 focus:ring-zinc-400 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:ring-zinc-500";

function InterviewMonthCalendar({
  selectedDay,
  onSelectDay,
  countsByDayKey,
}: {
  selectedDay: Date | null;
  onSelectDay: (day: Date) => void;
  countsByDayKey: Map<string, number>;
}) {
  const [visibleMonthKey, setVisibleMonthKey] = useState(() => monthStartDayKey(todayDayKey()));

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
    <div className="rounded-xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
      <div className="flex items-center justify-between border-b border-zinc-100 px-2 py-2 dark:border-zinc-800">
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
          <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {formatDayKey(visibleMonthKey, { month: "long", year: "numeric" })}
          </div>
          <button
            type="button"
            onClick={goToToday}
            className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-600 hover:bg-zinc-100 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
          >
            Today
          </button>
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
      <div className="px-2 pb-2 pt-2">
        <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
          {WEEKDAY_LABELS.map((d, i) => (
            <div key={`${d}-${i}`} className="py-1">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-y-1 text-center">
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
                  "relative flex h-12 w-full flex-col items-center justify-between rounded-lg px-0.5 pb-1 pt-1 text-[13px] transition-colors",
                  inMonth
                    ? "text-zinc-900 dark:text-zinc-100"
                    : "text-zinc-300 dark:text-zinc-600",
                  isSelected
                    ? "bg-blue-600 font-semibold text-white hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600"
                    : isToday
                      ? "font-semibold text-blue-700 ring-1 ring-blue-600 ring-inset dark:text-blue-300 dark:ring-blue-400"
                      : "hover:bg-zinc-100 dark:hover:bg-zinc-800",
                  !inMonth && !isSelected ? "hover:bg-zinc-50 dark:hover:bg-zinc-800/60" : "",
                ].join(" ")}
              >
                <span className="leading-none">{formatDayKey(dayKey, { day: "numeric" })}</span>
                {count > 0 ? (
                  <span
                    className={[
                      "flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold leading-none",
                      isSelected
                        ? "bg-white text-red-600"
                        : "bg-red-600 text-white",
                    ].join(" ")}
                  >
                    {count > 99 ? "99+" : count}
                  </span>
                ) : (
                  <span className="h-4" aria-hidden />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function InterviewsPage() {
  const router = useRouter();
  const [interviews, setInterviews] = useState<InterviewRow[]>([]);
  const [profiles, setProfiles] = useState<
    { _id: string; detailLink?: string; profile: { info: { name: string } } }[]
  >([]);
  const [interviewers, setInterviewers] = useState<{ _id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<Date | null>(() =>
    dayKeyToReferenceDate(todayDayKey())
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [interviewerFilter, setInterviewerFilter] = useState("");
  const [timingFilter, setTimingFilter] = useState<InterviewTimingFilter>("both");
  const [selectedSlotRow, setSelectedSlotRow] = useState<TimelineInterviewRow | null>(null);
  const [calendarView, setCalendarView] = useState<CalendarPanelView>("day");
  const [viewWeekStart, setViewWeekStart] = useState(() =>
    dayKeyToReferenceDate(startOfWeekDayKey(todayDayKey()))
  );

  useEffect(() => {
    if (selectedDay) {
      setViewWeekStart(dayKeyToReferenceDate(startOfWeekDayKey(toDayKey(selectedDay))));
    }
  }, [selectedDay]);

  const loadInterviews = useCallback((opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    return fetch("/api/interviews?interviewsTab=1&pageSize=5000&page=1")
      .then((r) => r.json())
      .then((data: { interviews?: InterviewRow[] }) => {
        setInterviews(data.interviews ?? []);
      })
      .catch(() => setInterviews([]))
      .finally(() => {
        if (!opts?.silent) setLoading(false);
      });
  }, []);

  useEffect(() => {
    void loadInterviews();
  }, [loadInterviews]);

  const deleteInterview = async (row: InterviewRow, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!confirm("Delete this interview? The application will stay; only this interview row is removed.")) return;
    const slug = interviewDetailSlug(row.associatedApplication, row._id);
    setDeletingId(row._id);
    try {
      const res = await fetch(`/api/interviews/${encodeURIComponent(slug)}`, { method: "DELETE" });
      if (res.ok) await loadInterviews({ silent: true });
    } finally {
      setDeletingId(null);
    }
  };

  useEffect(() => {
    fetch("/api/profiles")
      .then((r) => r.json())
      .then(setProfiles)
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetch("/api/interviewers")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) setInterviewers(data);
      })
      .catch(() => {});
  }, []);

  const profileMap = Object.fromEntries(profiles.map((p) => [p._id, p.profile?.info?.name ?? p._id]));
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

  const listFilteredInterviews = useMemo(() => {
    return interviews.filter((row) => {
      if (interviewerFilter) {
        const key = interviewInterviewerKey(row.interview ?? undefined);
        if (key !== interviewerFilter) return false;
      }
      if (!matchesInterviewTimingFilter(row.interview, timingFilter)) return false;
      return true;
    });
  }, [interviews, interviewerFilter, timingFilter]);

  const countsByDayKey = useMemo(() => {
    const m = new Map<string, number>();
    for (const row of listFilteredInterviews) {
      const k = interviewDayKey(row.interview?.date);
      if (!k) continue;
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return m;
  }, [listFilteredInterviews]);

  const filteredInterviews = useMemo(() => {
    if (!selectedDay) return listFilteredInterviews;
    const selKey = toDayKey(selectedDay);
    return listFilteredInterviews.filter(
      (row) => interviewDayKey(row.interview?.date) === selKey
    );
  }, [listFilteredInterviews, selectedDay]);

  const tableInterviews = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base = q ? listFilteredInterviews : filteredInterviews;
    if (!q) return base;
    return base.filter((row) => {
      const iv = row.interview;
      const hay = [
        row.associatedJob?.company,
        row.associatedJob?.title,
        profileMap[row.associatedProfile],
        row.associatedProfile,
        iv?.date,
        iv?.time,
        iv?.who,
        whoLabel(iv),
        row.stage,
        applicationStageLabel(row.stage),
        INTERVIEW_WORKFLOW_LABELS[row.status],
        iv?.round !== undefined && iv?.round !== null && String(iv.round),
        typeof iv?.platform === "string" ? iv.platform : "",
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [listFilteredInterviews, filteredInterviews, searchQuery, profileMap, whoLabel]);

  const weekTimelineDays = useMemo(() => weekColumnDays(viewWeekStart), [viewWeekStart]);
  const dayTimelineDays = useMemo(
    () => [startOfDay(selectedDay ?? new Date())],
    [selectedDay]
  );

  const openInterviewFromTimeline = useCallback((row: TimelineInterviewRow) => {
    router.push(`/interviews/${interviewDetailSlug(row.associatedApplication, row._id)}`);
  }, [router]);

  const handleSelectSlot = useCallback((row: TimelineInterviewRow) => {
    setSelectedSlotRow((prev) => (prev?._id === row._id ? null : row));
  }, []);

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
    <div className="mx-auto w-full max-w-[min(1920px,100%)] px-4 py-8 lg:px-8">
      <div className="mb-6">
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Scheduled and later interview stages (not in scheduling). Sorted by interview date, then time, ascending.
            {searchQuery.trim() ? (
              <>
                {" "}
                <span className="font-medium text-zinc-700 dark:text-zinc-300">
                  Search applies to all interviews (any date).
                </span>
              </>
            ) : selectedDay ? (
              <>
                {" "}
                Showing{" "}
                <span className="font-medium text-zinc-700 dark:text-zinc-300">
                  {formatDayKey(toDayKey(selectedDay), {
                    month: "long",
                    day: "numeric",
                    year: "numeric",
                  })}
                </span>
                {toDayKey(selectedDay) === todayDayKey() ? " (today)" : ""}. Calendar and times use{" "}
                {appTzAbbrev()} (US Eastern).
              </>
            ) : (
              <> Showing all dates.</>
            )}
          </p>
      </div>

      {loading ? (
        <p className="text-zinc-500">Loading...</p>
      ) : (
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <aside className="w-full shrink-0 space-y-3 lg:w-[28rem] lg:max-w-[28rem]">
            <div
              className={interviewToolbarShellClassName}
              role="tablist"
              aria-label="Calendar view"
            >
              {(
                [
                  { id: "month" as const, label: "Month" },
                  { id: "week" as const, label: "Week" },
                  { id: "day" as const, label: "Day" },
                ] as const
              ).map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={calendarView === id}
                  onClick={() => {
                    setCalendarView(id);
                    if (id === "month") setSelectedSlotRow(null);
                  }}
                  className={[
                    "flex h-7 flex-1 items-center justify-center rounded-md px-2 text-xs font-semibold leading-none transition-colors",
                    calendarView === id
                      ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-100"
                      : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100",
                  ].join(" ")}
                >
                  {label}
                </button>
              ))}
            </div>
            {calendarView === "month" ? (
              <InterviewMonthCalendar
                selectedDay={selectedDay}
                onSelectDay={setSelectedDay}
                countsByDayKey={countsByDayKey}
              />
            ) : null}
            {calendarView === "week" ? (
              <InterviewCalendarTimeline
                mode="week"
                columnDays={weekTimelineDays}
                viewWeekStart={viewWeekStart}
                onViewWeekStartChange={setViewWeekStart}
                selectedDay={selectedDay}
                onSelectDay={setSelectedDay}
                interviews={listFilteredInterviews}
                profileMap={profileMap}
                profileDetailLinks={profileDetailLinks}
                whoLabel={whoLabel}
                onOpenInterview={openInterviewFromTimeline}
                selectedSlotId={selectedSlotRow?._id ?? null}
                onSelectSlot={handleSelectSlot}
              />
            ) : null}
            {calendarView === "day" ? (
              <InterviewCalendarTimeline
                mode="day"
                columnDays={dayTimelineDays}
                viewWeekStart={viewWeekStart}
                onViewWeekStartChange={setViewWeekStart}
                selectedDay={selectedDay}
                onSelectDay={setSelectedDay}
                interviews={listFilteredInterviews}
                profileMap={profileMap}
                profileDetailLinks={profileDetailLinks}
                whoLabel={whoLabel}
                onOpenInterview={openInterviewFromTimeline}
                selectedSlotId={selectedSlotRow?._id ?? null}
                onSelectSlot={handleSelectSlot}
              />
            ) : null}
            {selectedDay ? (
              <button
                type="button"
                onClick={() => setSelectedDay(null)}
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                Show all dates
              </button>
            ) : null}
          </aside>

          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <div className="flex flex-wrap items-center justify-end gap-2">
              <div className={interviewToolbarShellClassName}>
                <select
                  aria-label="When"
                  value={timingFilter}
                  onChange={(e) => setTimingFilter(e.target.value as InterviewTimingFilter)}
                  className={`${interviewToolbarControlClassName} min-w-[132px] border-0`}
                >
                  {(Object.keys(INTERVIEW_TIMING_FILTER_LABELS) as InterviewTimingFilter[]).map(
                    (k) => (
                      <option key={k} value={k}>
                        {INTERVIEW_TIMING_FILTER_LABELS[k]}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div className={interviewToolbarShellClassName}>
                <select
                  aria-label="Interviewer"
                  value={interviewerFilter}
                  onChange={(e) => setInterviewerFilter(e.target.value)}
                  className={`${interviewToolbarControlClassName} min-w-[160px] border-0`}
                >
                  <option value="">All interviewers</option>
                  {interviewers.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name || p._id}
                    </option>
                  ))}
                </select>
              </div>
              <div className={`${interviewToolbarShellClassName} min-w-[200px] max-w-md sm:min-w-[13rem]`}>
                <input
                  type="search"
                  aria-label="Search interviews"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search…"
                  autoComplete="off"
                  className={`${interviewToolbarControlClassName} w-full border-0 font-normal placeholder:font-normal placeholder:text-zinc-400 dark:placeholder:text-zinc-500`}
                />
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <table className="w-full min-w-[1020px] text-left text-sm">
              <thead className="border-b border-zinc-200 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800">
                <tr>
                  <th className="whitespace-nowrap px-3 py-3 font-medium text-zinc-900 dark:text-zinc-100">
                    Date
                  </th>
                  <th className="px-3 py-3 font-medium text-zinc-900 dark:text-zinc-100">Time</th>
                  <th className="px-3 py-3 font-medium text-zinc-900 dark:text-zinc-100">Company</th>
                  <th className="px-3 py-3 font-medium text-zinc-900 dark:text-zinc-100">Job</th>
                  <th className="px-3 py-3 font-medium text-zinc-900 dark:text-zinc-100">Profile</th>
                  <th className="px-3 py-3 font-medium text-zinc-900 dark:text-zinc-100">Applied at</th>
                  <th className="px-3 py-3 font-medium text-zinc-900 dark:text-zinc-100">Stage</th>
                  <th className="px-3 py-3 font-medium text-zinc-900 dark:text-zinc-100">Interview</th>
                  <th className="px-3 py-3 font-medium text-zinc-900 dark:text-zinc-100">Round</th>
                  <th className="px-3 py-3 font-medium text-zinc-900 dark:text-zinc-100">Platform</th>
                  <th className="px-3 py-3 font-medium text-zinc-900 dark:text-zinc-100">Who</th>
                  <th className="px-3 py-3 font-medium text-zinc-900 dark:text-zinc-100">Actions</th>
                </tr>
              </thead>
              <tbody>
                {tableInterviews.map((row) => {
                  const iv = row.interview;
                  const href = `/interviews/${interviewDetailSlug(row.associatedApplication, row._id)}`;
                  return (
                    <tr
                      key={row._id}
                      tabIndex={0}
                      className="cursor-pointer border-b border-zinc-100 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800/80"
                      onClick={() => router.push(href)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          router.push(href);
                        }
                      }}
                    >
                      <td className="whitespace-nowrap px-3 py-3 tabular-nums text-zinc-800 dark:text-zinc-200">
                        {formatInterviewDateTable(iv?.date)}
                      </td>
                      <td className="px-3 py-3 text-zinc-800 dark:text-zinc-200">{iv?.time ?? "—"}</td>
                      <td className="px-3 py-3 text-zinc-900 dark:text-zinc-100">
                        {row.associatedJob?.company ?? "—"}
                      </td>
                      <td className="px-3 py-3">
                        <JobTitleLink
                          title={row.associatedJob?.title}
                          link={row.associatedJob?.link}
                          linkClassName="text-blue-600 hover:underline dark:text-blue-400"
                          onLinkClick={(e) => e.stopPropagation()}
                        />
                      </td>
                      <td className="px-3 py-3 text-zinc-700 dark:text-zinc-300">
                        <ProfileNameLink
                          profileId={row.associatedProfile}
                          label={profileMap[row.associatedProfile] ?? row.associatedProfile}
                          detailLink={profileDetailLinks[row.associatedProfile]}
                          className="text-zinc-700 dark:text-zinc-300"
                          onLinkClick={(e) => e.stopPropagation()}
                        />
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-zinc-600 dark:text-zinc-400">
                        {row.applicationCreatedAt
                          ? format(new Date(row.applicationCreatedAt), "MMM d, yyyy HH:mm")
                          : "—"}
                      </td>
                      <td className="px-3 py-3">
                        <span className="rounded bg-zinc-200 px-2 py-0.5 text-xs dark:bg-zinc-700">
                          {applicationStageLabel(row.stage)}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={[
                            "rounded px-2 py-0.5 text-xs",
                            interviewStatusBadgeClass(row.status),
                          ].join(" ")}
                        >
                          {INTERVIEW_WORKFLOW_LABELS[row.status]}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-zinc-700 dark:text-zinc-300">
                        {iv?.round !== undefined && iv?.round !== null && iv.round !== ""
                          ? iv.round
                          : "—"}
                      </td>
                      <td className="px-3 py-3 text-zinc-700 dark:text-zinc-300">
                        <PlatformCell iv={iv} />
                      </td>
                      <td className="px-3 py-3 text-zinc-700 dark:text-zinc-300">{whoLabel(iv)}</td>
                      <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          disabled={deletingId === row._id}
                          onClick={(e) => deleteInterview(row, e)}
                          className="rounded border border-red-200 bg-red-50 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70"
                        >
                          {deletingId === row._id ? "…" : "Delete"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {interviews.length === 0 && (
              <p className="p-8 text-center text-zinc-500">
                No interviews yet. Confirm an item on Schedule or add one from an application, then set date &amp;
                time on the interview page.
              </p>
            )}
            {interviews.length > 0 && listFilteredInterviews.length === 0 && (
              <p className="p-8 text-center text-zinc-500">No interviews match the selected filters.</p>
            )}
            {interviews.length > 0 &&
              listFilteredInterviews.length > 0 &&
              !searchQuery.trim() &&
              filteredInterviews.length === 0 && (
                <p className="p-8 text-center text-zinc-500">No interviews on this date.</p>
              )}
            {interviews.length > 0 &&
              listFilteredInterviews.length > 0 &&
              searchQuery.trim() &&
              tableInterviews.length === 0 && (
                <p className="p-8 text-center text-zinc-500">No interviews match your search.</p>
              )}
            </div>
          </div>
        </div>
      )}
      {selectedSlotRow ? (
        <InterviewDescriptionSheet
          row={selectedSlotRow}
          profileMap={profileMap}
          profileDetailLinks={profileDetailLinks}
          whoLabel={whoLabel}
          onClose={() => setSelectedSlotRow(null)}
          onOpenInterview={() => openInterviewFromTimeline(selectedSlotRow)}
          onSaved={(description) => handleDescriptionSaved(selectedSlotRow._id, description)}
        />
      ) : null}
    </div>
  );
}
