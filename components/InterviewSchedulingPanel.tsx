"use client";

import { InterviewSlotPicker } from "@/components/InterviewSlotPicker";
import { ToggleSwitch } from "@/components/ToggleSwitch";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { resolveAvatarUrl } from "@/lib/avatar";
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
import { Phone, Video } from "lucide-react";

export interface InterviewPanelPayload {
  _id: string;
  status: InterviewWorkflowStatus;
  scheduleQueueMode?: ScheduleQueueMode | null;
  interview: InterviewDetails | null;
}

interface IntervieweeOption {
  _id: string;
  name: string;
  avatar?: string | null;
}

interface InterviewSchedulingPanelProps {
  data: InterviewPanelPayload;
  interviewees: IntervieweeOption[];
  saving: boolean;
  rescheduling?: boolean;
  patchField: (key: "status" | "scheduleQueueMode", value: string | InterviewWorkflowStatus | ScheduleQueueMode | null) => void;
  patchInterview: (partial: Partial<InterviewDetails>) => void;
  onSave: () => void;
  /** When set, shown for scheduled interviews to move back to the scheduling queue. */
  onReschedule?: () => void | Promise<void>;
}

const EMPTY_INTERVIEWEE = "__none__";

function intervieweeInitials(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "?";
  const parts = trimmed.split(/[\s.@_\-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0]![0]! + parts[1]![0]!).toUpperCase();
  }
  return trimmed.slice(0, 2).toUpperCase();
}

function IntervieweeSelectItemContent({
  name,
  avatar,
}: {
  name: string;
  avatar?: string | null;
}) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar size="sm" className="size-5 shrink-0 data-[size=sm]:size-5">
        <AvatarImage src={resolveAvatarUrl(avatar)} alt="" />
        <AvatarFallback className="text-[8px] leading-none">
          {intervieweeInitials(name)}
        </AvatarFallback>
      </Avatar>
      <span className="truncate">{name}</span>
    </span>
  );
}

export function InterviewSchedulingPanel({
  data,
  interviewees,
  saving,
  rescheduling = false,
  patchField,
  patchInterview,
  onSave,
  onReschedule,
}: InterviewSchedulingPanelProps) {
  const iv = (data.interview ?? {}) as InterviewDetails;
  const selectedId = iv.intervieweeId ?? EMPTY_INTERVIEWEE;
  const selected = interviewees.find((p) => p._id === iv.intervieweeId);

  return (
    <Card className="lg:sticky lg:top-16 lg:max-h-[calc(100vh-5rem)] lg:overflow-y-auto">
      <CardHeader className="pb-3">
        <CardTitle>Interview scheduling</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-1">
          <Label className="block text-xs text-muted-foreground">Status</Label>
          <NativeSelect
            size="sm"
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
        </div>

        {data.status === "scheduling" ? (
          <div className="space-y-1">
            <Label className="block text-xs text-muted-foreground">Queue</Label>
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

        <InterviewSlotPicker
          date={iv.date}
          time={iv.time}
          durationMinutes={iv.durationMinutes}
          onChange={(next) => patchInterview(next)}
        />

        <div className="grid grid-cols-[3rem_auto_minmax(0,1fr)] items-start gap-2">
          <div className="space-y-1">
            <span className="block text-xs font-medium text-muted-foreground">Round</span>
            <Input
              type="number"
              min={1}
              value={iv.round ?? ""}
              onChange={(e) =>
                patchInterview({
                  round: e.target.value ? Number(e.target.value) : undefined,
                })
              }
              className="h-7 px-1.5 text-center tabular-nums"
            />
          </div>
          <div className="space-y-1">
            <span className="block text-xs font-medium text-muted-foreground">Platform</span>
            <ToggleSwitch
              size="sm"
              value={iv.platform === "phone" ? "phone" : "video"}
              options={[
                {
                  value: "video",
                  label: "Video",
                  icon: <Video className="size-3.5" />,
                },
                {
                  value: "phone",
                  label: "Phone",
                  icon: <Phone className="size-3.5" />,
                },
              ]}
              onChange={(platform) => patchInterview({ platform })}
              aria-label="Interview platform"
            />
          </div>
          <div className="min-w-0 space-y-1">
            <span className="block text-xs font-medium text-muted-foreground">
              Interviewee
            </span>
            <Select
              value={selectedId}
              onValueChange={(value) =>
                patchInterview({
                  intervieweeId:
                    !value || value === EMPTY_INTERVIEWEE ? undefined : String(value),
                })
              }
            >
              <SelectTrigger size="sm" className="w-full min-w-0 m-0">
                <SelectValue placeholder="—">
                  {selected ? (
                    <IntervieweeSelectItemContent
                      name={selected.name}
                      avatar={selected.avatar}
                    />
                  ) : (
                    "—"
                  )}
                </SelectValue>
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false} align="start" className="min-w-48">
                <SelectItem value={EMPTY_INTERVIEWEE}>—</SelectItem>
                {interviewees.map((p) => (
                  <SelectItem key={p._id} value={p._id}>
                    <IntervieweeSelectItemContent name={p.name} avatar={p.avatar} />
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <Label className="block text-xs text-muted-foreground">
          <span className="mb-1 block">Note</span>
          <Textarea
            rows={2}
            value={iv.note ?? ""}
            onChange={(e) => patchInterview({ note: e.target.value })}
            className="min-h-16 text-sm"
          />
        </Label>
        <Label className="block text-xs text-muted-foreground">
          <span className="mb-1 block">Description (Markdown)</span>
          <Textarea
            rows={4}
            value={iv.description ?? ""}
            onChange={(e) => patchInterview({ description: e.target.value })}
            placeholder="Prep notes, links, agenda…"
            className="min-h-24 max-h-60 font-mono text-sm"
          />
        </Label>

        <div className="space-y-2 pt-1">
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
