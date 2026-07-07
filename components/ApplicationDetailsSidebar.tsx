"use client";

import Link from "next/link";
import { format } from "date-fns";
import { JobTitleLink } from "@/components/JobTitleLink";
import { ProfileNameLink } from "@/components/ProfileNameLink";
import { interviewDetailSlug } from "@/lib/interviewSlug";
import { interviewScheduledAtMs } from "@/lib/interviewScheduledAt";
import {
  APPLICATION_STATUSES,
  APPLICATION_STATUS_LABELS,
  INTERVIEW_WORKFLOW_LABELS,
} from "@/types";
import type { ApplicationDetailModel, ApplicationInterviewListRow } from "@/components/applicationDetailTypes";

interface ApplicationDetailsSidebarProps {
  application: ApplicationDetailModel;
  applicationId: string;
  profileMap: Record<string, string>;
  /** Profile id → detail URL for linked profile name */
  profileDetailLinks?: Record<string, string>;
  interviews: ApplicationInterviewListRow[];
  onStartNewInterview: () => void;
  onDeleteApplication: () => void;
  /** When set, that interview row is styled as the active context */
  highlightInterviewId?: string;
  /** Change the application's pipeline status. */
  onChangeStatus?: (status: string) => void;
  /** When true, show bot/manual source and allow toggling via onToggleBot. */
  isAdmin?: boolean;
  /** Toggle whether the application was created by the bot (admin only). */
  onToggleBot?: (bot: boolean) => void;
}

