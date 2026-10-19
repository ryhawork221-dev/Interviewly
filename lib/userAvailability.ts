import { appNowClock } from "@/lib/appTimezone";
import type { AvailabilityDay, AvailabilityFreeBlock } from "@/lib/interviewAvailability";

/** Stored ranges snap to this many minutes. Touching ranges merge into one block. */
export const AVAILABILITY_BLOCK_STEP = 30;
export const AVAILABILITY_NEW_BLOCK_MINUTES = 60;
const DAY_MINUTES = 24 * 60;
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 120;
const MAX_RANGES_PER_DAY = 24;

export type AvailabilityRange = {
  startMin: number;
  endMin: number;
};

/** One document per user. `days` is keyed by yyyy-MM-dd. */
export type UserAvailabilityObject = Record<string, AvailabilityRange[]>;

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function snapAvailabilityMinute(minutes: number): number {
  return Math.round(minutes / AVAILABILITY_BLOCK_STEP) * AVAILABILITY_BLOCK_STEP;
}

export function mergeAvailabilityRanges(ranges: AvailabilityRange[]): AvailabilityRange[] {
  const sorted = ranges
    .filter((range) => range.endMin - range.startMin >= AVAILABILITY_BLOCK_STEP)
    .map((range) => ({ startMin: range.startMin, endMin: range.endMin }))
    .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  const out: AvailabilityRange[] = [];
  for (const range of sorted) {
    const last = out[out.length - 1];
    if (last && range.startMin <= last.endMin) {
      last.endMin = Math.max(last.endMin, range.endMin);
    } else {
      out.push({ ...range });
    }
  }
  return out;
}

export function availabilityObjectToDays(days: UserAvailabilityObject): AvailabilityDay[] {
  return Object.entries(days)
    .map(([dayKey, free]) => ({ dayKey, free }))
    .filter((day) => day.free.length > 0)
    .sort((a, b) => a.dayKey.localeCompare(b.dayKey));
}

export function availabilityDaysToObject(days: AvailabilityDay[]): UserAvailabilityObject {
  const out: UserAvailabilityObject = {};
  for (const day of days) {
    const free = mergeAvailabilityRanges(day.free);
    if (free.length) out[day.dayKey] = free;
  }
  return out;
}

/**
 * Drop days before today and ranges that have already ended.
 * A range that is still open keeps its original start.
 */
export function stripPastAvailability(
  days: UserAvailabilityObject,
  now: { dayKey: string; minutesFromMidnight: number } = appNowClock()
): UserAvailabilityObject {
  const nowMin = Math.floor(now.minutesFromMidnight);
  const out: UserAvailabilityObject = {};
  for (const [dayKey, ranges] of Object.entries(days)) {
    if (!DAY_KEY.test(dayKey) || dayKey < now.dayKey) continue;
    const kept = ranges.filter((range) => dayKey > now.dayKey || range.endMin > nowMin);
    const merged = mergeAvailabilityRanges(kept);
    if (merged.length) out[dayKey] = merged;
  }
  return out;
}

/** Accept the object stored for a user and drop anything that is not a real range. */
export function parseAvailabilityObject(input: unknown): UserAvailabilityObject {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("Availability must be an object keyed by date.");
  }
  const entries = Object.entries(input as Record<string, unknown>);
  if (entries.length > MAX_DAYS) {
    throw new Error("Too many availability days.");
  }
  const out: UserAvailabilityObject = {};
  for (const [dayKey, raw] of entries) {
    if (!DAY_KEY.test(dayKey) || !Array.isArray(raw)) continue;
    const ranges: AvailabilityRange[] = [];
    for (const item of raw.slice(0, MAX_RANGES_PER_DAY)) {
      if (!item || typeof item !== "object") continue;
      const start = Number((item as { startMin?: unknown }).startMin);
      const end = Number((item as { endMin?: unknown }).endMin);
      if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
      const startMin = snapAvailabilityMinute(clamp(start, 0, DAY_MINUTES));
      const endMin = snapAvailabilityMinute(clamp(end, 0, DAY_MINUTES));
      if (endMin - startMin < AVAILABILITY_BLOCK_STEP) continue;
      ranges.push({ startMin, endMin });
    }
    const merged = mergeAvailabilityRanges(ranges);
    if (merged.length) out[dayKey] = merged;
  }
  return out;
}

export function replaceDayAvailability(
  days: AvailabilityDay[],
  dayKey: string,
  free: AvailabilityFreeBlock[]
): AvailabilityDay[] {
  const merged = mergeAvailabilityRanges(free);
  const next = days.filter((day) => day.dayKey !== dayKey);
  if (merged.length) next.push({ dayKey, free: merged });
  next.sort((a, b) => a.dayKey.localeCompare(b.dayKey));
  return next;
}

/**
 * Range painted from the press point to the pointer.
 * Both edges stay on a 30-minute grid, and the block starts at 30 minutes.
 */
