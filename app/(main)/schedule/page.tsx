"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { JobTitleLink } from "@/components/JobTitleLink";
import { ProfileNameLink } from "@/components/ProfileNameLink";
import { format } from "date-fns";
import { SCHEDULE_QUEUE_LABELS, type ScheduleQueueMode } from "@/types";
import { applicationStageLabel } from "@/types";
import { interviewDetailSlug } from "@/lib/interviewSlug";

interface ScheduleRow {
  _id: string;
  associatedApplication: string;
  associatedProfile: string;
  associatedJob: { company: string; title: string; link: string } | null;
  stage: string;
  scheduleQueueMode?: ScheduleQueueMode | null;
  applicationCreatedAt: string;
  updatedAt: string;
}

export default function SchedulePage() {
  const router = useRouter();
  const [rows, setRows] = useState<ScheduleRow[]>([]);
  const [profiles, setProfiles] = useState<
    { _id: string; detailLink?: string; profile: { info: { name: string } } }[]
  >([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback((opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    fetch("/api/interviews?scheduleOnly=1&pageSize=100&page=1")
      .then((r) => r.json())
      .then((data: { interviews?: ScheduleRow[] }) => {
        setRows(data.interviews ?? []);
      })
      .catch(() => setRows([]))
      .finally(() => {
        if (!opts?.silent) setLoading(false);
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    fetch("/api/profiles")
      .then((r) => r.json())
      .then(setProfiles)
      .catch(() => {});
  }, []);

  const profileMap = Object.fromEntries(profiles.map((p) => [p._id, p.profile?.info?.name ?? p._id]));
  const profileDetailLinks = useMemo(
    () => Object.fromEntries(profiles.map((p) => [p._id, p.detailLink ?? ""])),
    [profiles]
  );

  const setQueueMode = async (row: ScheduleRow, mode: ScheduleQueueMode) => {
    const slug = interviewDetailSlug(row.associatedApplication, row._id);
    const res = await fetch(`/api/interviews/${encodeURIComponent(slug)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scheduleQueueMode: mode }),
    });
    if (res.ok) load({ silent: true });
  };

  const deleteInterview = async (row: ScheduleRow, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!confirm("Delete this interview? The application will stay; only this interview row is removed.")) return;
    const slug = interviewDetailSlug(row.associatedApplication, row._id);
    const res = await fetch(`/api/interviews/${encodeURIComponent(slug)}`, { method: "DELETE" });
    if (res.ok) load({ silent: true });
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">Schedule</h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            New interviews waiting for a slot, and new rows created when you{" "}
            <span className="font-medium text-zinc-600 dark:text-zinc-300">Reschedule</span> a scheduled interview (the
            old row stays as a record).
            Toggle <span className="font-medium text-zinc-600 dark:text-zinc-300">TODO</span> when you need to act, or{" "}
            <span className="font-medium text-zinc-600 dark:text-zinc-300">Waiting</span> when you&apos;re waiting on
            them. Use <span className="font-medium">Confirm</span> to open the interview page and set date &amp; time
            (then it lists under{" "}
            <a href="/interviews" className="text-blue-600 hover:underline">
              Interviews
            </a>
            ).
          </p>
        </div>
      </div>

      {loading ? (
        <p className="text-zinc-500">Loading...</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800">
              <tr>
                <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Company</th>
                <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Job title</th>
                <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Profile</th>
                <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Stage</th>
                <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">TODO / Waiting</th>
                <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Applied at</th>
                <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Updated</th>
                <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row._id} className="border-b border-zinc-100 dark:border-zinc-800">
                  <td className="px-4 py-3 text-zinc-900 dark:text-zinc-100">
                    {row.associatedJob?.company ?? "—"}
                  </td>
                  <td className="px-4 py-3">
                    <JobTitleLink title={row.associatedJob?.title} link={row.associatedJob?.link} />
                  </td>
                  <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">
                    <ProfileNameLink
                      profileId={row.associatedProfile}
                      label={profileMap[row.associatedProfile] ?? row.associatedProfile}
                      detailLink={profileDetailLinks[row.associatedProfile]}
                      className="text-zinc-700 dark:text-zinc-300"
                    />
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded bg-zinc-200 px-2 py-0.5 text-xs dark:bg-zinc-700">
                      {applicationStageLabel(row.stage)}
                    </span>
                  </td>
                  <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                    <div className="inline-flex rounded-md border border-zinc-300 p-0.5 dark:border-zinc-600">
                      {(["todo", "waiting"] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setQueueMode(row, mode)}
                          className={`rounded px-2 py-1 text-xs font-medium ${
                            (row.scheduleQueueMode ?? "todo") === mode
                              ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                              : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                          }`}
                        >
                          {SCHEDULE_QUEUE_LABELS[mode]}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400">
                    {row.applicationCreatedAt
                      ? format(new Date(row.applicationCreatedAt), "MMM d, yyyy HH:mm")
                      : "—"}
                  </td>
                  <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400">
                    {row.updatedAt ? format(new Date(row.updatedAt), "MMM d, yyyy") : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          router.push(`/interviews/${interviewDetailSlug(row.associatedApplication, row._id)}`)
                        }
                        className="rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={(e) => deleteInterview(row, e)}
                        className="rounded border border-red-200 bg-red-50 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70"
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && (
            <p className="p-8 text-center text-zinc-500">
              Nothing in scheduling. Use Schedule on Applications, start a new interview round, or reschedule from the
              Interviews list or interview page.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
