"use client";

import { useEffect, useMemo, useState } from "react";
import type { InterviewDetails, InterviewWorkflowStatus } from "@/types";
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
import { endOfMonth } from "date-fns";
import { parseInterviewClock } from "@/lib/interviewTimeline";
import { profileDotClassNames } from "@/lib/profileTimelineColor";

const WEEKDAY_HEADERS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const;
const MAX_VISIBLE_EVENTS = 3;

export type MonthGridInterviewRow = {
  _id: string;
  associatedApplication: string;
  associatedProfile: string;
  associatedJob: { company: string; title: string; link: string } | null;
  interview?: InterviewDetails | null;
  status?: InterviewWorkflowStatus;
};

function formatMonthEventTime(time?: string | null): string {
  const p = parseInterviewClock(time);
  if (!p) return "";
  const h12 = p.h % 12 || 12;
  const ampm = p.h < 12 ? "am" : "pm";
  if (p.m === 0) return `${h12}${ampm}`;
  return `${h12}:${String(p.m).padStart(2, "0")}${ampm}`;
}

function eventTitle(row: MonthGridInterviewRow): string {
  const company = row.associatedJob?.company?.trim();
  const title = row.associatedJob?.title?.trim();
  if (company && title) return `${company} — ${title}`;
  return company || title || "Interview";
}

function eventSortKey(row: MonthGridInterviewRow): number {
  const p = parseInterviewClock(row.interview?.time);
  if (!p) return 9 * 60;
  return p.h * 60 + p.m;
}

const eventRowClassName = (inMonth: boolean, canceled?: boolean) =>
  [
    "flex w-full items-center gap-1 rounded px-0.5 py-px text-left text-[11px] leading-tight hover:bg-zinc-200/70 dark:hover:bg-zinc-800",
    inMonth ? "text-zinc-800 dark:text-zinc-100" : "text-zinc-400 dark:text-zinc-500",
    canceled ? "line-through opacity-70" : "",
  ].join(" ");

export function monthGridDateRange(selectedDay: Date): { dateFrom: string; dateTo: string } {
  const monthStart = monthStartDayKey(toDayKey(selectedDay));
  const monthEnd = toDayKey(endOfMonth(dayKeyToReferenceDate(monthStart)));
  return {
    dateFrom: startOfWeekDayKey(monthStart),
    dateTo: addDaysToDayKey(startOfWeekDayKey(monthEnd), 6),
  };
}

