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
import { isInterviewPast } from "@/lib/interviewScheduledAt";
import { profileDotStyle, profileOutlineBorderStyle, resolveProfileColor } from "@/lib/profileTimelineColor";
import { InterviewDescriptionSheet } from "@/components/InterviewDescriptionSheet";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const WEEKDAY_HEADERS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const;
const MAX_VISIBLE_EVENTS = 3;

export type MonthGridInterviewRow = {
  _id: string;
  associatedApplication: string;
  associatedProfile: string;
  associatedJob: { company: string; title: string; link: string } | null;
  interview?: InterviewDetails | null;
  status?: InterviewWorkflowStatus;
  recordings?: string[] | null;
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

const eventRowClassName = (inMonth: boolean, canceled?: boolean, past?: boolean) =>
  cn(
    "h-auto w-full justify-start gap-1 rounded px-0.5 py-px text-left text-xs leading-tight font-normal",
    inMonth ? "text-foreground" : "text-muted-foreground",
    canceled && "line-through",
    past ? "opacity-60" : canceled && "opacity-70"
  );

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
  profileMap,
  profileDetailLinks,
  profileColors,
  onOpenInterview,
  onDescriptionSaved,
  onOpenRecording,
  onBeforeOpenSheet,
  selectedSlotId = null,
}: {
  selectedDay: Date;
  onSelectDay: (day: Date) => void;
  interviews: MonthGridInterviewRow[];
  profileMap: Record<string, string>;
  profileDetailLinks?: Record<string, string>;
  profileColors?: Record<string, string>;
  onOpenInterview: (row: MonthGridInterviewRow) => void;
  onDescriptionSaved: (interviewId: string, description: string) => void;
  onOpenRecording: (interviewId: string) => void;
  onBeforeOpenSheet?: (row: MonthGridInterviewRow, open: () => void) => boolean;
  selectedSlotId?: string | null;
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
    <div
      className="flex h-full min-h-0 min-w-3xl flex-col overflow-hidden rounded-xl border border-border bg-background"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="grid shrink-0 grid-cols-7 border-b border-border">
        {WEEKDAY_HEADERS.map((d) => (
          <div
            key={d}
            className="border-l border-border px-2 py-2 text-center text-xs font-medium uppercase tracking-wide text-muted-foreground first:border-l-0"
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
          <div key={week[0]} className="grid min-h-0 grid-cols-7 border-b border-border last:border-b-0">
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
                  className={cn(
                    "relative flex min-h-26 cursor-pointer flex-col overflow-hidden border-l border-border px-1 pb-1 pt-1 first:border-l-0",
                    isSelected ? "bg-primary/10" : "hover:bg-muted/50"
                  )}
                >
                  <div className="mb-0.5 flex shrink-0 justify-end px-0.5">
                    <span
                      className={cn(
                        "flex h-7 w-7 items-center justify-center rounded-full text-sm tabular-nums",
                        isToday
                          ? "bg-primary font-semibold text-primary-foreground"
                          : inMonth
                            ? "font-medium text-foreground"
                            : "text-muted-foreground"
                      )}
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
                      const rescheduled = row.status === "rescheduled";
                      const outlineStatus = canceled || rescheduled;
                      const past = isInterviewPast(row.interview);
                      const statusBubble =
                        past &&
                        row.status &&
                        (row.status === "waiting_feedback" ||
                          row.status === "failed" ||
                          row.status === "pass");
                      const selected = selectedSlotId === row._id;
                      const color = resolveProfileColor(
                        row.associatedProfile,
                        profileColors?.[row.associatedProfile],
                      );
                      return (
                        <li key={row._id}>
                          {past ? (
                            <Button
                              type="button"
                              variant="ghost"
                              title={`${timeLabel ? `${timeLabel} ` : ""}${title}${
                                statusBubble && row.status
                                  ? ` · ${
                                      row.status === "waiting_feedback"
                                        ? "Waiting"
                                        : row.status === "pass"
                                          ? "Pass"
                                          : "Failed"
                                    }`
                                  : ""
                              }`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenRecording(row._id);
                              }}
                              style={outlineStatus ? profileOutlineBorderStyle(color) : undefined}
                              className={cn(
                                eventRowClassName(inMonth, canceled, past && !statusBubble),
                                outlineStatus && "border-2 bg-transparent hover:bg-muted/40",
                                statusBubble && past && "opacity-100",
                                selected &&
                                  "ring-2 ring-blue-500 ring-offset-1 dark:ring-blue-400",
                              )}
                            >
                              <span
                                className="h-1.5 w-1.5 shrink-0 rounded-full"
                                style={profileDotStyle(color)}
                                aria-hidden
                              />
                              {timeLabel ? (
                                <span
                                  className={cn(
                                    "shrink-0 tabular-nums text-muted-foreground",
                                    past && statusBubble && "opacity-60"
                                  )}
                                >
                                  {timeLabel}
                                </span>
                              ) : null}
                              <span
                                className={cn(
                                  "min-w-0 truncate",
                                  past && statusBubble && "opacity-60"
                                )}
                              >
                                {title}
                              </span>
                              {statusBubble && row.status ? (
                                <span
                                  className={cn(
                                    "ml-auto shrink-0 rounded-full px-1 py-px text-[9px] font-semibold leading-none text-white",
                                    row.status === "pass" && "bg-emerald-500",
                                    row.status === "failed" && "bg-destructive",
                                    row.status === "waiting_feedback" && "bg-sky-500"
                                  )}
                                >
                                  {row.status === "waiting_feedback"
                                    ? "Waiting"
                                    : row.status === "pass"
                                      ? "Pass"
                                      : "Failed"}
                                </span>
                              ) : null}
                            </Button>
                          ) : (
                          <InterviewDescriptionSheet
                            row={row}
                            profileMap={profileMap}
                            profileDetailLinks={profileDetailLinks}
                            profileColors={profileColors}
                            onOpenInterview={() => onOpenInterview(row)}
                            onSaved={(description) =>
                              onDescriptionSaved(row._id, description)
                            }
                            onBeforeOpen={
                              onBeforeOpenSheet
                                ? (open) => onBeforeOpenSheet(row, open)
                                : undefined
                            }
                          >
                            <Button
                              type="button"
                              variant="ghost"
                              title={`${timeLabel ? `${timeLabel} ` : ""}${title}${
                                statusBubble && row.status
                                  ? ` · ${
                                      row.status === "waiting_feedback"
                                        ? "Waiting"
                                        : row.status === "pass"
                                          ? "Pass"
                                          : "Failed"
                                    }`
                                  : ""
                              }`}
                              onClick={(e) => e.stopPropagation()}
                              style={outlineStatus ? profileOutlineBorderStyle(color) : undefined}
                              className={cn(
                                eventRowClassName(inMonth, canceled, past && !statusBubble),
                                outlineStatus && "border-2 bg-transparent hover:bg-muted/40",
                                statusBubble && past && "opacity-100",
                                selected &&
                                  "ring-2 ring-blue-500 ring-offset-1 dark:ring-blue-400",
                              )}
                            >
                              <span
                                className="h-1.5 w-1.5 shrink-0 rounded-full"
                                style={profileDotStyle(color)}
                                aria-hidden
                              />
                              {timeLabel ? (
                                <span
                                  className={cn(
                                    "shrink-0 tabular-nums text-muted-foreground",
                                    past && statusBubble && "opacity-60"
                                  )}
                                >
                                  {timeLabel}
                                </span>
                              ) : null}
                              <span
                                className={cn(
                                  "min-w-0 truncate",
                                  past && statusBubble && "opacity-60"
                                )}
                              >
                                {title}
                              </span>
                              {statusBubble && row.status ? (
                                <span
                                  className={cn(
                                    "ml-auto shrink-0 rounded-full px-1 py-px text-[9px] font-semibold leading-none text-white",
                                    row.status === "pass" && "bg-emerald-500",
                                    row.status === "failed" && "bg-destructive",
                                    row.status === "waiting_feedback" && "bg-sky-500"
                                  )}
                                >
                                  {row.status === "waiting_feedback"
                                    ? "Waiting"
                                    : row.status === "pass"
                                      ? "Pass"
                                      : "Failed"}
                                </span>
                              ) : null}
                            </Button>
                          </InterviewDescriptionSheet>
                          )}
                        </li>
                      );
                    })}
                    {!expanded && more > 0 ? (
                      <li>
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={(e) => {
                            e.stopPropagation();
                            setExpandedDayKey(dayKey);
                            onSelectDay(dayKeyToReferenceDate(dayKey));
                          }}
                          className={eventRowClassName(inMonth)}
                        >
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground"
                            aria-hidden
                          />
                          <span className="min-w-0 truncate">{more} more</span>
                        </Button>
                      </li>
                    ) : null}
                    {expanded && dayEvents.length > MAX_VISIBLE_EVENTS ? (
                      <li>
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={(e) => {
                            e.stopPropagation();
                            setExpandedDayKey(null);
                          }}
                          className={eventRowClassName(inMonth)}
                        >
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground"
                            aria-hidden
                          />
                          <span className="min-w-0 truncate">Show less</span>
                        </Button>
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
