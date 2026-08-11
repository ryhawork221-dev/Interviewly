"use client";

import { Check, Copy, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
  type AvailabilityConfig,
  type AvailabilityDay,
  type AvailabilityInterviewLike,
  type AvailabilityMinDuration,
  type AvailabilityStartStep,
  computeAvailability,
  DEFAULT_AVAILABILITY_CONFIG,
  formatAvailabilityScript,
  minutesToTimeInputValue,
  resolveDefaultTimezoneLabel,
  timeInputValueToMinutes,
} from "@/lib/interviewAvailability";

const TIMEZONE_OPTIONS = [
  "EDT",
  "EST",
  "ET",
  "CDT",
  "CST",
  "MDT",
  "MST",
  "PDT",
  "PST",
  "UTC",
] as const;

const START_STEP_OPTIONS: AvailabilityStartStep[] = [15, 30];
const MIN_DURATION_OPTIONS: AvailabilityMinDuration[] = [15, 30, 60, 90];

export function InterviewAvailabilityPanel({
  dayKeys,
  interviews,
  onClose,
  onDaysChange,
}: {
  dayKeys: string[];
  interviews: AvailabilityInterviewLike[];
  onClose: () => void;
  onDaysChange?: (days: AvailabilityDay[]) => void;
}) {
  const [config, setConfig] = useState<AvailabilityConfig>(() => ({
    ...DEFAULT_AVAILABILITY_CONFIG,
    timezoneLabel: resolveDefaultTimezoneLabel(),
  }));
  const [copied, setCopied] = useState(false);

  const days: AvailabilityDay[] = useMemo(
    () =>
      computeAvailability({
        dayKeys,
        config,
        interviews,
      }),
    [dayKeys, config, interviews]
  );

  const script = useMemo(
    () => formatAvailabilityScript(days, config),
    [days, config]
  );

  useEffect(() => {
    onDaysChange?.(days);
  }, [days, onDaysChange]);

  useEffect(() => {
    return () => onDaysChange?.([]);
  }, [onDaysChange]);

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(t);
  }, [copied]);

  const patch = (partial: Partial<AvailabilityConfig>) => {
    setConfig((prev) => ({ ...prev, ...partial }));
  };

  const copyScript = async () => {
    try {
      await navigator.clipboard.writeText(script);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col p-px">
      <Card
        size="sm"
        className="flex h-full min-h-0 w-full flex-col gap-0 overflow-hidden"
      >
        <CardHeader className="shrink-0 flex items-center justify-between border-b [.border-b]:pb-3">
          <CardTitle>Availability</CardTitle>
          <CardAction className="self-center">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Close availability panel"
              onClick={onClose}
            >
              <X className="size-4" />
            </Button>
          </CardAction>
        </CardHeader>

        <CardContent className="flex min-h-0 flex-1 flex-col overflow-hidden p-0">
          <ScrollArea className="min-h-0 flex-1">
            <div className="flex flex-col gap-4 p-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="avail-start" className="text-xs text-muted-foreground">
                    Start time
                  </Label>
                  <input
                    id="avail-start"
                    type="time"
                    step={config.startStepMinutes * 60}
                    value={minutesToTimeInputValue(config.startMinutes)}
                    onChange={(e) => {
                      const mins = timeInputValueToMinutes(e.target.value);
                      if (mins != null) patch({ startMinutes: mins });
                    }}
                    className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="avail-end" className="text-xs text-muted-foreground">
                    End time
                  </Label>
                  <input
                    id="avail-end"
                    type="time"
                    step={config.startStepMinutes * 60}
                    value={minutesToTimeInputValue(config.endMinutes)}
                    onChange={(e) => {
                      const mins = timeInputValueToMinutes(e.target.value);
                      if (mins != null) patch({ endMinutes: mins });
                    }}
                    className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="min-w-0 space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Start step</Label>
                  <NativeSelect
                    size="sm"
                    className="w-full"
                    value={String(config.startStepMinutes)}
                    onChange={(e) =>
                      patch({
                        startStepMinutes: Number(e.target.value) as AvailabilityStartStep,
                      })
                    }
                  >
                    {START_STEP_OPTIONS.map((step) => (
                      <NativeSelectOption key={step} value={String(step)}>
                        {step}m
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
                <div className="min-w-0 space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Min duration</Label>
                  <NativeSelect
                    size="sm"
                    className="w-full"
                    value={String(config.minDurationMinutes)}
                    onChange={(e) =>
                      patch({
                        minDurationMinutes: Number(e.target.value) as AvailabilityMinDuration,
                      })
                    }
                  >
                    {MIN_DURATION_OPTIONS.map((dur) => (
                      <NativeSelectOption key={dur} value={String(dur)}>
                        {dur}m
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
                <div className="min-w-0 space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Timezone</Label>
                  <NativeSelect
                    size="sm"
                    className="w-full"
                    value={config.timezoneLabel}
                    onChange={(e) => patch({ timezoneLabel: e.target.value })}
                  >
                    {TIMEZONE_OPTIONS.map((tz) => (
                      <NativeSelectOption key={tz} value={tz}>
                        {tz}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
              </div>

              <Separator />

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Script
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={copied ? "Copied" : "Copy availability script"}
                    title={copied ? "Copied" : "Copy"}
                    onClick={() => void copyScript()}
                  >
                    {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                  </Button>
                </div>
                <pre className="whitespace-pre-wrap rounded-lg bg-muted/40 p-2.5 font-mono text-xs leading-relaxed text-foreground">
                  {script}
                </pre>
              </div>
            </div>
          </ScrollArea>
        </CardContent>
      </Card>
    </div>
  );
}