export function InterviewMonthGrid({
  selectedDay,
  onSelectDay,
  interviews,
  onSelectInterview,
}: {
  selectedDay: Date;
  onSelectDay: (day: Date) => void;
  interviews: MonthGridInterviewRow[];
  onSelectInterview: (row: MonthGridInterviewRow) => void;
}) {
  const monthStart = monthStartDayKey(toDayKey(selectedDay));
  const monthPrefix = monthStart.slice(0, 7);
  const monthEnd = toDayKey(endOfMonth(dayKeyToReferenceDate(monthStart)));
  const gridStart = startOfWeekDayKey(monthStart);
  const gridEnd = addDaysToDayKey(startOfWeekDayKey(monthEnd), 6);

  const [expandedDayKey, setExpandedDayKey] = useState<string | null>(null);

  useEffect(() => {
    setExpandedDayKey(null);
  }, [monthStart]);

  const dayKeys = useMemo(() => {
    const keys: string[] = [];
    for (let k = gridStart; k <= gridEnd; k = addDaysToDayKey(k, 1)) keys.push(k);
    return keys;
  }, [gridStart, gridEnd]);

  const byDay = useMemo(() => {
    const m = new Map<string, MonthGridInterviewRow[]>();
    for (const row of interviews) {
      const key = interviewDayKey(row.interview?.date);
      if (!key) continue;
      if (!m.has(key)) m.set(key, []);
      m.get(key)!.push(row);
    }
    for (const list of m.values()) {
      list.sort((a, b) => eventSortKey(a) - eventSortKey(b));
    }
    return m;
  }, [interviews]);

  const weekRows = useMemo(() => {
    const rows: string[][] = [];
    for (let i = 0; i < dayKeys.length; i += 7) {
      rows.push(dayKeys.slice(i, i + 7));
    }
    return rows;
  }, [dayKeys]);

  const todayKey = todayDayKey();
  const selectedKey = toDayKey(selectedDay);

  return (
    <div className="flex h-full min-h-0 min-w-[48rem] flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-950">
      <div className="grid shrink-0 grid-cols-7 border-b border-zinc-200 dark:border-zinc-800">
        {WEEKDAY_HEADERS.map((d) => (
          <div
            key={d}
            className="border-l border-zinc-100 px-2 py-2 text-center text-[11px] font-medium uppercase tracking-wide text-zinc-500 first:border-l-0 dark:border-zinc-800 dark:text-zinc-400"
          >
            {d}
          </div>
        ))}
      </div>

      <div
        className="grid min-h-0 flex-1"
        style={{ gridTemplateRows: `repeat(${weekRows.length}, minmax(0, 1fr))` }}
      >
        {weekRows.map((week) => (
          <div key={week[0]} className="grid min-h-0 grid-cols-7 border-b border-zinc-200 last:border-b-0 dark:border-zinc-800">
            {week.map((dayKey) => {
              const inMonth = dayKey.startsWith(monthPrefix);
              const isToday = dayKey === todayKey;
              const isSelected = dayKey === selectedKey;
              const dayEvents = byDay.get(dayKey) ?? [];
              const expanded = expandedDayKey === dayKey;
              const visible = expanded ? dayEvents : dayEvents.slice(0, MAX_VISIBLE_EVENTS);
              const more = dayEvents.length - MAX_VISIBLE_EVENTS;

              return (
                <div
                  key={dayKey}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectDay(dayKeyToReferenceDate(dayKey))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectDay(dayKeyToReferenceDate(dayKey));
                    }
                  }}
                  className={[
                    "relative flex min-h-[6.5rem] cursor-pointer flex-col overflow-hidden border-l border-zinc-100 px-1 pb-1 pt-1 first:border-l-0 dark:border-zinc-800",
                    isSelected ? "bg-blue-50/60 dark:bg-blue-950/25" : "hover:bg-zinc-50 dark:hover:bg-zinc-900/50",
                  ].join(" ")}
                >
                  <div className="mb-0.5 flex shrink-0 justify-end px-0.5">
                    <span
                      className={[
                        "flex h-7 w-7 items-center justify-center rounded-full text-sm tabular-nums",
                        isToday
                          ? "bg-blue-600 font-semibold text-white dark:bg-blue-500"
                          : inMonth
                            ? "font-medium text-zinc-800 dark:text-zinc-100"
                            : "text-zinc-400 dark:text-zinc-600",
                      ].join(" ")}
                    >
                      {formatDayKey(dayKey, { day: "numeric" })}
                    </span>
                  </div>

                  <ul
                    className={[
                      "flex min-h-0 flex-1 flex-col gap-px",
                      expanded ? "overflow-y-auto overscroll-contain" : "overflow-hidden",
                    ].join(" ")}
                  >
                    {visible.map((row) => {
                      const timeLabel = formatMonthEventTime(row.interview?.time);
                      const title = eventTitle(row);
                      const canceled = row.status === "canceled";
                      return (
                        <li key={row._id}>
                          <button
                            type="button"
                            title={`${timeLabel ? `${timeLabel} ` : ""}${title}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectInterview(row);
                            }}
                            className={eventRowClassName(inMonth, canceled)}
                          >
                            <span
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${profileDotClassNames(row.associatedProfile)}`}
                              aria-hidden
                            />
                            {timeLabel ? (
                              <span className="shrink-0 tabular-nums text-zinc-500 dark:text-zinc-400">
                                {timeLabel}
                              </span>
                            ) : null}
                            <span className="min-w-0 truncate">{title}</span>
                          </button>
                        </li>
                      );
                    })}
                    {!expanded && more > 0 ? (
                      <li>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setExpandedDayKey(dayKey);
                            onSelectDay(dayKeyToReferenceDate(dayKey));
                          }}
                          className={eventRowClassName(inMonth)}
                        >
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-400 dark:bg-zinc-500"
                            aria-hidden
                          />
                          <span className="min-w-0 truncate">{more} more</span>
                        </button>
                      </li>
                    ) : null}
                    {expanded && dayEvents.length > MAX_VISIBLE_EVENTS ? (
                      <li>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setExpandedDayKey(null);
                          }}
                          className={eventRowClassName(inMonth)}
                        >
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-400 dark:bg-zinc-500"
                            aria-hidden
                          />
                          <span className="min-w-0 truncate">Show less</span>
                        </button>
                      </li>
                    ) : null}
                  </ul>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
