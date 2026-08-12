/** First hour shown in day/week timeline (US Eastern wall clock). */
export const TIMELINE_START_HOUR = 0;
/** Exclusive end hour (Eastern); 24 = full day through 11:59pm. */
export const TIMELINE_END_HOUR = 24;

/** Pixels per hour row; slot heights scale with this (e.g. 30 min = HOUR_PX / 2). */
export const HOUR_PX = 60;

export const TIMELINE_TOTAL_MINUTES = (TIMELINE_END_HOUR - TIMELINE_START_HOUR) * 60;
export const TIMELINE_GRID_HEIGHT_PX = TIMELINE_TOTAL_MINUTES * (HOUR_PX / 60);

/** Default duration for schedule-panel → calendar drops. */
export const SCHEDULE_DROP_DURATION_MINUTES = 30;

/** Snap step for vertical move / drop start time. */
export const TIMELINE_SNAP_MINUTES = 15;

/** Minimum interview duration (minutes). */
export const INTERVIEW_DURATION_MIN_MINUTES = 10;

/** Duration edit / resize snap step (minutes). */
export const INTERVIEW_DURATION_STEP_MINUTES = 5;

export function parseInterviewClock(raw?: string | null): { h: number; m: number } | null {
  if (!raw?.trim()) return null;
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const h = parseInt(m[1]!, 10);
  const min = parseInt(m[2]!, 10);
  if (!Number.isFinite(h) || h < 0 || h > 23) return null;
  if (!Number.isFinite(min) || min < 0 || min > 59) return null;
  return { h, m: min };
}

/** Minutes from midnight for interview start; default 9:00 when time missing. */
export function interviewStartMinutesFromMidnight(time?: string | null): number {
  const p = parseInterviewClock(time);
  if (p) return p.h * 60 + p.m;
  return 9 * 60;
}

export function defaultInterviewDurationMinutes(stored?: number | null | string): number {
  if (stored === undefined || stored === null || (typeof stored === "string" && stored.trim() === "")) {
    return 60;
  }
  const n = typeof stored === "number" ? stored : Number(stored);
  if (Number.isFinite(n) && n > 0) {
    return Math.min(Math.max(n, INTERVIEW_DURATION_MIN_MINUTES), 8 * 60);
  }
  return 60;
}

/** Snap duration to the duration step and clamp to [min, 8h]. */
export function snapInterviewDurationMinutes(minutes: number): number {
  const snapped = snapMinutes(minutes, INTERVIEW_DURATION_STEP_MINUTES);
  return Math.max(
    INTERVIEW_DURATION_MIN_MINUTES,
    Math.min(8 * 60, snapped)
  );
}

export function minutesToTimeString(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function snapMinutes(
  minutes: number,
  step: number = TIMELINE_SNAP_MINUTES
): number {
  if (step <= 0) return minutes;
  return Math.round(minutes / step) * step;
}

/** Paint math: absolute minutes-from-midnight → { top, height } in the timeline grid. */
export function slotRectFromMinutes(
  absStartMinutes: number,
  durationMinutes: number
): { top: number; height: number; startMin: number; endMin: number } | null {
  const startAbs = TIMELINE_START_HOUR * 60;
  const endAbs = TIMELINE_END_HOUR * 60;
  const dur = Math.max(INTERVIEW_DURATION_MIN_MINUTES, durationMinutes);
  let absEnd = absStartMinutes + dur;
  if (absEnd <= absStartMinutes) {
    absEnd = absStartMinutes + INTERVIEW_DURATION_MIN_MINUTES;
  }

  const clipStart = Math.max(absStartMinutes, startAbs);
  const clipEnd = Math.min(absEnd, endAbs);
  if (clipEnd <= clipStart) return null;

  const startMin = clipStart - startAbs;
  const endMin = clipEnd - startAbs;
  return {
    startMin,
    endMin,
    top: (startMin / 60) * HOUR_PX,
    height: Math.max(((endMin - startMin) / 60) * HOUR_PX, 3),
  };
}

/**
 * Map a pointer Y within a day-column element to a snapped start time.
 * `columnEl` should be the relative day column body (not including sticky header).
 * `clientY` must be a viewport coordinate (e.g. `PointerEvent.clientY`) — do not
 * pass dnd-kit scroll-adjusted deltas; `getBoundingClientRect()` already reflects scroll.
 */
export function clientPointToSlot(opts: {
  columnEl: HTMLElement;
  clientY: number;
  dayKey: string;
  durationMinutes?: number;
}): { date: string; time: string; startMinutes: number } {
  const rect = opts.columnEl.getBoundingClientRect();
  const relY = opts.clientY - rect.top;
  const startAbs = TIMELINE_START_HOUR * 60;
  const endAbs = TIMELINE_END_HOUR * 60;
  const duration = opts.durationMinutes ?? SCHEDULE_DROP_DURATION_MINUTES;

  let absMin = startAbs + (relY / HOUR_PX) * 60;
  absMin = snapMinutes(absMin);
  // Keep the full slot (default duration) inside the day grid.
  const maxStart = endAbs - duration;
  absMin = Math.max(startAbs, Math.min(maxStart, absMin));
  absMin = snapMinutes(absMin);

  return {
    date: opts.dayKey,
    time: minutesToTimeString(absMin),
    startMinutes: absMin,
  };
}
