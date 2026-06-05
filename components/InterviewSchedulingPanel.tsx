"use client";

import { InterviewSlotPicker } from "@/components/InterviewSlotPicker";
import {
  APPLICATION_STAGE_LABELS,
  APPLICATION_STAGES,
  INTERVIEW_WORKFLOW_LABELS,
  INTERVIEW_WORKFLOW_STATUSES,
  SCHEDULE_QUEUE_LABELS,
  SCHEDULE_QUEUE_MODES,
  type InterviewDetails,
  type InterviewWorkflowStatus,
  type ScheduleQueueMode,
} from "@/types";

export interface InterviewPanelPayload {
  _id: string;
  stage: string;
  status: InterviewWorkflowStatus;
  scheduleQueueMode?: ScheduleQueueMode | null;
  interview: InterviewDetails | null;
}

interface InterviewerOption {
  _id: string;
  name: string;
}

interface InterviewSchedulingPanelProps {
  data: InterviewPanelPayload;
  interviewers: InterviewerOption[];
  error: string;
  saveOk: boolean;
  saving: boolean;
  rescheduling?: boolean;
  patchField: (key: "stage" | "status" | "scheduleQueueMode", value: string | InterviewWorkflowStatus | ScheduleQueueMode | null) => void;
  patchInterview: (partial: Partial<InterviewDetails>) => void;
  onSave: () => void;
  /** When set, shown for scheduled interviews to move back to the Schedule tab. */
  onReschedule?: () => void | Promise<void>;
}

