import {
  addDaysToDayKey,
  appNowClock,
  appTzAbbrev,
  formatDayKey,
  interviewDayKey,
  interviewWallClockMs,
  startOfWeekDayKey,
} from "@/lib/appTimezone";
import {
  defaultInterviewDurationMinutes,
  interviewStartMinutesFromMidnight,
} from "@/lib/interviewTimeline";
import type { InterviewDetails, InterviewWorkflowStatus } from "@/types";

export type AvailabilityStartStep = 15 | 30;
export type AvailabilityMinDuration = 15 | 30 | 60 | 90;

export type AvailabilityConfig = {
  /** Minutes from midnight (workday start). */
  startMinutes: number;
  /** Minutes from midnight (workday end, exclusive of busy past this). */
  endMinutes: number;
  startStepMinutes: AvailabilityStartStep;
  minDurationMinutes: AvailabilityMinDuration;
  /** Label shown in the script (e.g. EDT). Free times are converted into this zone. */
  timezoneLabel: string;
};

/** Map UI timezone labels to IANA zones for script conversion. */
const TIMEZONE_LABEL_IANA: Record<string, string> = {
  EDT: "America/New_York",
  EST: "America/New_York",
  ET: "America/New_York",
  CDT: "America/Chicago",
  CST: "America/Chicago",
  MDT: "America/Denver",
  MST: "America/Denver",
  PDT: "America/Los_Angeles",
  PST: "America/Los_Angeles",
  UTC: "UTC",
};

export function ianaTimezoneForLabel(label: string): string {
  return TIMEZONE_LABEL_IANA[label.trim().toUpperCase()] ?? "America/New_York";
}

export const DEFAULT_AVAILABILITY_CONFIG: AvailabilityConfig = {
  startMinutes: 9 * 60,
  endMinutes: 17 * 60,
  startStepMinutes: 30,
  minDurationMinutes: 30,
  timezoneLabel: "EDT",
};

export type AvailabilityBusyBlock = {
  dayKey: string;
  startMin: number;
  endMin: number;
};

export type AvailabilityFreeBlock = {
  startMin: number;
  endMin: number;
};

export type AvailabilityDay = {
  dayKey: string;
  free: AvailabilityFreeBlock[];
};

export type AvailabilityInterviewLike = {
  status?: InterviewWorkflowStatus;
  interview?: InterviewDetails | null;
};

function ordinal(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export function formatMinutesClock(totalMin: number): string {
  const h24 = Math.floor(totalMin / 60) % 24;
  const m = totalMin % 60;
  const h12 = h24 % 12 || 12;
  const ampm = h24 < 12 ? "AM" : "PM";
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}

function ceilToStep(min: number, step: number): number {
  return Math.ceil(min / step) * step;
}

function floorToStep(min: number, step: number): number {
  return Math.floor(min / step) * step;
}

function mergeIntervals(intervals: AvailabilityFreeBlock[]): AvailabilityFreeBlock[] {
  if (intervals.length === 0) return [];
  const sorted = [...intervals].sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  const out: AvailabilityFreeBlock[] = [{ ...sorted[0]! }];
  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i]!;
    const last = out[out.length - 1]!;
    if (cur.startMin <= last.endMin) {
      last.endMin = Math.max(last.endMin, cur.endMin);
    } else {
      out.push({ ...cur });
    }
  }
  return out;
}

/** Interviews that occupy calendar time for availability extraction. */
export function isBusyForAvailability(status?: InterviewWorkflowStatus): boolean {
  return status !== "canceled" && status !== "rescheduled";
}

export function busyBlocksFromInterviews(
  interviews: AvailabilityInterviewLike[]
): AvailabilityBusyBlock[] {
  const blocks: AvailabilityBusyBlock[] = [];
  for (const row of interviews) {
    if (!isBusyForAvailability(row.status)) continue;
    const iv = row.interview;
    const dayKey = interviewDayKey(iv?.date);
    if (!dayKey) continue;
    const startMin = interviewStartMinutesFromMidnight(iv?.time);
    const duration = defaultInterviewDurationMinutes(iv?.durationMinutes);
    blocks.push({ dayKey, startMin, endMin: startMin + duration });
  }
  return blocks;
}

