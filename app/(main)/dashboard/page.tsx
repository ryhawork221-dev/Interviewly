"use client";

import { useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { format, startOfMonth, subMonths } from "date-fns";
import { CalendarIcon } from "lucide-react";
import type { DateRange } from "react-day-picker";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Pie,
  PieChart,
  XAxis,
} from "recharts";
import {
  APPLICATION_STATUSES,
  APPLICATION_STATUS_LABELS,
  DASHBOARD_INTERVIEW_WORKFLOW_STATUSES,
  INTERVIEW_TIMING_FILTER_LABELS,
  INTERVIEW_WORKFLOW_LABELS,
  type ApplicationStatus,
  type InterviewTimingFilter,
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
import { loadDashboardStats, loadInterviewerOptions } from "@/lib/graphql/api";
import { formatDate } from "@/lib/format";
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

interface InterviewerMetricRow {
  interviewerId: string;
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
  interviewerMetrics?: InterviewerMetricRow[];
  interviewerMetricsMeta?: {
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

function defaultDateRange(): DateRange {
  const to = new Date();
  return { from: startOfMonth(subMonths(to, 1)), to };
}

function toDateParam(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

function interviewRoundColumnLabel(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  const suffix = s[(v - 20) % 10] || s[v] || s[0];
  return `${n}${suffix} round`;
}

const profileStatusChartConfig = {
  count: { label: "Applications" },
  applying: { label: "Applying", color: "#f59e0b" },
  applied: { label: "Applied", color: "#3b82f6" },
  withheld: { label: "Withheld", color: "#a855f7" },
  accepted: { label: "Accepted", color: "#22c55e" },
  declined: { label: "Declined", color: "#ef4444" },
  cancelled: { label: "Cancelled", color: "#a1a1aa" },
  other: { label: "Other", color: "#71717a" },
} satisfies ChartConfig;

function pieSlicesFromProfile(row: ProfileBreakdown) {
  type Slice = {
    status: ApplicationStatus | "other";
    count: number;
    fill: string;
  };
  const slices: Slice[] = [];
  for (const status of APPLICATION_STATUSES) {
    const count = row.counts[status] ?? 0;
    if (count > 0) {
      slices.push({
        status,
        count,
        fill: `var(--color-${status})`,
      });
    }
  }
  if (row.other > 0) {
    slices.push({
      status: "other",
      count: row.other,
      fill: "var(--color-other)",
    });
  }
  return slices;
}

export default function DashboardPage() {
  const { data: session, status: sessionStatus } = useSession();
  const isAdmin =
    sessionStatus === "authenticated" &&
    Boolean((session?.user as { isAdmin?: boolean } | undefined)?.isAdmin);

  const [stats, setStats] = useState<Stats | null>(null);
  const [dateRange, setDateRange] = useState<DateRange | undefined>(defaultDateRange);
  const [interviewerFilter, setInterviewerFilter] = useState("");
  const [timingFilter, setTimingFilter] = useState<InterviewTimingFilter>("both");
  const [interviewers, setInterviewers] = useState<{ _id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);

  const from = dateRange?.from ? toDateParam(dateRange.from) : "";
  const to = dateRange?.to ? toDateParam(dateRange.to) : "";
  const rangeLabel =
    dateRange?.from && dateRange?.to
      ? `${formatDate(dateRange.from)} – ${formatDate(dateRange.to)}`
      : dateRange?.from
        ? formatDate(dateRange.from)
        : "Select a date range";

  useEffect(() => {
    loadInterviewerOptions()
      .then((data) => {
        if (Array.isArray(data)) setInterviewers(data);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!from || !to) return;
    setLoading(true);
    loadDashboardStats({
      from,
      to,
      ...(interviewerFilter ? { interviewer: interviewerFilter } : {}),
      ...(timingFilter !== "both" ? { interviewTiming: timingFilter } : {}),
    })
      .then((data) => {
        setStats(data as unknown as Stats);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [from, to, interviewerFilter, timingFilter]);

  const breakdown = stats?.profileStatusBreakdown ?? [];
  const showOtherColumn = breakdown.some((r) => r.other > 0);
  const interviewerRows = stats?.interviewerMetrics ?? [];
  const showIvOtherWorkflow =
    stats?.interviewerMetricsMeta?.showOtherWorkflowColumn ??
    interviewerRows.some((r) => r.otherWorkflow > 0);
  const maxIvRound = stats?.interviewerMetricsMeta?.maxInterviewRound ?? 0;
  const showIvRoundOther =
    stats?.interviewerMetricsMeta?.showRoundOtherColumn ??
    interviewerRows.some((r) => r.roundOther > 0);
  const ivRoundColCount = maxIvRound + (showIvRoundOther ? 1 : 0);

  const interviewerColumns = useMemo<ColumnDef<InterviewerMetricRow>[]>(() => {
    const workflowColumns: ColumnDef<InterviewerMetricRow>[] =
      DASHBOARD_INTERVIEW_WORKFLOW_STATUSES.map((s) => ({
        id: s,
        accessorFn: (row) => row[s],
        header: () => (
          <span className="text-center text-xs">{INTERVIEW_WORKFLOW_LABELS[s]}</span>
        ),
        cell: ({ getValue }) => (
          <span className="text-center tabular-nums text-muted-foreground">
            {getValue() as number}
          </span>
        ),
      }));

    if (showIvOtherWorkflow) {
      workflowColumns.push({
        id: "otherWorkflow",
        accessorKey: "otherWorkflow",
        header: () => <span className="text-center text-xs">Other</span>,
        cell: ({ getValue }) => (
          <span className="text-center tabular-nums text-muted-foreground">
            {getValue() as number}
          </span>
        ),
      });
    }

    workflowColumns.push({
      id: "total",
      accessorKey: "total",
      header: () => <span className="text-right text-xs">Total</span>,
      cell: ({ getValue }) => (
        <span className="text-right tabular-nums font-medium text-foreground">
          {getValue() as number}
        </span>
      ),
    });

    const roundColumns: ColumnDef<InterviewerMetricRow>[] = Array.from(
      { length: maxIvRound },
      (_, i) => ({
        id: `round-${i + 1}`,
        accessorFn: (row) => row.roundCounts[i] ?? 0,
        header: () => (
          <span className="text-center text-xs">{interviewRoundColumnLabel(i + 1)}</span>
        ),
        cell: ({ getValue }) => (
          <span className="border-l text-center tabular-nums text-muted-foreground">
            {getValue() as number}
          </span>
        ),
      })
    );

    if (showIvRoundOther) {
      roundColumns.push({
        id: "roundOther",
        accessorKey: "roundOther",
        header: () => (
          <span className="border-l text-center text-xs">Other</span>
        ),
        cell: ({ getValue }) => (
          <span className="border-l text-center tabular-nums text-muted-foreground">
            {getValue() as number}
          </span>
        ),
      });
    }

    const cols: ColumnDef<InterviewerMetricRow>[] = [
      {
        id: "interviewer",
        accessorKey: "name",
        header: "Interviewer",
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
        header: () => (
          <span className="border-l text-center text-xs font-semibold uppercase tracking-wide text-muted-foreground">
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
        header: () => (
          <span className="text-center">{APPLICATION_STATUS_LABELS[s]}</span>
        ),
        cell: ({ getValue }: { getValue: () => unknown }) => (
          <span className="text-center tabular-nums text-muted-foreground">
            {getValue() as number}
          </span>
        ),
      })),
    ];

    if (showOtherColumn) {
      cols.push({
        id: "other",
        accessorKey: "other",
        header: () => <span className="text-center">Other</span>,
        cell: ({ getValue }) => (
          <span className="text-center tabular-nums text-muted-foreground">
            {getValue() as number}
          </span>
        ),
      });
    }

    cols.push({
      id: "total",
      accessorKey: "total",
      header: () => <span className="text-right">Total</span>,
      cell: ({ getValue }) => (
        <span className="text-right tabular-nums font-medium text-foreground">
          {getValue() as number}
        </span>
      ),
    });

    return cols;
  }, [showOtherColumn]);

  const interviewerTable = useReactTable({
    data: interviewerRows,
    columns: interviewerColumns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.interviewerId,
  });

  const profileTable = useReactTable({
    data: breakdown,
    columns: profileColumns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.profileId,
  });

  if (loading || !stats || sessionStatus === "loading") {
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
            <div className="space-y-2 sm:shrink-0">
              <Popover>
                <PopoverTrigger
                  render={
                    <Button
                      variant="outline"
                      className="min-w-64 justify-start font-normal"
                    />
                  }
                >
                  <CalendarIcon className="size-4 text-muted-foreground" />
                  <span className="truncate">{rangeLabel}</span>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="end">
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
        <h2 className="mb-1 text-lg font-semibold text-foreground">Interviews by interviewer</h2>
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <div className="space-y-2">
            <Label htmlFor="dashboard-interviewer">Interviewer</Label>
            <NativeSelect
              id="dashboard-interviewer"
              className="min-w-44"
              value={interviewerFilter || "all"}
              onChange={(e) => setInterviewerFilter(e.target.value === "all" ? "" : e.target.value)}
            >
              <NativeSelectOption value="all">All interviewers</NativeSelectOption>
              {interviewers.map((p) => (
                <NativeSelectOption key={p._id} value={p._id}>
                  {p.name || p._id}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-2">
            <Label htmlFor="dashboard-timing">When</Label>
            <NativeSelect
              id="dashboard-timing"
              className="min-w-36"
              value={timingFilter}
              onChange={(e) => setTimingFilter(e.target.value as InterviewTimingFilter)}
            >
              {(Object.keys(INTERVIEW_TIMING_FILTER_LABELS) as InterviewTimingFilter[]).map((k) => (
                <NativeSelectOption key={k} value={k}>
                  {INTERVIEW_TIMING_FILTER_LABELS[k]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        </div>
        <p className="mb-4 text-sm text-muted-foreground">
          Only interviews with an assigned interviewer are included (rows still in scheduling without one are omitted).
          Workflow columns use each interview&apos;s status; round columns use <span className="font-medium text-foreground">interview.round</span>, or{" "}
          <span className="font-medium text-foreground">1st round</span> when date and time are set
          but round is missing (legacy). Assignment is read from <span className="font-medium text-foreground">interviewerId</span> on the interview details (legacy{" "}
          <span className="font-medium text-foreground">who</span> if empty).{" "}
          <span className="font-medium text-foreground">Total</span> is pass + failed + waiting for feedback.
          Round columns are a funnel: 1st round is conducted interviews at round 1 only; each later round is
          distinct applications that passed the previous round, plus upcoming or scheduling interviews at that
          round. Superseded rescheduled rows are excluded. Past/upcoming filters use interview date and time in US Eastern.
        </p>
        <DataTable
          table={interviewerTable}
          showPagination={false}
          className="min-w-240"
          emptyMessage="No interviews with an assigned interviewer in scope."
        />
        {showIvOtherWorkflow ? (
          <p className="mt-2 text-xs text-muted-foreground">
            Workflow &quot;Other&quot; includes scheduling and any status outside pass, failed, waiting feedback,
            scheduled, rescheduled, and canceled.
          </p>
        ) : null}
        {showIvRoundOther ? (
          <p className="mt-1 text-xs text-muted-foreground">
            Round &quot;Other&quot; counts conducted or upcoming interviews with no round number (and no date+time fallback to round 1).
          </p>
        ) : null}
      </section>

      {isAdmin ? (
      <section className="mb-10">
        <h2 className="mb-1 text-lg font-semibold text-foreground">
          Applications by status and profile
        </h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Counts each application by its current status, grouped by profile (within the selected date range).
        </p>
        <DataTable
          table={profileTable}
          showPagination={false}
          className="min-w-160"
          emptyMessage="No profiles to show."
        />
      </section>
      ) : null}

      {isAdmin ? (
      <section className="mb-10">
        <h2 className="mb-1 text-lg font-semibold text-foreground">
          Application status by profile
        </h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Status mix per profile for applications created in the selected date range.
        </p>
        {breakdown.some((row) => row.total > 0) ? (
          <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {breakdown
              .filter((row) => row.total > 0)
              .map((row) => {
                const slices = pieSlicesFromProfile(row);
                return (
                  <Card key={row.profileId} className="flex flex-col">
                    <CardHeader className="items-center pb-0">
                      <CardTitle className="text-center text-sm">
                        <ProfileNameLink
                          profileId={row.profileId}
                          label={row.name}
                          detailLink={row.detailLink}
                          color={row.color}
                          className="text-sm font-semibold text-foreground"
                        />
                      </CardTitle>
                      <CardDescription>
                        {row.total} application{row.total === 1 ? "" : "s"}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="flex-1 pb-0">
                      <ChartContainer
                        config={profileStatusChartConfig}
                        className="mx-auto aspect-square max-h-64 pb-0 [&_.recharts-pie-label-text]:fill-foreground"
                      >
                        <PieChart>
                          <ChartTooltip
                            content={<ChartTooltipContent nameKey="status" hideLabel />}
                          />
                          <Pie
                            data={slices}
                            dataKey="count"
                            nameKey="status"
                            label
                          />
                          <ChartLegend
                            content={<ChartLegendContent nameKey="status" />}
                            className="-translate-y-2 flex-wrap gap-2 *:justify-center"
                          />
                        </PieChart>
                      </ChartContainer>
                    </CardContent>
                  </Card>
                );
              })}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            No applications in this range for any profile.
          </p>
        )}
      </section>
      ) : null}
    </div>
  );
}
