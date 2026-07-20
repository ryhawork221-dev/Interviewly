"use client";

import { useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { loadDashboardStats, loadInterviewerOptions } from "@/lib/graphql/api";
import {
  type ColumnDef,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";

interface ProfileBreakdown {
  profileId: string;
  name: string;
  detailLink?: string;
  color?: string | null;
  counts: Record<ApplicationStatus, number>;
  other: number;
  total: number;
}

interface StatusTotalSlice {
  status: string;
  label: string;
  count: number;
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
  applicationsCount: number;
  profilesCount: number;
  applicationsInRange: number;
  chart: { _id: string; count: number }[];
  profileStatusBreakdown?: ProfileBreakdown[];
  statusTotalsForPie?: StatusTotalSlice[];
  interviewerMetrics?: InterviewerMetricRow[];
  interviewerMetricsMeta?: {
    showOtherWorkflowColumn: boolean;
    maxInterviewRound: number;
    showRoundOtherColumn: boolean;
  };
}

function interviewRoundColumnLabel(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  const suffix = s[(v - 20) % 10] || s[v] || s[0];
  return `${n}${suffix} round`;
}

function TimelineTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; dataKey?: string }>;
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  const count = Number(payload.find((p) => p.dataKey === "count")?.value ?? 0);
  return (
    <div className="rounded-md border border-border bg-popover px-3 py-2 text-sm shadow">
      <p className="font-medium text-popover-foreground">{label}</p>
      <p className="text-muted-foreground">New applications: {count}</p>
    </div>
  );
}

const STATUS_PIE_COLORS: Record<string, string> = {
  applying: "#f59e0b",
  applied: "#3b82f6",
  accepted: "#22c55e",
  declined: "#ef4444",
  cancelled: "#a1a1aa",
  other: "#71717a",
};

function pieSlicesFromProfile(row: ProfileBreakdown): { name: string; value: number; status: string }[] {
  const slices: { name: string; value: number; status: string }[] = APPLICATION_STATUSES.map((s) => ({
    name: APPLICATION_STATUS_LABELS[s],
    value: row.counts[s] ?? 0,
    status: s,
  })).filter((d) => d.value > 0);
  if (row.other > 0) {
    slices.push({ name: "Other", value: row.other, status: "other" });
  }
  return slices;
}

export default function DashboardPage() {
  const { data: session, status: sessionStatus } = useSession();
  const isAdmin =
    sessionStatus === "authenticated" &&
    Boolean((session?.user as { isAdmin?: boolean } | undefined)?.isAdmin);

  const [stats, setStats] = useState<Stats | null>(null);
  const [period, setPeriod] = useState("month");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [interviewerFilter, setInterviewerFilter] = useState("");
  const [timingFilter, setTimingFilter] = useState<InterviewTimingFilter>("both");
  const [interviewers, setInterviewers] = useState<{ _id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadInterviewerOptions()
      .then((data) => {
        if (Array.isArray(data)) setInterviewers(data);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    loadDashboardStats({
      ...(from && to ? { from, to } : { period }),
      ...(interviewerFilter ? { interviewer: interviewerFilter } : {}),
      ...(timingFilter !== "both" ? { interviewTiming: timingFilter } : {}),
    })
      .then((data) => {
        setStats(data as unknown as Stats);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [period, from, to, interviewerFilter, timingFilter]);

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
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <p className="text-muted-foreground">Loading...</p>
      </div>
    );
  }

  const chartData = stats.chart.map((d) => ({
    date: d._id,
    count: d.count,
  }));

  const globalPieData = (stats.statusTotalsForPie ?? [])
    .filter((d) => d.count > 0)
    .map((d) => ({
      name: d.label,
      value: d.count,
      status: d.status,
    }));

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      {isAdmin ? (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Total applications
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold text-foreground">{stats.applicationsCount}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Profiles</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold text-foreground">{stats.profilesCount}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                In selected range
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold text-foreground">{stats.applicationsInRange}</p>
            </CardContent>
          </Card>
        </div>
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
        <h2 className="mb-4 text-lg font-semibold text-foreground">
          Application status distribution (all profiles)
        </h2>
        <Card className="h-80">
          <CardContent className="h-full pt-4">
          {globalPieData.length === 0 ? (
            <p className="flex h-full items-center justify-center text-sm text-muted-foreground">
              No applications yet.
            </p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={globalPieData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={110}
                  label={({ name, percent }) =>
                    `${name} ${((percent ?? 0) * 100).toFixed(0)}%`
                  }
                >
                  {globalPieData.map((entry) => (
                    <Cell
                      key={entry.status}
                      fill={STATUS_PIE_COLORS[entry.status] ?? "#71717a"}
                    />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          )}
          </CardContent>
        </Card>
      </section>
      ) : null}

      {isAdmin ? (
      <section className="mb-10">
        <h2 className="mb-4 text-lg font-semibold text-foreground">
          Application status by profile
        </h2>
        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {breakdown.map((row) => {
            const slices = pieSlicesFromProfile(row);
            return (
              <Card key={row.profileId}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-center text-sm">
                    <ProfileNameLink
                      profileId={row.profileId}
                      label={row.name}
                      detailLink={row.detailLink}
                      color={row.color}
                      className="text-sm font-semibold text-foreground"
                    />
                  </CardTitle>
                </CardHeader>
                <CardContent>
                {slices.length === 0 ? (
                  <p className="py-12 text-center text-xs text-muted-foreground">No applications</p>
                ) : (
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={slices}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={28}
                          outerRadius={72}
                          label={({ name, percent }) =>
                            `${name} ${((percent ?? 0) * 100).toFixed(0)}%`
                          }
                        >
                          {slices.map((entry) => (
                            <Cell
                              key={entry.status}
                              fill={STATUS_PIE_COLORS[entry.status] ?? "#71717a"}
                            />
                          ))}
                        </Pie>
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: "11px" }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>
      ) : null}

      {isAdmin ? (
      <>
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <span className="text-sm text-muted-foreground">Period:</span>
        {(["day", "week", "month", "year"] as const).map((p) => (
          <Button
            key={p}
            type="button"
            size="sm"
            variant={period === p ? "default" : "secondary"}
            onClick={() => setPeriod(p)}
          >
            {p.charAt(0).toUpperCase() + p.slice(1)}
          </Button>
        ))}
        <span className="text-sm text-muted-foreground">or</span>
        <div className="flex items-center gap-2">
          <Input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="w-auto"
          />
          <span className="text-muted-foreground">to</span>
          <Input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="w-auto"
          />
        </div>
      </div>
      <h2 className="mb-2 text-lg font-semibold text-foreground">
        New applications over time
      </h2>
      <p className="mb-3 text-sm text-muted-foreground">
        New applications created per day, using the selected period or custom date range.
      </p>
      <Card className="h-80">
        <CardContent className="h-full pt-4">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
            <XAxis dataKey="date" className="text-xs" />
            <YAxis className="text-xs" allowDecimals={false} />
            <Tooltip content={<TimelineTooltip />} />
            <Legend wrapperStyle={{ fontSize: "12px" }} />
            <Bar dataKey="count" fill="#3b82f6" name="New applications" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
        </CardContent>
      </Card>
      </>
      ) : null}
    </div>
  );
}
