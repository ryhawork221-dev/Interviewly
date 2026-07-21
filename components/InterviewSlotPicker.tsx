"use client";

import { useState } from "react";
import { format, isValid, parseISO } from "date-fns";
import { ChevronDownIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { InterviewDetails } from "@/types";

const DURATION_PRESETS = [15, 30, 45, 60, 90] as const;

function toDateInputValue(raw?: string | null): string {
  if (!raw?.trim()) return "";
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = parseISO(s);
  return isValid(d) ? format(d, "yyyy-MM-dd") : "";
}

function parseSelectedDate(raw?: string | null): Date | undefined {
  const value = toDateInputValue(raw);
  if (!value) return undefined;
  const d = parseISO(value);
  return isValid(d) ? d : undefined;
}

function toTimeInputValue(raw?: string | null): string {
  if (!raw?.trim()) return "";
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return "";
  const h = parseInt(m[1]!, 10);
  const min = parseInt(m[2]!, 10);
  if (!Number.isFinite(h) || h < 0 || h > 23 || !Number.isFinite(min) || min < 0 || min > 59) {
    return "";
  }
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

/** Normalize stored interview time to `HH:mm`; drop invalid / empty. */
export function normalizeStoredInterviewTime(time?: string | null): string | undefined {
  const value = toTimeInputValue(time);
  return value || undefined;
}

interface InterviewSlotPickerProps {
  date?: string;
  time?: string;
  durationMinutes?: number;
  onChange: (next: Partial<Pick<InterviewDetails, "date" | "time" | "durationMinutes">>) => void;
}

/**
 * Compact shadcn date + time controls, with duration presets on a separate row.
 */
export function InterviewSlotPicker({
  date,
  time,
  durationMinutes,
  onChange,
}: InterviewSlotPickerProps) {
  const [open, setOpen] = useState(false);
  const selectedDate = parseSelectedDate(date);
  const timeVal = toTimeInputValue(time);
  const presetMatch = DURATION_PRESETS.includes(
    durationMinutes as (typeof DURATION_PRESETS)[number],
  );
  const showCustomDuration =
    durationMinutes != null && durationMinutes !== 0 && !presetMatch;

  return (
    <div className="space-y-2">
      <FieldGroup className="flex-row gap-2">
        <Field className="min-w-0 flex-1 gap-1">
          <FieldLabel htmlFor="interview-date-picker" className="text-xs text-muted-foreground">
            Date
          </FieldLabel>
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger
              render={
                <Button
                  variant="outline"
                  id="interview-date-picker"
                  size="sm"
                  className="w-full justify-between font-normal"
                />
              }
            >
              {selectedDate ? format(selectedDate, "MMM d, yyyy") : "Select date"}
              <ChevronDownIcon data-icon="inline-end" className="size-3.5 opacity-60" />
            </PopoverTrigger>
            <PopoverContent className="w-auto overflow-hidden p-0" align="start">
              <Calendar
                mode="single"
                selected={selectedDate}
                captionLayout="dropdown"
                defaultMonth={selectedDate}
                onSelect={(next) => {
                  onChange({
                    date: next ? format(next, "yyyy-MM-dd") : undefined,
                  });
                  setOpen(false);
                }}
              />
            </PopoverContent>
          </Popover>
        </Field>
        <Field className="w-28 shrink-0 gap-1">
          <FieldLabel htmlFor="interview-time-picker" className="text-xs text-muted-foreground">
            Time
          </FieldLabel>
          <Input
            type="time"
            id="interview-time-picker"
            step={60}
            value={timeVal}
            onChange={(e) =>
              onChange({ time: e.target.value ? toTimeInputValue(e.target.value) || undefined : undefined })
            }
            className="h-7 appearance-none bg-background [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-calendar-picker-indicator]:appearance-none"
          />
        </Field>
      </FieldGroup>

      <div>
        <span className="mb-1 block text-xs font-medium text-muted-foreground">Duration</span>
        <div className="flex items-center gap-1">
          {DURATION_PRESETS.map((mins) => (
            <Button
              key={mins}
              type="button"
              size="xs"
              variant={durationMinutes === mins ? "default" : "outline"}
              onClick={() => onChange({ durationMinutes: mins })}
              className="min-w-0 flex-1 px-1 tabular-nums"
            >
              {mins}m
            </Button>
          ))}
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
            className="h-6 w-11 shrink-0 px-1 text-center text-xs tabular-nums"
            aria-label="Custom duration minutes"
          />
        </div>
      </div>
    </div>
  );
}