export function paintAvailabilityRange(
  days: AvailabilityDay[],
  dayKey: string,
  anchorMin: number,
  pointerMin: number,
  merge: boolean,
  now: { dayKey: string; minutesFromMidnight: number } = appNowClock()
): AvailabilityDay[] | null {
  if (!DAY_KEY.test(dayKey) || dayKey < now.dayKey) return null;
  const anchor = clamp(anchorMin, 0, DAY_MINUTES);
  const pointer = clamp(pointerMin, 0, DAY_MINUTES);
  let startMin = snapAvailabilityMinute(Math.min(anchor, pointer));
  let endMin = snapAvailabilityMinute(Math.max(anchor, pointer));
  if (endMin - startMin < AVAILABILITY_BLOCK_STEP) {
    if (pointer >= anchor) {
      endMin = Math.min(DAY_MINUTES, startMin + AVAILABILITY_BLOCK_STEP);
    } else {
      startMin = Math.max(0, endMin - AVAILABILITY_BLOCK_STEP);
    }
  }
  if (endMin - startMin < AVAILABILITY_BLOCK_STEP) return null;
  if (dayKey === now.dayKey && endMin <= Math.floor(now.minutesFromMidnight)) return null;
  const existing = days.find((day) => day.dayKey === dayKey)?.free ?? [];
  if (!merge) {
    const next = days.filter((day) => day.dayKey !== dayKey);
    next.push({ dayKey, free: [...existing, { startMin, endMin }] });
    next.sort((a, b) => a.dayKey.localeCompare(b.dayKey));
    return next;
  }
  return replaceDayAvailability(days, dayKey, [...existing, { startMin, endMin }]);
}

/** Click on an empty future time adds one block, then merges it with anything it touches. */
export function addAvailabilityBlock(
  days: AvailabilityDay[],
  dayKey: string,
  rawStartMin: number,
  now: { dayKey: string; minutesFromMidnight: number } = appNowClock()
): AvailabilityDay[] | null {
  if (!DAY_KEY.test(dayKey) || dayKey < now.dayKey) return null;
  const startMin = clamp(snapAvailabilityMinute(rawStartMin), 0, DAY_MINUTES - AVAILABILITY_BLOCK_STEP);
  const endMin = Math.min(DAY_MINUTES, startMin + AVAILABILITY_NEW_BLOCK_MINUTES);
  if (endMin - startMin < AVAILABILITY_BLOCK_STEP) return null;
  if (dayKey === now.dayKey && endMin <= Math.floor(now.minutesFromMidnight)) return null;
  const existing = days.find((day) => day.dayKey === dayKey)?.free ?? [];
  return replaceDayAvailability(days, dayKey, [...existing, { startMin, endMin }]);
}

export function resizeAvailabilityBlock(
  days: AvailabilityDay[],
  dayKey: string,
  startMin: number,
  rawEndMin: number,
  merge: boolean
): AvailabilityDay[] {
  const day = days.find((row) => row.dayKey === dayKey);
  if (!day) return days;
  const current = day.free.find((range) => range.startMin === startMin);
  if (!current) return days;
  const endMin = clamp(
    snapAvailabilityMinute(rawEndMin),
    startMin + AVAILABILITY_BLOCK_STEP,
    DAY_MINUTES
  );
  const free = day.free.map((range) =>
    range.startMin === startMin ? { startMin, endMin } : { ...range }
  );
  if (!merge) {
    return days.map((row) => (row.dayKey === dayKey ? { ...row, free } : row));
  }
  return replaceDayAvailability(days, dayKey, free);
}

/** Shift a block in time, including onto another day. Duration stays the same. */
export function moveAvailabilityBlock(
  days: AvailabilityDay[],
  fromDayKey: string,
  fromStartMin: number,
  toDayKey: string,
  rawStartMin: number,
  merge: boolean
): AvailabilityDay[] {
  const source = days.find((day) => day.dayKey === fromDayKey);
  const block = source?.free.find((range) => range.startMin === fromStartMin);
  if (!block || !DAY_KEY.test(toDayKey)) return days;
  const duration = block.endMin - block.startMin;
  let startMin = snapAvailabilityMinute(rawStartMin);
  if (startMin < 0) startMin = 0;
  if (startMin + duration > DAY_MINUTES) startMin = DAY_MINUTES - duration;
  const nextRange = { startMin, endMin: startMin + duration };
  const stripped = days
    .map((day) =>
      day.dayKey === fromDayKey
        ? { ...day, free: day.free.filter((range) => range.startMin !== fromStartMin) }
        : day
    )
    .filter((day) => day.free.length > 0);
  const dest = stripped.find((day) => day.dayKey === toDayKey);
  const free = [...(dest?.free ?? []), nextRange];
  if (!merge) {
    const next = stripped.filter((day) => day.dayKey !== toDayKey);
    next.push({ dayKey: toDayKey, free });
    next.sort((a, b) => a.dayKey.localeCompare(b.dayKey));
    return next;
  }
  return replaceDayAvailability(stripped, toDayKey, free);
}

export function removeAvailabilityBlock(
  days: AvailabilityDay[],
  dayKey: string,
  startMin: number
): AvailabilityDay[] {
  const day = days.find((row) => row.dayKey === dayKey);
  if (!day) return days;
  return replaceDayAvailability(
    days,
    dayKey,
    day.free.filter((range) => range.startMin !== startMin)
  );
}
