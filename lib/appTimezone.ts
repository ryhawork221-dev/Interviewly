import { addDays, format, isValid, parseISO } from "date-fns";

/** App-wide wall clock for interviews (US Eastern). */
export const APP_TIMEZONE = "America/New_York";

const YMD_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const PARTS_FMT = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

const WEEKDAY_FMT = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TIMEZONE,
  weekday: "short",
});

const TZ_NAME_FMT = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TIMEZONE,
  timeZoneName: "short",
});

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function ymdFromParts(p: { y: number; mo: number; d: number }): string {
  return `${p.y}-${pad2(p.mo)}-${pad2(p.d)}`;
}

function partsInAppTz(d: Date): { y: number; mo: number; d: number; h: number; mi: number; s: number } {
  const bits = PARTS_FMT.formatToParts(d);
  const get = (type: string) => parseInt(bits.find((b) => b.type === type)?.value ?? "0", 10);
  return { y: get("year"), mo: get("month"), d: get("day"), h: get("hour"), mi: get("minute"), s: get("second") };
}

/** Calendar day key (yyyy-MM-dd) for an instant in US Eastern. */
export function toDayKey(d: Date): string {
  return YMD_FMT.format(d);
}

export function todayDayKey(): string {
  return toDayKey(new Date());
}

/** Normalize stored interview date to yyyy-MM-dd (interpreted as Eastern calendar day). */
export function interviewDayKey(raw?: string | null): string | null {
  if (!raw?.trim()) return null;
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const iso = parseISO(s);
  if (isValid(iso)) return toDayKey(iso);
  const fallback = new Date(s);
  return isValid(fallback) ? toDayKey(fallback) : null;
}

export function sameAppDay(a: Date, b: Date): boolean {
  return toDayKey(a) === toDayKey(b);
}

export function dateMatchesDayKey(d: Date, dayKey: string): boolean {
  return toDayKey(d) === dayKey;
}

export function appTzAbbrev(): string {
  try {
    return TZ_NAME_FMT.formatToParts(new Date()).find((p) => p.type === "timeZoneName")?.value ?? "ET";
  } catch {
    return "ET";
  }
}

/** e.g. `EDT June 4, Monday, 03:45:12 PM` for the navbar clock. */
export function formatNavbarClockLabel(now: Date = new Date()): string {
  const tz = appTzAbbrev();
  const monthDay = new Intl.DateTimeFormat("en-US", {
    timeZone: APP_TIMEZONE,
    month: "long",
    day: "numeric",
  }).format(now);
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: APP_TIMEZONE,
    weekday: "long",
  }).format(now);
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone: APP_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(now);
  return `${tz} ${monthDay}, ${weekday}, ${time}`;
}

export function appNowClock(): { dayKey: string; minutesFromMidnight: number } {
  const p = partsInAppTz(new Date());
  return {
    dayKey: ymdFromParts(p),
    minutesFromMidnight: p.h * 60 + p.mi + p.s / 60,
  };
}

/** Reference instant near noon on `dayKey` in Eastern (for date-fns addDays / formatting). */
export function dayKeyToReferenceDate(dayKey: string): Date {
  const m = dayKey?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return new Date();
  const y = parseInt(m[1]!, 10);
  const mo = parseInt(m[2]!, 10);
  const d = parseInt(m[3]!, 10);
  const target = dayKey;
  const start = Date.UTC(y, mo - 1, d - 1, 0, 0, 0);
  const end = Date.UTC(y, mo - 1, d + 2, 0, 0, 0);
  for (let t = start; t < end; t += 15 * 60 * 1000) {
    const p = partsInAppTz(new Date(t));
    if (ymdFromParts(p) === target && p.h === 12) return new Date(t);
  }
  for (let t = start; t < end; t += 15 * 60 * 1000) {
    const p = partsInAppTz(new Date(t));
    if (ymdFromParts(p) === target) return new Date(t);
  }
  return new Date(Date.UTC(y, mo - 1, d, 17, 0, 0));
}

export function addDaysToDayKey(dayKey: string, delta: number): string {
  return toDayKey(addDays(dayKeyToReferenceDate(dayKey), delta));
}

/** 23:59:59.999 on `dayKey` in US Eastern. */
export function endOfDayKeyMs(dayKey: string): number {
  const ref = dayKeyToReferenceDate(dayKey);
  const p = partsInAppTz(ref);
  const currentSec = p.h * 3600 + p.mi * 60 + p.s;
  const targetSec = 23 * 3600 + 59 * 60 + 59;
  return ref.getTime() + (targetSec - currentSec) * 1000 + 999;
}

export function endOfDayKeyIso(dayKey: string): string {
  return new Date(endOfDayKeyMs(dayKey)).toISOString();
}

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

/** Sunday-start week containing `dayKey`. */
export function startOfWeekDayKey(dayKey: string): string {
  const ref = dayKeyToReferenceDate(dayKey);
  const wd = WEEKDAY_FMT.format(ref);
  const idx = WEEKDAY_INDEX[wd] ?? 0;
  return addDaysToDayKey(dayKey, -idx);
}

export function weekDayKeys(weekStartKey: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDaysToDayKey(weekStartKey, i));
}

export function monthStartDayKey(dayKey: string): string {
  const m = dayKey.match(/^(\d{4})-(\d{2})-/);
  return m ? `${m[1]}-${m[2]}-01` : dayKey;
}

export function formatDayKey(dayKey: string, style: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: APP_TIMEZONE, ...style }).format(
    dayKeyToReferenceDate(dayKey)
  );
}

export function formatHourLabelApp(h: number): string {
  const d = new Date(2000, 0, 1, h, 0, 0);
  return format(d, "h a");
}

/** Epoch ms for Eastern wall-clock date + HH:mm on that calendar day. */
export function interviewWallClockMs(
  dateRaw?: string | null,
  timeRaw?: string | null
): number | null {
  const day = interviewDayKey(dateRaw);
  if (!day) return null;
  const m = (timeRaw?.trim() || "00:00").match(/^(\d{1,2}):(\d{2})/);
  const h = m ? Math.min(23, parseInt(m[1]!, 10)) : 0;
  const mi = m ? Math.min(59, parseInt(m[2]!, 10)) : 0;
  const ref = dayKeyToReferenceDate(day);
  const p = partsInAppTz(ref);
  const deltaMin = h * 60 + mi - (p.h * 60 + p.mi);
  const ms = ref.getTime() + deltaMin * 60 * 1000;
  return Number.isNaN(ms) ? null : ms;
}
