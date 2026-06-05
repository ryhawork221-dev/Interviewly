"use client";

import { useEffect, useState } from "react";
import { JobTitleLink } from "@/components/JobTitleLink";
import { MarkdownContent } from "@/components/MarkdownContent";
import { ProfileNameLink } from "@/components/ProfileNameLink";
import { interviewDetailSlug } from "@/lib/interviewSlug";
import {
  INTERVIEW_WORKFLOW_LABELS,
  applicationStageLabel,
  type InterviewDetails,
  type InterviewWorkflowStatus,
} from "@/types";

export type InterviewDescriptionSheetRow = {
  _id: string;
  associatedApplication: string;
  associatedProfile: string;
  associatedJob: { company: string; title: string; link: string } | null;
  stage?: string;
  status?: InterviewWorkflowStatus;
  interview?: InterviewDetails | null;
};

export function InterviewDescriptionSheet({
  row,
  profileMap,
  profileDetailLinks,
  whoLabel,
  onClose,
  onOpenInterview,
  onSaved,
}: {
  row: InterviewDescriptionSheetRow;
  profileMap: Record<string, string>;
  profileDetailLinks?: Record<string, string>;
  whoLabel: (iv: InterviewDetails | null | undefined) => string;
  onClose: () => void;
  onOpenInterview: () => void;
  onSaved: (description: string) => void;
}) {
  const iv = row.interview;
  const storedDescription = iv?.description ?? "";
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(storedDescription);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setEditing(false);
    setDraft(storedDescription);
    setError("");
  }, [row._id, storedDescription]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const saveDescription = async () => {
    setSaving(true);
    setError("");
    try {
      const slug = interviewDetailSlug(row.associatedApplication, row._id);
      const res = await fetch(`/api/interviews/${encodeURIComponent(slug)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          interview: {
            ...(iv ?? {}),
            description: draft.trim(),
          },
        }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error((j as { error?: string }).error || "Save failed");
      onSaved(draft.trim());
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const company = row.associatedJob?.company?.trim() || "—";
  const profileName = profileMap[row.associatedProfile] ?? row.associatedProfile;

  return (
    <>
      <button
        type="button"
        aria-label="Close panel"
        className="fixed inset-0 z-[140] bg-black/20"
        onClick={onClose}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="interview-description-sheet-title"
        className="fixed bottom-0 right-0 top-14 z-[150] flex w-full max-w-md min-w-0 flex-col overflow-hidden border-l border-zinc-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
      >
        <div className="flex items-start justify-between gap-3 border-b border-zinc-200 px-4 py-3 dark:border-zinc-700">
          <div className="min-w-0 flex-1">
            <h2
              id="interview-description-sheet-title"
              className="text-sm font-semibold text-zinc-900 dark:text-zinc-100"
            >
              <ProfileNameLink
                profileId={row.associatedProfile}
                label={profileName}
                detailLink={profileDetailLinks?.[row.associatedProfile]}
                className="text-sm font-semibold text-zinc-900 dark:text-zinc-100"
              />
            </h2>
            <p className="mt-0.5 truncate text-xs text-zinc-600 dark:text-zinc-400">{company}</p>
            {row.associatedJob?.title ? (
              <JobTitleLink
                title={row.associatedJob.title}
                link={row.associatedJob.link}
                linkClassName="text-xs text-blue-600 hover:underline dark:text-blue-400"
              />
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-md p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            aria-label="Close"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 border-b border-zinc-100 px-4 py-3 text-xs dark:border-zinc-800">
          <div>
            <dt className="text-zinc-500 dark:text-zinc-400">Date</dt>
            <dd className="font-medium text-zinc-800 dark:text-zinc-200">{iv?.date ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-zinc-500 dark:text-zinc-400">Time</dt>
            <dd className="font-medium text-zinc-800 dark:text-zinc-200">{iv?.time ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-zinc-500 dark:text-zinc-400">Who</dt>
            <dd className="font-medium text-zinc-800 dark:text-zinc-200">{whoLabel(iv)}</dd>
          </div>
          <div>
            <dt className="text-zinc-500 dark:text-zinc-400">Status</dt>
            <dd className="font-medium text-zinc-800 dark:text-zinc-200">
              {row.status ? INTERVIEW_WORKFLOW_LABELS[row.status] : "—"}
            </dd>
          </div>
          {row.stage ? (
            <div className="col-span-2">
              <dt className="text-zinc-500 dark:text-zinc-400">Stage</dt>
              <dd className="font-medium text-zinc-800 dark:text-zinc-200">
                {applicationStageLabel(row.stage)}
              </dd>
            </div>
          ) : null}
        </dl>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-zinc-100 px-4 py-2 dark:border-zinc-800">
            <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              Description
            </span>
            {!editing ? (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="rounded-md px-2 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
              >
                Edit
              </button>
            ) : (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setDraft(storedDescription);
                    setEditing(false);
                    setError("");
                  }}
                  className="rounded-md px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveDescription()}
                  className="rounded-md bg-blue-600 px-2 py-1 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 dark:bg-blue-500 dark:hover:bg-blue-600"
                >
                  {saving ? "Saving…" : "Save"}
                </button>
              </div>
            )}
          </div>

          <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-3">
            {error ? <p className="mb-2 text-sm text-red-600 dark:text-red-400">{error}</p> : null}
            {editing ? (
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={16}
                placeholder="Markdown supported…"
                className="h-full min-h-[12rem] w-full resize-y rounded-md border border-zinc-300 bg-white px-3 py-2 font-mono text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
              />
            ) : (
              <MarkdownContent markdown={storedDescription} />
            )}
          </div>
        </div>

        <div className="border-t border-zinc-200 p-4 dark:border-zinc-700">
          <button
            type="button"
            onClick={onOpenInterview}
            className="w-full rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            Open interview
          </button>
        </div>
      </aside>
    </>
  );
}