function freeForDay(
  dayKey: string,
  config: AvailabilityConfig,
  busy: AvailabilityBusyBlock[],
  now: { dayKey: string; minutesFromMidnight: number }
): AvailabilityFreeBlock[] {
  if (dayKey < now.dayKey) return [];

  let windowStart = config.startMinutes;
  const windowEnd = config.endMinutes;
  if (windowEnd <= windowStart) return [];

  if (dayKey === now.dayKey) {
    windowStart = Math.max(windowStart, Math.ceil(now.minutesFromMidnight));
  }
  if (windowStart >= windowEnd) return [];

  const dayBusy = busy
    .filter((b) => b.dayKey === dayKey)
    .map((b) => ({
      startMin: Math.max(b.startMin, windowStart),
      endMin: Math.min(b.endMin, windowEnd),
    }))
    .filter((b) => b.endMin > b.startMin)
    .sort((a, b) => a.startMin - b.startMin);

  const mergedBusy = mergeIntervals(dayBusy);

  const gaps: AvailabilityFreeBlock[] = [];
  let cursor = windowStart;
  for (const b of mergedBusy) {
    if (b.startMin > cursor) gaps.push({ startMin: cursor, endMin: b.startMin });
    cursor = Math.max(cursor, b.endMin);
  }
  if (cursor < windowEnd) gaps.push({ startMin: cursor, endMin: windowEnd });

  const step = config.startStepMinutes;
  const minDur = config.minDurationMinutes;
  const snapped: AvailabilityFreeBlock[] = [];
  for (const g of gaps) {
    const startMin = ceilToStep(g.startMin, step);
    const endMin = floorToStep(g.endMin, step);
    if (endMin - startMin >= minDur) {
      snapped.push({ startMin, endMin });
    }
  }
  return snapped;
}

/** Day keys from `from` through `to` inclusive (yyyy-MM-dd). */
export function dayKeysInRange(from: string, to: string): string[] {
  if (from > to) return [];
  const keys: string[] = [];
  let cur = from;
  while (cur <= to) {
    keys.push(cur);
    cur = addDaysToDayKey(cur, 1);
    if (keys.length > 62) break;
  }
  return keys;
}

function subtractBusy(
  free: AvailabilityFreeBlock[],
  busy: AvailabilityFreeBlock[]
): AvailabilityFreeBlock[] {
  let gaps = mergeIntervals(free);
  for (const block of mergeIntervals(busy)) {
    const next: AvailabilityFreeBlock[] = [];
    for (const gap of gaps) {
      if (block.endMin <= gap.startMin || block.startMin >= gap.endMin) {
        next.push(gap);
        continue;
      }
      if (block.startMin > gap.startMin) {
        next.push({ startMin: gap.startMin, endMin: block.startMin });
      }
      if (block.endMin < gap.endMin) {
        next.push({ startMin: block.endMin, endMin: gap.endMin });
      }
    }
    gaps = next;
  }
  return gaps;
}

/**
 * Script for saved availability: punch interview slots out of the saved blocks,
 * then keep only ranges that satisfy the start step and minimum duration.
 */
export function scriptDaysFromSavedAvailability(options: {
  days: AvailabilityDay[];
  config: AvailabilityConfig;
  interviews: AvailabilityInterviewLike[];
}): AvailabilityDay[] {
  const busy = busyBlocksFromInterviews(options.interviews);
  const step = options.config.startStepMinutes;
  const minDur = options.config.minDurationMinutes;
  return options.days
    .map((day) => {
      const dayBusy = busy
        .filter((block) => block.dayKey === day.dayKey)
        .map((block) => ({ startMin: block.startMin, endMin: block.endMin }));
      const open = subtractBusy(day.free, dayBusy);
      const snapped: AvailabilityFreeBlock[] = [];
      for (const gap of open) {
        const startMin = ceilToStep(gap.startMin, step);
        const endMin = floorToStep(gap.endMin, step);
        if (endMin - startMin >= minDur) snapped.push({ startMin, endMin });
      }
      return { dayKey: day.dayKey, free: mergeIntervals(snapped) };
    })
    .filter((day) => day.free.length > 0);
}

