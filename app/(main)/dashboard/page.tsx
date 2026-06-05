"use client";

import { useEffect, useState } from "react";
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

interface ProfileBreakdown {
  profileId: string;
  name: string;
  detailLink?: string;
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
  chart: { _id: string; count: number; early?: number; advanced?: number }[];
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
  const early = Number(payload.find((p) => p.dataKey === "early")?.value ?? 0);
  const advanced = Number(payload.find((p) => p.dataKey === "advanced")?.value ?? 0);
  const total = early + advanced;
  const pct = total ? Math.round((advanced / total) * 100) : 0;
  return (
    <div className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm shadow dark:border-zinc-600 dark:bg-zinc-900">
      <p className="font-medium text-zinc-900 dark:text-zinc-100">{label}</p>
      <p className="text-zinc-700 dark:text-zinc-300">Applying / applied: {early}</p>
      <p className="text-zinc-700 dark:text-zinc-300">Intro interview onward: {advanced}</p>
      <p className="mt-1 text-xs text-zinc-500">
        Green share of bar: {pct}% (furthest interview hiring stage when the application was submitted on this date)
      </p>
    </div>
  );
}

const STATUS_PIE_COLORS: Record<string, string> = {
  applying: "#6366f1",
  applied: "#3b82f6",
  intro_interview: "#0ea5e9",
  tech_interview: "#06b6d4",
  background_check: "#14b8a6",
  offer: "#22c55e",
  other: "#a1a1aa",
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
    fetch("/api/interviewers")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) setInterviewers(data);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (from && to) {
      params.set("from", from);
      params.set("to", to);
    } else {
      params.set("period", period);
    }
    if (interviewerFilter) params.set("interviewer", interviewerFilter);
    if (timingFilter !== "both") params.set("interviewTiming", timingFilter);
    fetch(`/api/dashboard/stats?${params}`)
      .then((res) => res.json())
      .then((data) => {
        setStats(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [period, from, to, interviewerFilter, timingFilter]);

  if (loading || !stats || sessionStatus === "loading") {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <p className="text-zinc-500">Loading...</p>
      </div>
    );
  }

  const chartData = stats.chart.map((d) => {
    const advanced = d.advanced ?? 0;
    const early = d.early ?? Math.max(0, d.count - advanced);
    return {
      date: d._id,
      count: d.count,
      early,
      advanced,
    };
  });

  const breakdown = stats.profileStatusBreakdown ?? [];
  const showOtherColumn = breakdown.some((r) => r.other > 0);
  const interviewerRows = stats.interviewerMetrics ?? [];
  const showIvOtherWorkflow =
    stats.interviewerMetricsMeta?.showOtherWorkflowColumn ??
    interviewerRows.some((r) => r.otherWorkflow > 0);
  const maxIvRound = stats.interviewerMetricsMeta?.maxInterviewRound ?? 0;
  const showIvRoundOther =
    stats.interviewerMetricsMeta?.showRoundOtherColumn ??
    interviewerRows.some((r) => r.roundOther > 0);
  const ivRoundColCount = maxIvRound + (showIvRoundOther ? 1 : 0);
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
          <div className="rounded-lg border border-zinc-200 bg-white p-4 shadow dark:border-zinc-800 dark:bg-zinc-900">
            <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
              Total applications
            </p>
            <p className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">
              {stats.applicationsCount}
            </p>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-white p-4 shadow dark:border-zinc-800 dark:bg-zinc-900">
            <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
              Profiles
            </p>
            <p className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">
              {stats.profilesCount}
            </p>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-white p-4 shadow dark:border-zinc-800 dark:bg-zinc-900">
            <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
              In selected range
            </p>
            <p className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">
              {stats.applicationsInRange}
            </p>
          </div>
        </div>
      ) : null}

      <section className={isAdmin ? "mb-10" : ""}>
        <h2 className="mb-1 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          Interviews by interviewer
        </h2>
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <div>
            <label
              htmlFor="dashboard-interviewer"
              className="mb-1 block text-xs font-medium text-zinc-500 dark:text-zinc-400"
            >
              Interviewer
            </label>
            <select
              id="dashboard-interviewer"
              value={interviewerFilter}
              onChange={(e) => setInterviewerFilter(e.target.value)}
              className="min-w-[180px] rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
            >
              <option value="">All interviewers</option>
              {interviewers.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name || p._id}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="dashboard-timing"
              className="mb-1 block text-xs font-medium text-zinc-500 dark:text-zinc-400"
            >
              When
            </label>
            <select
              id="dashboard-timing"
              value={timingFilter}
              onChange={(e) => setTimingFilter(e.target.value as InterviewTimingFilter)}
              className="min-w-[140px] rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
            >
              {(Object.keys(INTERVIEW_TIMING_FILTER_LABELS) as InterviewTimingFilter[]).map(
                (k) => (
                  <option key={k} value={k}>
                    {INTERVIEW_TIMING_FILTER_LABELS[k]}
                  </option>
                )
              )}
            </select>
          </div>
        </div>
        <p className="mb-4 text-sm text-zinc-500 dark:text-zinc-400">
          Only interviews with an assigned interviewer are included (rows still in scheduling without one are omitted).
          Workflow columns use each interview&apos;s status; round columns use <span className="font-medium text-zinc-600 dark:text-zinc-300">interview.round</span>, or{" "}
          <span className="font-medium text-zinc-600 dark:text-zinc-300">1st round</span> when date and time are set
          but round is missing (legacy). Assignment is read from <span className="font-medium text-zinc-600 dark:text-zinc-300">interviewerId</span> on the interview details (legacy{" "}
          <span className="font-medium text-zinc-600 dark:text-zinc-300">who</span> if empty).{" "}
          <span className="font-medium text-zinc-600 dark:text-zinc-300">Total</span> is pass + failed + waiting for feedback.
          Round columns are a funnel: 1st round is conducted interviews at round 1 only; each later round is
          distinct applications that passed the previous round, plus upcoming or scheduling interviews at that
          round. Superseded rescheduled rows are excluded. Past/upcoming filters use interview date and time in US Eastern.
        </p>
        <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800">
              <tr>
                <th
                  rowSpan={2}
                  className="align-bottom px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100"
                >
                  Interviewer
                </th>
                <th
                  colSpan={DASHBOARD_INTERVIEW_WORKFLOW_STATUSES.length + (showIvOtherWorkflow ? 1 : 0) + 1}
                  className="border-b border-zinc-200 px-2 py-2 text-center text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:border-zinc-600 dark:text-zinc-400"
                >
                  Interview workflow
                </th>
                {ivRoundColCount > 0 ? (
                  <th
                    colSpan={ivRoundColCount}
                    className="border-b border-l border-zinc-200 px-2 py-2 text-center text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:border-zinc-600 dark:text-zinc-400"
                  >
                    Interview round
                  </th>
                ) : null}
              </tr>
              <tr className="border-b border-zinc-200 dark:border-zinc-700">
                {DASHBOARD_INTERVIEW_WORKFLOW_STATUSES.map((s) => (
                  <th
                    key={s}
                    className="px-2 py-2 text-center text-xs font-medium text-zinc-900 dark:text-zinc-100"
                  >
                    {INTERVIEW_WORKFLOW_LABELS[s]}
                  </th>
                ))}
                {showIvOtherWorkflow ? (
                  <th className="px-2 py-2 text-center text-xs font-medium text-zinc-900 dark:text-zinc-100">
                    Other
                  </th>
                ) : null}
                <th className="px-3 py-2 text-right text-xs font-medium text-zinc-900 dark:text-zinc-100">
                  Total
                </th>
                {Array.from({ length: maxIvRound }, (_, i) => (
                  <th
                    key={i + 1}
                    className="border-l border-zinc-100 px-2 py-2 text-center text-xs font-medium text-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
                  >
                    {interviewRoundColumnLabel(i + 1)}
                  </th>
                ))}
                {showIvRoundOther ? (
                  <th className="border-l border-zinc-100 px-2 py-2 text-center text-xs font-medium text-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                    Other
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {interviewerRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={
                      1 +
                      DASHBOARD_INTERVIEW_WORKFLOW_STATUSES.length +
                      (showIvOtherWorkflow ? 1 : 0) +
                      1 +
                      maxIvRound +
                      (showIvRoundOther ? 1 : 0)
                    }
                    className="px-4 py-8 text-center text-zinc-500"
                  >
                    No interviews with an assigned interviewer in scope.
                  </td>
                </tr>
              ) : (
                interviewerRows.map((row) => (
                  <tr
                    key={row.interviewerId}
                    className="border-b border-zinc-100 dark:border-zinc-800"
                  >
                    <td className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">
                      {row.name}
                    </td>
                    {DASHBOARD_INTERVIEW_WORKFLOW_STATUSES.map((s) => (
                      <td
                        key={s}
                        className="px-2 py-3 text-center tabular-nums text-zinc-700 dark:text-zinc-300"
                      >
                        {row[s]}
                      </td>
                    ))}
                    {showIvOtherWorkflow ? (
                      <td className="px-2 py-3 text-center tabular-nums text-zinc-700 dark:text-zinc-300">
                        {row.otherWorkflow}
                      </td>
                    ) : null}
                    <td className="px-3 py-3 text-right tabular-nums font-medium text-zinc-900 dark:text-zinc-100">
                      {row.total}
                    </td>
                    {Array.from({ length: maxIvRound }, (_, i) => (
                      <td
                        key={i}
                        className="border-l border-zinc-100 px-2 py-3 text-center tabular-nums text-zinc-700 dark:border-zinc-800 dark:text-zinc-300"
                      >
                        {row.roundCounts[i] ?? 0}
                      </td>
                    ))}
                    {showIvRoundOther ? (
                      <td className="border-l border-zinc-100 px-2 py-3 text-center tabular-nums text-zinc-700 dark:border-zinc-800 dark:text-zinc-300">
                        {row.roundOther}
                      </td>
                    ) : null}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {showIvOtherWorkflow ? (
          <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
            Workflow &quot;Other&quot; includes scheduling and any status outside pass, failed, waiting feedback,
            scheduled, rescheduled, and canceled.
          </p>
        ) : null}
        {showIvRoundOther ? (
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Round &quot;Other&quot; counts conducted or upcoming interviews with no round number (and no date+time fallback to round 1).
          </p>
        ) : null}
      </section>

      {isAdmin ? (
      <section className="mb-10">
        <h2 className="mb-1 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          Interviews by hiring stage and profile
        </h2>
        <p className="mb-4 text-sm text-zinc-500 dark:text-zinc-400">
          Each row is an interview linked to an application. Stage is stored on the interview, not the application
          (not limited to the date range below).
        </p>
        <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800">
              <tr>
                <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">
                  Profile
                </th>
                {APPLICATION_STATUSES.map((s) => (
                  <th
                    key={s}
                    className="px-3 py-3 text-center font-medium text-zinc-900 dark:text-zinc-100"
                  >
                    {APPLICATION_STATUS_LABELS[s]}
                  </th>
                ))}
                {showOtherColumn ? (
                  <th className="px-3 py-3 text-center font-medium text-zinc-900 dark:text-zinc-100">
                    Other
                  </th>
                ) : null}
                <th className="px-4 py-3 text-right font-medium text-zinc-900 dark:text-zinc-100">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {breakdown.length === 0 ? (
                <tr>
                  <td
                    colSpan={APPLICATION_STATUSES.length + 2 + (showOtherColumn ? 1 : 0)}
                    className="px-4 py-8 text-center text-zinc-500"
                  >
                    No profiles to show.
                  </td>
                </tr>
              ) : (
                breakdown.map((row) => (
                  <tr
                    key={row.profileId}
                    className="border-b border-zinc-100 dark:border-zinc-800"
                  >
                    <td className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">
                      <ProfileNameLink
                        profileId={row.profileId}
                        label={row.name}
                        detailLink={row.detailLink}
                        className="font-medium text-zinc-900 dark:text-zinc-100"
                      />
                    </td>
                    {APPLICATION_STATUSES.map((s) => (
                      <td
                        key={s}
                        className="px-3 py-3 text-center tabular-nums text-zinc-700 dark:text-zinc-300"
                      >
                        {row.counts[s] ?? 0}
                      </td>
                    ))}
                    {showOtherColumn ? (
                      <td className="px-3 py-3 text-center tabular-nums text-zinc-700 dark:text-zinc-300">
                        {row.other}
                      </td>
                    ) : null}
                    <td className="px-4 py-3 text-right tabular-nums font-medium text-zinc-900 dark:text-zinc-100">
                      {row.total}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
      ) : null}

      {isAdmin ? (
      <section className="mb-10">
        <h2 className="mb-4 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          Hiring stage distribution (all profiles)
        </h2>
        <div className="h-80 rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          {globalPieData.length === 0 ? (
            <p className="flex h-full items-center justify-center text-sm text-zinc-500">
              No interviews yet.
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
        </div>
      </section>
      ) : null}

      {isAdmin ? (
      <section className="mb-10">
        <h2 className="mb-4 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          Hiring stage by profile
        </h2>
        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {breakdown.map((row) => {
            const slices = pieSlicesFromProfile(row);
            return (
              <div
                key={row.profileId}
                className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
              >
                <h3 className="mb-2 text-center text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  <ProfileNameLink
                    profileId={row.profileId}
                    label={row.name}
                    detailLink={row.detailLink}
                    className="text-sm font-semibold text-zinc-900 dark:text-zinc-100"
                  />
                </h3>
                {slices.length === 0 ? (
                  <p className="py-12 text-center text-xs text-zinc-500">No interviews</p>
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
              </div>
            );
          })}
        </div>
      </section>
      ) : null}

      {isAdmin ? (
      <>
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <span className="text-sm text-zinc-600 dark:text-zinc-400">Period:</span>
        {(["day", "week", "month", "year"] as const).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => setPeriod(p)}
            className={`rounded px-3 py-1 text-sm font-medium ${
              period === p
                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
            }`}
          >
            {p.charAt(0).toUpperCase() + p.slice(1)}
          </button>
        ))}
        <span className="text-sm text-zinc-500">or</span>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="rounded border border-zinc-300 px-2 py-1 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
          />
          <span className="text-zinc-500">to</span>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="rounded border border-zinc-300 px-2 py-1 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
          />
        </div>
      </div>
      <h2 className="mb-2 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
        New applications over time
      </h2>
      <p className="mb-3 text-sm text-zinc-500 dark:text-zinc-400">
        Uses the selected period or custom date range. Each bar stacks blue (applying or applied) then
        green (intro interview through offer), by each application&apos;s{" "}
        <span className="font-medium text-zinc-600 dark:text-zinc-300">current</span> status.
      </p>
      <div className="h-80 rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-zinc-200 dark:stroke-zinc-700" />
            <XAxis dataKey="date" className="text-xs" />
            <YAxis className="text-xs" allowDecimals={false} />
            <Tooltip content={<TimelineTooltip />} />
            <Legend wrapperStyle={{ fontSize: "12px" }} />
            <Bar
              dataKey="early"
              stackId="pipeline"
              fill="#3b82f6"
              name="Applying / applied"
              radius={[0, 0, 0, 0]}
            />
            <Bar
              dataKey="advanced"
              stackId="pipeline"
              fill="#22c55e"
              name="Intro interview onward"
              radius={[4, 4, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      </>
      ) : null}
    </div>
  );
}
