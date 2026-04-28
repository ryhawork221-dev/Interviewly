"use client";

import { format, isValid, parseISO } from "date-fns";
import type { InterviewDetails } from "@/types";

const DURATION_PRESETS = [15, 30, 45, 60, 90] as const;
const MINUTE_CHOICES = [0, 15, 30, 45] as const;
const HOURS = Array.from({ length: 24 }, (_, i) => i);
const DEFAULT_HOUR_WHEN_MINUTE_FIRST = 9;

function toDateInputValue(raw?: string | null): string {
  if (!raw?.trim()) return "";
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = parseISO(s);
  return isValid(d) ? format(d, "yyyy-MM-dd") : "";
}

function snapMinute(m: number): (typeof MINUTE_CHOICES)[number] {
  let best: (typeof MINUTE_CHOICES)[number] = 0;
  let bestDist = 999;
  for (const c of MINUTE_CHOICES) {
    const d = Math.abs(c - m);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

function parseTimeParts(raw?: string | null): { hour: number | null; minute: (typeof MINUTE_CHOICES)[number] } {
  if (!raw?.trim()) return { hour: null, minute: 0 };
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return { hour: null, minute: 0 };
  const h = parseInt(m[1]!, 10);
  const min = parseInt(m[2]!, 10);
  if (!Number.isFinite(h) || h < 0 || h > 23) return { hour: null, minute: 0 };
  return { hour: h, minute: snapMinute(min) };
}

function formatTime(hour: number, minute: (typeof MINUTE_CHOICES)[number]): string {
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** Snap stored time to quarter minutes; drop invalid / empty. */
export function normalizeStoredInterviewTime(time?: string | null): string | undefined {
  const { hour, minute } = parseTimeParts(time);
  if (hour === null) return undefined;
  return formatTime(hour, minute);
}

interface InterviewSlotPickerProps {
  date?: string;
  time?: string;
  durationMinutes?: number;
  onChange: (next: Partial<Pick<InterviewDetails, "date" | "time" | "durationMinutes">>) => void;
}

/**
 * Date (native), hour + quarter-minute chips, duration presets.
 */
export function InterviewSlotPicker({ date, time, durationMinutes, onChange }: InterviewSlotPickerProps) {
  const dateVal = toDateInputValue(date);
  const { hour: hourPart, minute: minutePart } = parseTimeParts(time);
  const presetMatch = DURATION_PRESETS.includes(durationMinutes as (typeof DURATION_PRESETS)[number]);
  const showCustomDuration =
    durationMinutes != null && durationMinutes !== 0 && !presetMatch;

  const setTimeFromParts = (hour: number | null, minute: (typeof MINUTE_CHOICES)[number]) => {
    if (hour === null) {
      onChange({ time: undefined });
      return;
    }
    onChange({ time: formatTime(hour, minute) });
  };

  const onHourChange = (value: string) => {
    if (value === "") {
      setTimeFromParts(null, minutePart);
      return;
    }
    const h = parseInt(value, 10);
    if (!Number.isFinite(h) || h < 0 || h > 23) return;
    setTimeFromParts(h, minutePart);
  };

  const onMinutePick = (m: (typeof MINUTE_CHOICES)[number]) => {
    const h = hourPart ?? DEFAULT_HOUR_WHEN_MINUTE_FIRST;
    setTimeFromParts(h, m);
  };

  return (
    <fieldset className="rounded-lg border border-zinc-200 bg-zinc-50/80 p-2.5 dark:border-zinc-700 dark:bg-zinc-800/50">
      <legend className="px-0.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100">When &amp; duration</legend>
      <div className="mt-1.5 space-y-2">
        <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
          <span className="mb-0.5 block">Date</span>
          <input
            type="date"
            value={dateVal}
            onChange={(e) => onChange({ date: e.target.value || undefined })}
            className="w-full cursor-pointer rounded border border-zinc-300 bg-white px-2 py-1.5 text-sm text-zinc-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
          />
        </label>

        <div>
          <span className="mb-0.5 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">Time</span>
          <div className="flex flex-wrap items-center gap-1">
            <select
              value={hourPart === null ? "" : String(hourPart)}
              onChange={(e) => onHourChange(e.target.value)}
              className="h-8 shrink-0 rounded border border-zinc-300 bg-white px-1.5 text-sm dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
              aria-label="Hour"
            >
              <option value="">—</option>
              {HOURS.map((h) => (
                <option key={h} value={h}>
                  {String(h).padStart(2, "0")}
                </option>
              ))}
            </select>
            <div className="inline-flex h-8 items-stretch gap-0.5 rounded border border-zinc-300 bg-white px-0.5 dark:border-zinc-600 dark:bg-zinc-900">
              {MINUTE_CHOICES.map((m) => {
                const active = hourPart !== null && minutePart === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onMinutePick(m)}
                    className={`flex min-w-[2rem] flex-1 items-center justify-center rounded px-1 text-xs font-medium tabular-nums leading-none transition-colors ${
                      active
                        ? "bg-blue-600 text-white dark:bg-blue-500"
                        : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                    }`}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div>
          <span className="mb-0.5 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">Duration</span>
          <div className="flex flex-wrap items-center gap-1">
            {DURATION_PRESETS.map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => onChange({ durationMinutes: mins })}
                className={`box-border h-8 min-w-[2.25rem] rounded border px-2 text-[11px] font-medium tabular-nums leading-none transition-colors ${
                  durationMinutes === mins
                    ? "border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500"
                    : "border-zinc-300 bg-white text-zinc-700 hover:border-zinc-400 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                }`}
              >
                {mins}m
              </button>
            ))}
            <label className="flex h-8 items-center gap-1.5 rounded border border-zinc-300 bg-white px-2 text-[11px] text-zinc-600 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">
              <span className="shrink-0">Other</span>
              <input
                type="number"
                min={1}
                max={480}
                placeholder="min"
                value={showCustomDuration ? durationMinutes : ""}
                onChange={(e) => {
                  const v = e.target.value;
                  if (!v) {
                    onChange({ durationMinutes: undefined });
                    return;
                  }
                  const n = parseInt(v, 10);
                  if (Number.isFinite(n) && n >= 1) onChange({ durationMinutes: n });
                }}
                className="h-6 w-12 border-0 bg-transparent p-0 text-xs tabular-nums text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-0 dark:text-zinc-100"
              />
            </label>
          </div>
        </div>
      </div>
    </fieldset>
  );
}
