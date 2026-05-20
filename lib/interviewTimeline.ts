/** First hour shown in day/week timeline (US Eastern wall clock). */
export const TIMELINE_START_HOUR = 0;
/** Exclusive end hour (Eastern); 24 = full day through 11:59pm. */
export const TIMELINE_END_HOUR = 24;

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
  if (Number.isFinite(n) && n > 0) return Math.min(n, 8 * 60);
  return 60;
}