export function InterviewSchedulingPanel({
  data,
  interviewers,
  error,
  saveOk,
  saving,
  rescheduling = false,
  patchField,
  patchInterview,
  onSave,
  onReschedule,
}: InterviewSchedulingPanelProps) {
  const iv = (data.interview ?? {}) as InterviewDetails;

  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-4 shadow dark:border-zinc-800 dark:bg-zinc-900 lg:sticky lg:top-16 lg:max-h-[calc(100vh-5rem)] lg:overflow-y-auto">
      <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">Interview scheduling</h2>
      <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
        Set date, time, and round before marking <span className="font-medium text-zinc-700 dark:text-zinc-300">Scheduled</span>.
      </p>

      {error ? <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p> : null}
      {saveOk ? <p className="mt-2 text-sm text-emerald-600 dark:text-emerald-400">Saved.</p> : null}

      <div className="mt-4 space-y-4">
        <div className="space-y-3">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-zinc-700 dark:text-zinc-300">Hiring stage</span>
            <select
              value={data.stage}
              onChange={(e) => patchField("stage", e.target.value)}
              className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
            >
              {APPLICATION_STAGES.map((s) => (
                <option key={s} value={s}>
                  {APPLICATION_STAGE_LABELS[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-zinc-700 dark:text-zinc-300">Interview status</span>
            <select
              value={data.status}
              onChange={(e) => patchField("status", e.target.value as InterviewWorkflowStatus)}
              className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
            >
              {INTERVIEW_WORKFLOW_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {INTERVIEW_WORKFLOW_LABELS[s]}
                </option>
              ))}
            </select>
          </label>
        </div>

        {data.status === "scheduling" ? (
          <div>
            <span className="mb-2 block text-sm font-medium text-zinc-700 dark:text-zinc-300">Schedule queue</span>
            <div className="inline-flex rounded-md border border-zinc-300 p-0.5 dark:border-zinc-600">
              {SCHEDULE_QUEUE_MODES.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => patchField("scheduleQueueMode", mode)}
                  className={`rounded px-3 py-1.5 text-xs font-medium ${
                    (data.scheduleQueueMode ?? "todo") === mode
                      ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                      : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                  }`}
                >
                  {SCHEDULE_QUEUE_LABELS[mode]}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div className="border-t border-zinc-100 pt-4 dark:border-zinc-800">
          <h3 className="mb-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">Scheduled slot</h3>
          <div className="space-y-3">
            <InterviewSlotPicker
              date={iv.date}
              time={iv.time}
              durationMinutes={iv.durationMinutes}
              onChange={(next) => patchInterview(next)}
            />

            <div className="flex flex-wrap items-stretch gap-x-3 gap-y-2">
              <div className="flex min-w-[3.25rem] flex-col justify-end gap-1">
                <span className="h-4 text-[11px] font-medium leading-4 text-zinc-600 dark:text-zinc-400">Round</span>
                <input
                  type="number"
                  min={1}
                  value={iv.round ?? ""}
                  onChange={(e) =>
                    patchInterview({
                      round: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                  className="box-border h-8 w-14 rounded border border-zinc-300 bg-white px-1.5 text-center text-sm tabular-nums leading-none dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
                />
              </div>
              <div className="flex flex-col justify-end gap-1">
                <span className="h-4 text-[11px] font-medium leading-4 text-zinc-600 dark:text-zinc-400">Platform</span>
                <div
                  className="inline-flex h-8 divide-x divide-zinc-300 overflow-hidden rounded-md border border-zinc-300 dark:divide-zinc-600 dark:border-zinc-600"
                  role="group"
                  aria-label="Interview platform"
                >
                  <button
                    type="button"
                    onClick={() => patchInterview({ platform: "video" })}
                    title="Video"
                    className={`flex min-h-0 min-w-[2rem] flex-1 items-center justify-center px-2 text-sm font-medium transition-colors ${
                      iv.platform !== "phone"
                        ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                        : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                    }`}
                  >
                    <span aria-hidden>💻</span>
                    <span className="sr-only">Video</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => patchInterview({ platform: "phone" })}
                    title="Phone"
                    className={`flex min-h-0 min-w-[2rem] flex-1 items-center justify-center px-2 text-sm font-medium transition-colors ${
                      iv.platform === "phone"
                        ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                        : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                    }`}
                  >
                    <span aria-hidden>📞</span>
                    <span className="sr-only">Phone</span>
                  </button>
                </div>
              </div>
              <div className="flex min-w-[8rem] flex-1 flex-col justify-end gap-1">
                <span className="h-4 text-[11px] font-medium leading-4 text-zinc-600 dark:text-zinc-400">
                  Interviewer
                </span>
                <select
                  value={iv.interviewerId ?? ""}
                  onChange={(e) => patchInterview({ interviewerId: e.target.value || undefined })}
                  className="box-border h-8 w-full min-w-0 rounded-md border border-zinc-300 bg-white px-2 text-sm leading-none dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
                >
                  <option value="">—</option>
                  {interviewers.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <label className="block text-sm">
              <span className="mb-1 block text-zinc-600 dark:text-zinc-400">Note</span>
              <textarea
                rows={3}
                value={iv.note ?? ""}
                onChange={(e) => patchInterview({ note: e.target.value })}
                className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-zinc-600 dark:text-zinc-400">Description (Markdown)</span>
              <textarea
                rows={6}
                value={iv.description ?? ""}
                onChange={(e) => patchInterview({ description: e.target.value })}
                placeholder="Prep notes, links, agenda…"
                className="w-full rounded-md border border-zinc-300 px-3 py-2 font-mono text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
              />
            </label>
          </div>
        </div>

        <div className="space-y-2">
          <button
            type="button"
            disabled={saving}
            onClick={onSave}
            className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 dark:bg-blue-500 dark:hover:bg-blue-600"
          >
            {saving ? "Saving…" : "Save interview"}
          </button>
          {data.status === "scheduled" && onReschedule ? (
            <button
              type="button"
              disabled={rescheduling || saving}
              onClick={() => void onReschedule()}
              className="w-full rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100 dark:hover:bg-amber-950/70"
            >
              {rescheduling ? "Rescheduling…" : "Reschedule (back to Schedule)"}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