export function computeAvailability(options: {
  dayKeys: string[];
  config: AvailabilityConfig;
  interviews: AvailabilityInterviewLike[];
  now?: { dayKey: string; minutesFromMidnight: number };
}): AvailabilityDay[] {
  const now = options.now ?? appNowClock();
  const busy = busyBlocksFromInterviews(options.interviews);
  return options.dayKeys
    .filter((dayKey) => !isWeekendDayKey(dayKey))
    .map((dayKey) => ({
      dayKey,
      free: freeForDay(dayKey, options.config, busy, now),
    }))
    .filter((d) => d.free.length > 0);
}

function dayParts(dayKey: string): { weekday: string; day: number; month: string } {
  const weekday = formatDayKey(dayKey, { weekday: "short" });
  const day = parseInt(dayKey.slice(8, 10), 10);
  const month = formatDayKey(dayKey, { month: "short" });
  return { weekday, day, month };
}

function minutesToHhMm(totalMin: number): string {
  const h = Math.floor(totalMin / 60) % 24;
  const m = totalMin % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Convert app-timezone wall minutes on `dayKey` into minutes-from-midnight in `timeZone`. */
export function appMinutesInTimezone(
  dayKey: string,
  minutesFromMidnight: number,
  timeZone: string
): number {
  const ms = interviewWallClockMs(dayKey, minutesToHhMm(minutesFromMidnight));
  if (ms == null) return minutesFromMidnight;
  const bits = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(ms));
  const get = (type: string) =>
    parseInt(bits.find((b) => b.type === type)?.value ?? "0", 10);
  const h = get("hour") % 24;
  const mi = get("minute");
  return h * 60 + mi;
}

function formatFreeRanges(
  dayKey: string,
  free: AvailabilityFreeBlock[],
  timeZone: string
): string {
  return free
    .map((f) => {
      const start = appMinutesInTimezone(dayKey, f.startMin, timeZone);
      const end = appMinutesInTimezone(dayKey, f.endMin, timeZone);
      return `${formatMinutesClock(start)} – ${formatMinutesClock(end)}`;
    })
    .join(", ");
}

/** True for Saturday / Sunday in the app timezone. */
export function isWeekendDayKey(dayKey: string): boolean {
  const wd = formatDayKey(dayKey, { weekday: "short" });
  return wd === "Sat" || wd === "Sun";
}

/**
 * Script format:
 * Week 3rd, Aug:
 * Mon, 3rd: 9:00 AM – 11:00 AM, 2:00 PM – 6:00 PM
 */
export function formatAvailabilityScript(
  days: AvailabilityDay[],
  config: AvailabilityConfig
): string {
  if (days.length === 0) {
    return `No open availability (${config.timezoneLabel}).`;
  }

  const groups = new Map<string, AvailabilityDay[]>();
  for (const day of days) {
    const weekStart = startOfWeekDayKey(day.dayKey);
    const list = groups.get(weekStart) ?? [];
    list.push(day);
    groups.set(weekStart, list);
  }

  const timeZone = ianaTimezoneForLabel(config.timezoneLabel);
  const sections: string[] = [];
  for (const [weekStart, weekDays] of groups) {
    // Header uses Monday of the week (Sunday-start week → +1).
    const mondayKey = addDaysToDayKey(weekStart, 1);
    const { day, month } = dayParts(mondayKey);
    sections.push(`Week ${ordinal(day)}, ${month}:`);
    for (const d of weekDays) {
      const parts = dayParts(d.dayKey);
      sections.push(
        `${parts.weekday}, ${ordinal(parts.day)}: ${formatFreeRanges(d.dayKey, d.free, timeZone)}`
      );
    }
    sections.push("");
  }

  const body = sections.join("\n").trimEnd();
  return `${body}\n\n(${config.timezoneLabel})`;
}

export function resolveDefaultTimezoneLabel(): string {
  const abbrev = appTzAbbrev();
  if (/^EDT$/i.test(abbrev) || /^EST$/i.test(abbrev)) return abbrev;
  return "EDT";
}

export function minutesToTimeInputValue(totalMin: number): string {
  const h = Math.floor(totalMin / 60) % 24;
  const m = totalMin % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function timeInputValueToMinutes(value: string): number | null {
  const m = value.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = parseInt(m[1]!, 10);
  const mi = parseInt(m[2]!, 10);
  if (h < 0 || h > 23 || mi < 0 || mi > 59) return null;
  return h * 60 + mi;
}
