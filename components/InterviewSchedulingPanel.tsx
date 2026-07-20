"use client";

import { InterviewSlotPicker } from "@/components/InterviewSlotPicker";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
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
  patchField: (key: "status" | "scheduleQueueMode", value: string | InterviewWorkflowStatus | ScheduleQueueMode | null) => void;
  patchInterview: (partial: Partial<InterviewDetails>) => void;
  onSave: () => void;
  /** When set, shown for scheduled interviews to move back to the Schedule tab. */
  onReschedule?: () => void | Promise<void>;
}

const EMPTY_INTERVIEWER = "__none__";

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
    <Card className="lg:sticky lg:top-16 lg:max-h-[calc(100vh-5rem)] lg:overflow-y-auto">
      <CardHeader>
        <CardTitle>Interview scheduling</CardTitle>
        <p className="text-xs text-muted-foreground">
          Set date, time, and round before marking <span className="font-medium text-foreground">Scheduled</span>.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        {saveOk ? (
          <Alert>
            <AlertDescription className="text-emerald-600 dark:text-emerald-400">Saved.</AlertDescription>
          </Alert>
        ) : null}

        <div className="space-y-3">
          <Label className="block text-sm">
            <span className="mb-1 block">Interview status</span>
            <NativeSelect
              className="w-full"
              value={data.status}
              onChange={(e) => patchField("status", e.target.value as InterviewWorkflowStatus)}
            >
              {INTERVIEW_WORKFLOW_STATUSES.map((s) => (
                <NativeSelectOption key={s} value={s}>
                  {INTERVIEW_WORKFLOW_LABELS[s]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Label>
        </div>

        {data.status === "scheduling" ? (
          <div>
            <Label className="mb-2 block text-sm">Schedule queue</Label>
            <div className="inline-flex rounded-md border border-border bg-background p-0.5">
              {SCHEDULE_QUEUE_MODES.map((mode) => (
                <Button
                  key={mode}
                  type="button"
                  size="xs"
                  variant={(data.scheduleQueueMode ?? "todo") === mode ? "default" : "ghost"}
                  onClick={() => patchField("scheduleQueueMode", mode)}
                >
                  {SCHEDULE_QUEUE_LABELS[mode]}
                </Button>
              ))}
            </div>
          </div>
        ) : null}

        <Separator />

        <div>
          <h3 className="mb-2 text-sm font-semibold text-foreground">Scheduled slot</h3>
          <div className="space-y-3">
            <InterviewSlotPicker
              date={iv.date}
              time={iv.time}
              durationMinutes={iv.durationMinutes}
              onChange={(next) => patchInterview(next)}
            />

            <div className="flex flex-wrap items-stretch gap-x-3 gap-y-2">
              <div className="flex min-w-13 flex-col justify-end gap-1">
                <span className="h-4 text-[11px] font-medium leading-4 text-muted-foreground">Round</span>
                <Input
                  type="number"
                  min={1}
                  value={iv.round ?? ""}
                  onChange={(e) =>
                    patchInterview({
                      round: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                  className="box-border h-8 w-14 px-1.5 text-center tabular-nums leading-none"
                />
              </div>
              <div className="flex flex-col justify-end gap-1">
                <span className="h-4 text-[11px] font-medium leading-4 text-muted-foreground">Platform</span>
                <div
                  className="inline-flex h-8 divide-x divide-border overflow-hidden rounded-md border border-border"
                  role="group"
                  aria-label="Interview platform"
                >
                  <Button
                    type="button"
                    size="sm"
                    variant={iv.platform !== "phone" ? "default" : "ghost"}
                    onClick={() => patchInterview({ platform: "video" })}
                    title="Video"
                    className="min-h-0 min-w-8 flex-1 rounded-none px-2"
                  >
                    <span aria-hidden>💻</span>
                    <span className="sr-only">Video</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={iv.platform === "phone" ? "default" : "ghost"}
                    onClick={() => patchInterview({ platform: "phone" })}
                    title="Phone"
                    className="min-h-0 min-w-8 flex-1 rounded-none px-2"
                  >
                    <span aria-hidden>📞</span>
                    <span className="sr-only">Phone</span>
                  </Button>
                </div>
              </div>
              <div className="flex min-w-32 flex-1 flex-col justify-end gap-1">
                <span className="h-4 text-[11px] font-medium leading-4 text-muted-foreground">
                  Interviewer
                </span>
                <NativeSelect
                  size="sm"
                  className="h-8 w-full"
                  value={iv.interviewerId ?? EMPTY_INTERVIEWER}
                  onChange={(e) =>
                    patchInterview({
                      interviewerId:
                        !e.target.value || e.target.value === EMPTY_INTERVIEWER
                          ? undefined
                          : e.target.value,
                    })
                  }
                >
                  <NativeSelectOption value={EMPTY_INTERVIEWER}>—</NativeSelectOption>
                  {interviewers.map((p) => (
                    <NativeSelectOption key={p._id} value={p._id}>
                      {p.name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
            </div>
            <Label className="block text-sm">
              <span className="mb-1 block text-muted-foreground">Note</span>
              <Textarea
                rows={3}
                value={iv.note ?? ""}
                onChange={(e) => patchInterview({ note: e.target.value })}
              />
            </Label>
            <Label className="block text-sm">
              <span className="mb-1 block text-muted-foreground">Description (Markdown)</span>
              <Textarea
                rows={6}
                value={iv.description ?? ""}
                onChange={(e) => patchInterview({ description: e.target.value })}
                placeholder="Prep notes, links, agenda…"
                className="font-mono"
              />
            </Label>
          </div>
        </div>

        <div className="space-y-2">
          <Button type="button" disabled={saving} onClick={onSave} className="w-full">
            {saving ? "Saving…" : "Save interview"}
          </Button>
          {data.status === "scheduled" && onReschedule ? (
            <Button
              type="button"
              variant="outline"
              disabled={rescheduling || saving}
              onClick={() => void onReschedule()}
              className={cn(
                "w-full border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100",
                "dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100 dark:hover:bg-amber-950/70"
              )}
            >
              {rescheduling ? "Rescheduling…" : "Reschedule (back to Schedule)"}
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