export function ApplicationDetailsSidebar({
  application,
  applicationId,
  profileMap,
  profileDetailLinks,
  interviews,
  onStartNewInterview,
  onDeleteApplication,
  highlightInterviewId,
  onChangeStatus,
  isAdmin = false,
  onToggleBot,
}: ApplicationDetailsSidebarProps) {
  /** Descending by scheduled date+time (latest slot first); rows without a date last (by updatedAt desc). */
  const interviewsSorted = [...interviews].sort((a, b) => {
    const ta = interviewScheduledAtMs(a.interview);
    const tb = interviewScheduledAtMs(b.interview);
    if (ta !== null && tb !== null && ta !== tb) return tb - ta;
    if (ta !== null && tb === null) return -1;
    if (ta === null && tb !== null) return 1;
    const ua = Date.parse(a.updatedAt ?? "");
    const ub = Date.parse(b.updatedAt ?? "");
    const safeUa = Number.isFinite(ua) ? ua : 0;
    const safeUb = Number.isFinite(ub) ? ub : 0;
    return safeUb - safeUa;
  });

  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-4 shadow dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="mb-3 text-lg font-semibold text-zinc-900 dark:text-zinc-100">Application details</h2>
      <dl className="space-y-2 text-sm">
        <div>
          <dt className="text-zinc-500 dark:text-zinc-400">Company</dt>
          <dd className="font-medium text-zinc-900 dark:text-zinc-100">
            {application.associatedJob?.company ?? "—"}
          </dd>
        </div>
        <div>
          <dt className="text-zinc-500 dark:text-zinc-400">Job title</dt>
          <dd className="font-medium">
            <JobTitleLink
              title={application.associatedJob?.title}
              link={application.associatedJob?.link}
              className="text-zinc-900 dark:text-zinc-100"
              linkClassName="text-blue-600 hover:underline dark:text-blue-400"
            />
          </dd>
        </div>
        <div>
          <dt className="text-zinc-500 dark:text-zinc-400">Profile</dt>
          <dd className="font-medium text-zinc-900 dark:text-zinc-100">
            <ProfileNameLink
              profileId={application.associatedProfile}
              label={profileMap[application.associatedProfile] ?? application.associatedProfile}
              detailLink={profileDetailLinks?.[application.associatedProfile]}
              className="font-medium text-zinc-900 dark:text-zinc-100"
            />
          </dd>
        </div>
        <div>
          <dt className="text-zinc-500 dark:text-zinc-400">Status</dt>
          <dd className="mt-1">
            {onChangeStatus ? (
              <select
                value={application.status}
                onChange={(e) => onChangeStatus(e.target.value)}
                className="w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
              >
                {APPLICATION_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {APPLICATION_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            ) : (
              <span className="font-medium text-zinc-900 dark:text-zinc-100">
                {APPLICATION_STATUS_LABELS[
                  application.status as keyof typeof APPLICATION_STATUS_LABELS
                ] ?? application.status}
              </span>
            )}
          </dd>
        </div>
        {isAdmin ? (
          <div>
            <dt className="text-zinc-500 dark:text-zinc-400">Source</dt>
            <dd className="mt-1">
              {onToggleBot ? (
                <button
                  type="button"
                  onClick={() => onToggleBot(!application.bot)}
                  className={[
                    "rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors",
                    application.bot
                      ? "bg-violet-100 text-violet-800 hover:bg-violet-200 dark:bg-violet-900/40 dark:text-violet-200 dark:hover:bg-violet-900/60"
                      : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700",
                  ].join(" ")}
                  title="Click to toggle"
                >
                  {application.bot ? "Bot" : "Manual"}
                </button>
              ) : (
                <span className="font-medium text-zinc-900 dark:text-zinc-100">
                  {application.bot ? "Bot" : "Manual"}
                </span>
              )}
            </dd>
          </div>
        ) : null}
        <div>
          <dt className="text-zinc-500 dark:text-zinc-400">Created</dt>
          <dd className="text-zinc-700 dark:text-zinc-300">
            {application.createdAt ? format(new Date(application.createdAt), "MMM d, yyyy HH:mm") : "—"}
          </dd>
        </div>
        <div>
          <dt className="text-zinc-500 dark:text-zinc-400">Updated</dt>
          <dd className="text-zinc-700 dark:text-zinc-300">
            {application.updatedAt ? format(new Date(application.updatedAt), "MMM d, yyyy HH:mm") : "—"}
          </dd>
        </div>
      </dl>
      <div className="mt-4 border-t border-zinc-200 pt-4 text-sm dark:border-zinc-700">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="font-medium text-zinc-900 dark:text-zinc-100">Interviews</h3>
          <button
            type="button"
            onClick={() => onStartNewInterview()}
            className="rounded bg-amber-100 px-2 py-1 text-xs font-medium text-amber-900 hover:bg-amber-200 dark:bg-amber-900/30 dark:text-amber-200 dark:hover:bg-amber-900/50"
          >
            New / schedule
          </button>
        </div>
        <p className="mb-2 text-xs text-zinc-500 dark:text-zinc-400">
          Each interview has its own workflow and round. Open one to set date, time, and interviewer.
        </p>
        {interviews.length === 0 ? (
          <p className="text-xs text-zinc-500 dark:text-zinc-400">No interview rows yet.</p>
        ) : (
          <ul className="space-y-2">
            {interviewsSorted.map((iv) => {
              const href = `/interviews/${interviewDetailSlug(application._id, iv._id)}`;
              const active = highlightInterviewId && iv._id === highlightInterviewId;
              return (
                <li key={iv._id}>
                  <Link
                    href={href}
                    className={[
                      "block rounded-md border px-2 py-2 text-xs transition-colors",
                      active
                        ? "border-blue-400 bg-blue-50 font-medium text-blue-900 dark:border-blue-600 dark:bg-blue-950/50 dark:text-blue-100"
                        : iv.status === "rescheduled" || iv.status === "canceled"
                          ? "border-zinc-200 bg-zinc-100/80 text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900/50 dark:text-zinc-400"
                          : "border-zinc-200 bg-zinc-50 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800/80 dark:hover:bg-zinc-800",
                    ].join(" ")}
                  >
                    <span className="font-medium text-zinc-800 dark:text-zinc-200">
                      {INTERVIEW_WORKFLOW_LABELS[iv.status] ?? iv.status}
                    </span>
                    {iv.interview?.date ? (
                      <span className="ml-2 text-zinc-600 dark:text-zinc-400">
                        {iv.interview.date}
                        {iv.interview.time ? ` · ${iv.interview.time}` : ""}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="mt-4 flex gap-2">
        <Link
          href={`/applications/${applicationId}/edit`}
          className="flex-1 rounded bg-zinc-200 py-2 text-center text-sm font-medium text-zinc-800 hover:bg-zinc-300 dark:bg-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-600"
        >
          Edit
        </Link>
        <button
          type="button"
          onClick={onDeleteApplication}
          className="flex-1 rounded bg-red-100 py-2 text-sm font-medium text-red-700 hover:bg-red-200 dark:bg-red-900/30 dark:text-red-400 dark:hover:bg-red-900/50"
        >
          Delete application
        </button>
      </div>
    </div>
  );
}
