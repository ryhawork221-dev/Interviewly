"use client";

import { useEffect, useMemo, useState } from "react";
import { format, isSameDay, parseISO, startOfDay, subDays } from "date-fns";
import { CalendarIcon } from "lucide-react";
import type { DateRange } from "react-day-picker";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/format";
import { loadBidderStats, type BidderStats } from "@/lib/graphql/api";
import { resolveProfileColor } from "@/lib/profileTimelineColor";

const RANGE_PRESETS = [
  { id: "week", label: "A week", days: 7 },
  { id: "twoWeeks", label: "2 weeks", days: 14 },
  { id: "month", label: "A month", days: 30 },
] as const;

function rangeEndingToday(days: number): DateRange {
  const to = startOfDay(new Date());
  return { from: subDays(to, days - 1), to };
}

function defaultDateRange(): DateRange {
  return rangeEndingToday(14);
}

function toDateParam(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

function rangesMatch(a?: DateRange, b?: DateRange) {
  return Boolean(
    a?.from && a.to && b?.from && b.to && isSameDay(a.from, b.from) && isSameDay(a.to, b.to)
  );
}

export function BidderStatsChart() {
  const [stats, setStats] = useState<BidderStats | null>(null);
  const [error, setError] = useState("");
  const [dateRange, setDateRange] = useState<DateRange | undefined>(defaultDateRange);
  const [pickerOpen, setPickerOpen] = useState(false);

  const from = dateRange?.from ? toDateParam(dateRange.from) : "";
  const to = dateRange?.to ? toDateParam(dateRange.to) : "";
  const activePreset = RANGE_PRESETS.find((preset) =>
    rangesMatch(dateRange, rangeEndingToday(preset.days))
  );
  const rangeLabel =
    activePreset?.label ??
    (dateRange?.from && dateRange?.to
      ? `${formatDate(dateRange.from)} – ${formatDate(dateRange.to)}`
      : dateRange?.from
        ? formatDate(dateRange.from)
        : "Select a date range");

  useEffect(() => {
    if (!from || !to) return;
    let cancelled = false;
    void loadBidderStats({ from, to })
      .then((data) => {
        if (!cancelled) {
          setStats(data);
          setError("");
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load stats");
      });
    return () => {
      cancelled = true;
    };
  }, [from, to]);

  const chartConfig = useMemo<ChartConfig>(() => {
    if (!stats) return {};
    const config: ChartConfig = {
      total: { label: "Total", color: "var(--chart-1)" },
    };
    stats.profiles.forEach((profile, index) => {
      config[profile.profileId] = {
        label: profile.name,
        color: profile.color || resolveProfileColor(profile.profileId) || `var(--chart-${(index % 5) + 1})`,
      };
    });
    return config;
  }, [stats]);

  const chartData = useMemo(() => {
    if (!stats) return [];
    return stats.points.map((point) => {
      const row: Record<string, string | number> = {
        date: point.date,
        label: format(parseISO(point.date), "MMM d"),
        total: point.total,
      };
      for (const item of point.profiles) {
        row[item.profileId] = item.count;
      }
      return row;
    });
  }, [stats]);

  if (!stats) {
    if (error) {
      return <p className="text-sm text-destructive">{error}</p>;
    }
    return <Skeleton className="h-80 w-full rounded-xl" />;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Applied applications</CardTitle>
        <CardDescription>
          {stats.total} applied across {stats.profiles.length} associated profile
          {stats.profiles.length === 1 ? "" : "s"}.
        </CardDescription>
        <CardAction>
          <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
            <PopoverTrigger
              render={
                <Button variant="outline" className="min-w-48 justify-start font-normal" />
              }
            >
              <CalendarIcon className="size-4 text-muted-foreground" />
              <span className="truncate">{rangeLabel}</span>
            </PopoverTrigger>
            <PopoverContent className="w-auto flex-row gap-0 p-0" align="end">
              <div className="flex flex-col gap-1 border-r p-2">
                {RANGE_PRESETS.map((preset) => (
                  <Button
                    key={preset.id}
                    variant={activePreset?.id === preset.id ? "default" : "ghost"}
                    className="justify-start"
                    onClick={() => {
                      setDateRange(rangeEndingToday(preset.days));
                      setPickerOpen(false);
                    }}
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
              <Calendar
                autoFocus
                mode="range"
                numberOfMonths={2}
                captionLayout="dropdown"
                selected={dateRange}
                defaultMonth={dateRange?.from}
                onSelect={setDateRange}
                disabled={{ after: new Date() }}
              />
            </PopoverContent>
          </Popover>
        </CardAction>
      </CardHeader>
      <CardContent>
        {stats.profiles.length === 0 ? (
          <p className="text-sm text-muted-foreground">No associated profiles yet.</p>
        ) : (
          <ChartContainer config={chartConfig} className="aspect-auto h-80 w-full">
            <AreaChart data={chartData} margin={{ left: 8, right: 8 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={24} />
              <YAxis hide domain={[0, (dataMax: number) => dataMax * 1.5]} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Area
                dataKey="total"
                type="natural"
                stroke="var(--color-total)"
                fill="var(--color-total)"
                fillOpacity={0.08}
                strokeWidth={2}
                dot={false}
              />
              {stats.profiles.map((profile) => (
                <Area
                  key={profile.profileId}
                  dataKey={profile.profileId}
                  type="natural"
                  stroke={`var(--color-${profile.profileId})`}
                  fill={`var(--color-${profile.profileId})`}
                  fillOpacity={0.35}
                  stackId="profiles"
                />
              ))}
              <ChartLegend content={<ChartLegendContent />} />
            </AreaChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  );
}
