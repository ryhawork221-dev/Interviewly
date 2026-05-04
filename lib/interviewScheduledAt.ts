import { format, isValid, parseISO } from "date-fns";

function normalizedDateYmd(dateStr: string | undefined | null): string | null {
  if (!dateStr?.trim()) return null;
  const s = dateStr.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = parseISO(s);
  return isValid(d) ? format(d, "yyyy-MM-dd") : null;
}

function normalizedTimeHm(timeStr: string | undefined | null): string {
  if (!timeStr?.trim()) return "00:00";
  const m = timeStr.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return "00:00";
  const h = parseInt(m[1]!, 10);
  const min = parseInt(m[2]!, 10);
  if (!Number.isFinite(h) || h < 0 || h > 23 || min < 0 || min > 59) return "00:00";
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

/**
 * Wall-clock instant from interview date + time (local `Date` parse, same date rules as slot picker).
 * Returns null when there is no schedulable date.
 */
export function interviewScheduledAtMs(
  interview: { date?: string; time?: string } | null | undefined
): number | null {
  if (!interview) return null;
  const day = normalizedDateYmd(interview.date);
  if (!day) return null;
  const hm = normalizedTimeHm(interview.time);
  const d = new Date(`${day}T${hm}:00`);
  const t = d.getTime();
  return Number.isNaN(t) ? null : t;
}
