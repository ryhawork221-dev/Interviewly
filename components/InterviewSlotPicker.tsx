"use client";

import { format, isValid, parseISO } from "date-fns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { InterviewDetails } from "@/types";

const DURATION_PRESETS = [15, 30, 45, 60, 90] as const;
const MINUTE_CHOICES = [0, 15, 30, 45] as const;
const HOURS = Array.from({ length: 24 }, (_, i) => i);
const EMPTY_HOUR = "__none__";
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
    if (!value || value === EMPTY_HOUR) {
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
    <fieldset className="rounded-lg border border-border bg-muted/40 p-2.5">
      <legend className="px-0.5 text-xs font-semibold text-foreground">When &amp; duration</legend>
      <div className="mt-1.5 space-y-2">
        <Label className="block text-[11px] font-medium text-muted-foreground">
          <span className="mb-0.5 block">Date</span>
          <Input
            type="date"
            value={dateVal}
            onChange={(e) => onChange({ date: e.target.value || undefined })}
            className="cursor-pointer"
          />
        </Label>

        <div>
          <span className="mb-0.5 block text-[11px] font-medium text-muted-foreground">Time</span>
          <div className="flex flex-wrap items-center gap-1">
            <NativeSelect
              size="sm"
              className="h-8 w-18 shrink-0"
              aria-label="Hour"
              value={hourPart === null ? EMPTY_HOUR : String(hourPart)}
              onChange={(e) => onHourChange(e.target.value)}
            >
              <NativeSelectOption value={EMPTY_HOUR}>—</NativeSelectOption>
              {HOURS.map((h) => (
                <NativeSelectOption key={h} value={String(h)}>
                  {String(h).padStart(2, "0")}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <div className="inline-flex h-8 items-stretch gap-0.5 rounded-lg border border-input bg-background px-0.5">
              {MINUTE_CHOICES.map((m) => {
                const active = hourPart !== null && minutePart === m;
                return (
                  <Button
                    key={m}
                    type="button"
                    size="xs"
                    variant={active ? "default" : "ghost"}
                    onClick={() => onMinutePick(m)}
                    className="min-w-8 flex-1 px-1 tabular-nums"
                  >
                    {m}
                  </Button>
                );
              })}
            </div>
          </div>
        </div>

        <div>
          <span className="mb-0.5 block text-[11px] font-medium text-muted-foreground">Duration</span>
          <div className="flex flex-wrap items-center gap-1">
            {DURATION_PRESETS.map((mins) => (
              <Button
                key={mins}
                type="button"
                size="xs"
                variant={durationMinutes === mins ? "default" : "outline"}
                onClick={() => onChange({ durationMinutes: mins })}
                className="min-w-9 tabular-nums"
              >
                {mins}m
              </Button>
            ))}
            <Label className="flex h-8 items-center gap-1.5 rounded-lg border border-input bg-background px-2 text-[11px] text-muted-foreground">
              <span className="shrink-0">Other</span>
              <Input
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
                className="h-6 w-12 border-0 bg-transparent p-0 text-xs shadow-none focus-visible:ring-0"
              />
            </Label>
          </div>
        </div>
      </div>
    </fieldset>
  );
}
