"use client";

import { useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { format, isSameDay, startOfDay, subDays, subMonths } from "date-fns";
import { CalendarIcon } from "lucide-react";
import type { DateRange } from "react-day-picker";
import {
  Bar,
  BarChart,
  CartesianGrid,
  XAxis,
} from "recharts";
import {
  APPLICATION_STATUSES,
  APPLICATION_STATUS_LABELS,
  DASHBOARD_INTERVIEW_WORKFLOW_STATUSES,
  INTERVIEW_WORKFLOW_LABELS,
  type ApplicationStatus,
} from "@/types";
import { ProfileNameLink } from "@/components/ProfileNameLink";
import { DataTable } from "@/components/data-table/data-table";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Card,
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
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import {
  loadBidderOptions,
  loadDashboardStats,
  loadProfileOptions,
  type BidderOption,
  type ProfileOption,
} from "@/lib/graphql/api";
import { formatDate } from "@/lib/format";
import { isAdminRole } from "@/lib/userRole";
import { cn } from "@/lib/utils";
import {
  type ColumnDef,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";

function DashboardSkeleton() {
  return (
    <div className="mx-auto max-h-full min-h-0 w-full max-w-6xl space-y-6 px-4 py-8">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-64 rounded-lg" />
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-48 rounded-lg" />
    </div>
  );
}

interface ChartDayRow {
  date: string;
  applying: number;
  applied: number;
  withheld: number;
  accepted: number;
  declinedCancelled: number;
}

interface ProfileBreakdown {
  profileId: string;
  name: string;
  detailLink?: string;
  color?: string | null;
  counts: Record<ApplicationStatus, number>;
  other: number;
  total: number;
}

interface IntervieweeMetricRow {
  intervieweeId: string;
  name: string;
  pass: number;
  failed: number;
  waiting_feedback: number;
  scheduled: number;
  rescheduled: number;
  canceled: number;
  otherWorkflow: number;
  total: number;
  roundCounts: number[];
  roundOther: number;
}

interface Stats {
  chart: ChartDayRow[];
  profileStatusBreakdown?: ProfileBreakdown[];
  intervieweeMetrics?: IntervieweeMetricRow[];
  intervieweeMetricsMeta?: {
    showOtherWorkflowColumn: boolean;
    maxInterviewRound: number;
    showRoundOtherColumn: boolean;
  };
}

const applicationsChartConfig = {
  applying: { label: "Applying", color: "#f59e0b" },
  applied: { label: "Applied", color: "#3b82f6" },
  withheld: { label: "Withheld", color: "#a855f7" },
  accepted: { label: "Accepted", color: "#22c55e" },
  declinedCancelled: { label: "Declined / Cancelled", color: "#ef4444" },
} satisfies ChartConfig;

const APPLICATION_CHART_STACKS = [
  "applying",
  "applied",
  "withheld",
  "accepted",
  "declinedCancelled",
] as const;

const RANGE_PRESETS = [
  { id: "week", label: "A week", days: 7 },
  { id: "twoWeeks", label: "2 weeks", days: 14 },
  { id: "month", label: "A month", months: 1 },
  { id: "twoMonths", label: "2 months", months: 2 },
  { id: "threeMonths", label: "3 months", months: 3 },
] as const;

function rangeFromPreset(preset: (typeof RANGE_PRESETS)[number]): DateRange {
  const to = startOfDay(new Date());
  if ("months" in preset) {
    return { from: subMonths(to, preset.months), to };
  }
  return { from: subDays(to, preset.days - 1), to };
}

function defaultDateRange(): DateRange {
  return rangeFromPreset(RANGE_PRESETS.find((preset) => preset.id === "month")!);
}

function toDateParam(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

function rangesMatch(a?: DateRange, b?: DateRange) {
  return Boolean(
    a?.from && a.to && b?.from && b.to && isSameDay(a.from, b.from) && isSameDay(a.to, b.to),
  );
}

function interviewRoundColumnLabel(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  const suffix = s[(v - 20) % 10] || s[v] || s[0];
  return `${n}${suffix}`;
}

const ROUND_GROUP_SEPARATOR = "border-l border-border";

function sumNumericFooter<T>(accessor: (row: T) => number) {
  return ({ table }: { table: { getRowModel: () => { rows: { original: T }[] } } }) => {
    const total = table.getRowModel().rows.reduce((sum, row) => sum + accessor(row.original), 0);
    return <span className="tabular-nums font-medium text-foreground">{total}</span>;
  };
}

export default function DashboardPage() {
  const { data: session, status: sessionStatus } = useSession();
  const isAdmin = sessionStatus === "authenticated" && isAdminRole(session?.user?.role);

  const [stats, setStats] = useState<Stats | null>(null);
  const [dateRange, setDateRange] = useState<DateRange | undefined>(defaultDateRange);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [profileFilter, setProfileFilter] = useState("");
  const [bidderFilter, setBidderFilter] = useState("");
  const [profiles, setProfiles] = useState<ProfileOption[]>([]);
  const [bidders, setBidders] = useState<BidderOption[]>([]);

  const from = dateRange?.from ? toDateParam(dateRange.from) : "";
  const to = dateRange?.to ? toDateParam(dateRange.to) : "";
  const activePreset = RANGE_PRESETS.find((preset) => rangesMatch(dateRange, rangeFromPreset(preset)));
  const rangeLabel =
    activePreset?.label ??
    (dateRange?.from && dateRange?.to
      ? `${formatDate(dateRange.from)} – ${formatDate(dateRange.to)}`
      : dateRange?.from
        ? formatDate(dateRange.from)
        : "Select a date range");

  useEffect(() => {
    if (!isAdmin) return;
    loadProfileOptions()
      .then((data) => {
        if (Array.isArray(data)) setProfiles(data);
      })
      .catch(() => {});
    loadBidderOptions()
      .then((data) => {
        if (Array.isArray(data)) setBidders(data);
      })
      .catch(() => {});
  }, [isAdmin]);

  useEffect(() => {
    if (sessionStatus === "loading") return;
    if (isAdmin && (!from || !to)) return;
    let cancelled = false;
    loadDashboardStats({
      ...(isAdmin ? { from, to } : {}),
      ...(isAdmin && profileFilter ? { profile: profileFilter } : {}),
      ...(isAdmin && bidderFilter ? { bidder: bidderFilter } : {}),
    })
      .then((data) => {
        if (cancelled) return;
        setStats(data as unknown as Stats);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [sessionStatus, isAdmin, from, to, profileFilter, bidderFilter]);

  const breakdown = stats?.profileStatusBreakdown ?? [];
  const showOtherColumn = breakdown.some((r) => r.other > 0);
  const intervieweeRows = stats?.intervieweeMetrics ?? [];
  const showIvOtherWorkflow =
    stats?.intervieweeMetricsMeta?.showOtherWorkflowColumn ??
    intervieweeRows.some((r) => r.otherWorkflow > 0);
  const maxIvRound = stats?.intervieweeMetricsMeta?.maxInterviewRound ?? 0;
  const showIvRoundOther =
    stats?.intervieweeMetricsMeta?.showRoundOtherColumn ??
    intervieweeRows.some((r) => r.roundOther > 0);
  const ivRoundColCount = maxIvRound + (showIvRoundOther ? 1 : 0);

  const intervieweeColumns = useMemo<ColumnDef<IntervieweeMetricRow>[]>(() => {
    const workflowColumns: ColumnDef<IntervieweeMetricRow>[] =
      DASHBOARD_INTERVIEW_WORKFLOW_STATUSES.map((s) => ({
        id: s,
        accessorFn: (row) => row[s],
        meta: { className: "text-right" },
        header: () => (
          <span className="text-xs">{INTERVIEW_WORKFLOW_LABELS[s]}</span>
        ),
        cell: ({ getValue }) => (
          <span className="tabular-nums text-muted-foreground">
            {getValue() as number}
          </span>
        ),
        footer: sumNumericFooter<IntervieweeMetricRow>((row) => row[s]),
      }));

    if (showIvOtherWorkflow) {
      workflowColumns.push({
        id: "otherWorkflow",
        accessorKey: "otherWorkflow",
        meta: { className: "text-right" },
        header: () => <span className="text-xs">Other</span>,
        cell: ({ getValue }) => (
          <span className="tabular-nums text-muted-foreground">
            {getValue() as number}
          </span>
        ),
        footer: sumNumericFooter<IntervieweeMetricRow>((row) => row.otherWorkflow),
      });
    }

    workflowColumns.push({
      id: "total",
      accessorKey: "total",
      meta: { className: "text-right" },
      header: () => <span className="text-xs">Total</span>,
      cell: ({ getValue }) => (
        <span className="tabular-nums font-medium text-foreground">
          {getValue() as number}
        </span>
      ),
      footer: sumNumericFooter<IntervieweeMetricRow>((row) => row.total),
    });

    const roundColumns: ColumnDef<IntervieweeMetricRow>[] = Array.from(
      { length: maxIvRound },
      (_, i) => ({
        id: `round-${i + 1}`,
        accessorFn: (row) => row.roundCounts[i] ?? 0,
        meta: { className: cn("text-right", i === 0 && ROUND_GROUP_SEPARATOR) },
        header: () => (
          <span className="text-xs">{interviewRoundColumnLabel(i + 1)}</span>
        ),
        cell: ({ getValue }) => (
          <span className="tabular-nums text-muted-foreground">
            {getValue() as number}
          </span>
        ),
        footer: sumNumericFooter<IntervieweeMetricRow>((row) => row.roundCounts[i] ?? 0),
      })
    );

    if (showIvRoundOther) {
      roundColumns.push({
        id: "roundOther",
        accessorKey: "roundOther",
        meta: {
          className: cn("text-right", maxIvRound === 0 && ROUND_GROUP_SEPARATOR),
        },
        header: () => <span className="text-xs">Other</span>,
        cell: ({ getValue }) => (
          <span className="tabular-nums text-muted-foreground">
            {getValue() as number}
          </span>
        ),
        footer: sumNumericFooter<IntervieweeMetricRow>((row) => row.roundOther),
      });
    }

    const cols: ColumnDef<IntervieweeMetricRow>[] = [
      {
        id: "interviewee",
        accessorKey: "name",
        header: "Interviewee",
        footer: () => <span className="font-medium text-foreground">Total</span>,
        cell: ({ row }) => (
          <span className="font-medium text-foreground">{row.original.name}</span>
        ),
      },
      {
        id: "workflowGroup",
        header: () => (
          <span className="text-center text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Interview workflow
          </span>
        ),
        columns: workflowColumns,
      },
    ];

    if (ivRoundColCount > 0) {
      cols.push({
        id: "roundGroup",
        meta: { className: ROUND_GROUP_SEPARATOR },
        header: () => (
          <span className="text-center text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Interview round
          </span>
        ),
        columns: roundColumns,
      });
    }

    return cols;
  }, [showIvOtherWorkflow, maxIvRound, showIvRoundOther, ivRoundColCount]);

  const profileColumns = useMemo<ColumnDef<ProfileBreakdown>[]>(() => {
    const cols: ColumnDef<ProfileBreakdown>[] = [
      {
        id: "profile",
        accessorKey: "name",
        header: "Profile",
        footer: () => <span className="font-medium text-foreground">Total</span>,
        cell: ({ row }) => (
          <ProfileNameLink
            profileId={row.original.profileId}
            label={row.original.name}
            detailLink={row.original.detailLink}
            color={row.original.color}
            className="font-medium text-foreground"
          />
        ),
      },
      ...APPLICATION_STATUSES.map((s) => ({
        id: s,
        accessorFn: (row: ProfileBreakdown) => row.counts[s] ?? 0,
        meta: { className: "text-right" },
        header: () => <span>{APPLICATION_STATUS_LABELS[s]}</span>,
        cell: ({ getValue }: { getValue: () => unknown }) => (
          <span className="tabular-nums text-muted-foreground">
            {getValue() as number}
          </span>
        ),
        footer: sumNumericFooter<ProfileBreakdown>((row) => row.counts[s] ?? 0),
      })),
    ];

    if (showOtherColumn) {
      cols.push({
        id: "other",
        accessorKey: "other",
        meta: { className: "text-right" },
        header: () => <span>Other</span>,
        cell: ({ getValue }) => (
          <span className="tabular-nums text-muted-foreground">
            {getValue() as number}
          </span>
        ),
        footer: sumNumericFooter<ProfileBreakdown>((row) => row.other),
      });
    }

    cols.push({
      id: "total",
      accessorKey: "total",
      meta: { className: "text-right" },
      header: () => <span>Total</span>,
      cell: ({ getValue }) => (
        <span className="tabular-nums font-medium text-foreground">
          {getValue() as number}
        </span>
      ),
      footer: sumNumericFooter<ProfileBreakdown>((row) => row.total),
    });

    return cols;
  }, [showOtherColumn]);

  const intervieweeTable = useReactTable({
    data: intervieweeRows,
    columns: intervieweeColumns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.intervieweeId,
  });

  const profileTable = useReactTable({
    data: breakdown,
    columns: profileColumns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.profileId,
  });

  if (sessionStatus === "loading" || !stats) {
    return <DashboardSkeleton />;
  }

  const chartData = stats.chart ?? [];
  const chartStatusTotals = APPLICATION_CHART_STACKS.reduce(
    (acc, key) => {
      acc[key] = chartData.reduce((sum, row) => sum + (row[key] ?? 0), 0);
      return acc;
    },
    {
      applying: 0,
      applied: 0,
      withheld: 0,
      accepted: 0,
      declinedCancelled: 0,
    } as Record<(typeof APPLICATION_CHART_STACKS)[number], number>,
  );
  const chartTotal = APPLICATION_CHART_STACKS.reduce(
    (sum, key) => sum + chartStatusTotals[key],
    0,
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      {isAdmin ? (
      <section className="mb-10">
        <Card>
          <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1.5">
              <CardTitle>New applications over time</CardTitle>
              <CardDescription>
                Stacked by current status for {rangeLabel.toLowerCase()}.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-end gap-3 sm:shrink-0">
              <div className="flex flex-col gap-2">
                <Label htmlFor="dashboard-profile">Profile</Label>
                <NativeSelect
                  id="dashboard-profile"
                  className="min-w-44"
                  value={profileFilter || "all"}
                  onChange={(e) => setProfileFilter(e.target.value === "all" ? "" : e.target.value)}
                >
                  <NativeSelectOption value="all">All profiles</NativeSelectOption>
                  {profiles.map((p) => (
                    <NativeSelectOption key={p._id} value={p._id}>
                      {p.profileName || p._id}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="dashboard-chart-bidder">Bidder</Label>
                <NativeSelect
                  id="dashboard-chart-bidder"
                  className="min-w-44"
                  value={bidderFilter || "all"}
                  onChange={(e) => setBidderFilter(e.target.value === "all" ? "" : e.target.value)}
                >
                  <NativeSelectOption value="all">All bidders</NativeSelectOption>
                  {bidders.map((b) => (
                    <NativeSelectOption key={b._id} value={b._id}>
                      {b.name || b._id}
                    </NativeSelectOption>
                  ))}
                  <NativeSelectOption value="bot">Bot</NativeSelectOption>
                  <NativeSelectOption value="other">Other</NativeSelectOption>
                </NativeSelect>
              </div>
              <div className="flex flex-col gap-2">
                <Label>Duration</Label>
                <Popover open={datePickerOpen} onOpenChange={setDatePickerOpen}>
                  <PopoverTrigger
                    render={
                      <Button
                        variant="outline"
                        className="min-w-48 justify-start font-normal"
                      />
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
                            setDateRange(rangeFromPreset(preset));
                            setDatePickerOpen(false);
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
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              <div className="rounded-lg border border-border px-3 py-2">
                <p className="text-xs text-muted-foreground">Total</p>
                <p className="text-lg font-semibold tabular-nums text-foreground">{chartTotal}</p>
              </div>
              {APPLICATION_CHART_STACKS.map((key) => {
                const count = chartStatusTotals[key];
                const pct =
                  chartTotal > 0 ? Math.round((count / chartTotal) * 100) : 0;
                return (
                  <div key={key} className="rounded-lg border border-border px-3 py-2">
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span
                        className="size-2 shrink-0 rounded-xs"
                        style={{ backgroundColor: applicationsChartConfig[key].color }}
                      />
                      {applicationsChartConfig[key].label}
                    </p>
                    <p className="text-lg font-semibold tabular-nums text-foreground">
                      {count}
                      <span className="ml-1.5 text-sm font-normal text-muted-foreground">
                        ({pct}%)
                      </span>
                    </p>
                  </div>
                );
              })}
            </div>
            {chartData.length === 0 ? (
              <p className="flex h-80 items-center justify-center text-sm text-muted-foreground">
                No applications in this range.
              </p>
            ) : (
              <ChartContainer config={applicationsChartConfig} className="aspect-auto h-80 w-full">
                <BarChart accessibilityLayer data={chartData}>
                  <CartesianGrid vertical={false} />
                  <XAxis
                    dataKey="date"
                    tickLine={false}
                    tickMargin={10}
                    axisLine={false}
                    minTickGap={24}
                    tickFormatter={(value) => {
                      const d = new Date(`${String(value)}T12:00:00`);
                      if (Number.isNaN(d.getTime())) return String(value).slice(5);
                      return format(d, "MMM d");
                    }}
                  />
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        labelFormatter={(value) => {
                          const d = new Date(`${String(value)}T12:00:00`);
                          if (Number.isNaN(d.getTime())) return String(value);
                          return format(d, "MMM d, yyyy");
                        }}
                      />
                    }
                  />
                  <ChartLegend content={<ChartLegendContent />} />
                  {APPLICATION_CHART_STACKS.map((key, index) => (
                    <Bar
                      key={key}
                      dataKey={key}
                      stackId="a"
                      fill={`var(--color-${key})`}
                      radius={
                        index === 0
                          ? [0, 0, 4, 4]
                          : index === APPLICATION_CHART_STACKS.length - 1
                            ? [4, 4, 0, 0]
                            : [0, 0, 0, 0]
                      }
                    />
                  ))}
                </BarChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>
      </section>
      ) : null}

      <section className={isAdmin ? "mb-10" : ""}>
        <h2 className="mb-1 text-lg font-semibold text-foreground">Interviews by interviewee</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Past interviews only, for all dates. Only interviews with an assigned interviewee are included
          (rows still in scheduling without one are omitted).
          Workflow columns use each interview&apos;s status; round columns use <span className="font-medium text-foreground">interview.round</span>, or{" "}
          <span className="font-medium text-foreground">1st round</span> when date and time are set
          but round is missing (legacy). Assignment is read from <span className="font-medium text-foreground">intervieweeId</span> on the interview details (legacy{" "}
          <span className="font-medium text-foreground">who</span> if empty).{" "}
          <span className="font-medium text-foreground">Total</span> is pass + failed + waiting for feedback.
          Round columns are a funnel: 1st round is conducted interviews at round 1 only; each later round is
          distinct applications that passed the previous round. Superseded rescheduled rows are excluded.
          Past is based on interview date and time in US Eastern.
        </p>
        <DataTable
          table={intervieweeTable}
          showPagination={false}
          className="min-w-240"
          emptyMessage="No interviews with an assigned interviewee in scope."
        />
        {showIvOtherWorkflow ? (
          <p className="mt-2 text-xs text-muted-foreground">
            Workflow &quot;Other&quot; includes scheduling and any status outside pass, failed, waiting feedback,
            scheduled, rescheduled, and canceled.
          </p>
        ) : null}
        {showIvRoundOther ? (
          <p className="mt-1 text-xs text-muted-foreground">
            Round &quot;Other&quot; counts past interviews with no round number (and no date+time fallback to round 1).
          </p>
        ) : null}
      </section>

      {isAdmin ? (
      <section className="mb-10">
        <h2 className="mb-1 text-lg font-semibold text-foreground">
          Applications by status and profile
        </h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Counts each application by its current status, grouped by profile, for all dates.
        </p>
        <DataTable
          table={profileTable}
          showPagination={false}
          className="min-w-160"
          emptyMessage="No profiles to show."
        />
      </section>
      ) : null}
    </div>
  );
}
