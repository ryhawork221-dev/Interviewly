"use client";

import {
  AlarmClock,
  CircleCheck,
  CircleX,
  ClipboardCheck,
  Clock,
  Ellipsis,
  Send,
  Video,
} from "lucide-react";
import { DeadlineCountdown } from "@/components/DeadlineCountdown";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { resolveAvatarUrl } from "@/lib/avatar";
import type { TaskRecord } from "@/lib/graphql/api";
import { profileBadgeStyle, resolveProfileColor } from "@/lib/profileTimelineColor";
import {
  APPLICATION_STATUS_LABELS,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  TASK_TYPE_LABELS,
  type ApplicationStatus,
  type TaskStatus,
  type TaskType,
} from "@/types";

const TYPE_ICONS = {
  assessment: ClipboardCheck,
  async_interview: Video,
  other: Ellipsis,
} as const;

const STATUS_ICONS = {
  pending: Clock,
  submitted: Send,
  passed: CircleCheck,
  failed: CircleX,
  overdue: AlarmClock,
} as const;

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0]![0]! + parts[1]![0]!).toUpperCase();
  return (parts[0] ?? "?").slice(0, 2).toUpperCase();
}

export function TaskViewDialog({
  open,
  task,
  onOpenChange,
  onStatusChange,
  onEdit,
  onDelete,
}: {
  open: boolean;
  task: TaskRecord | null;
  onOpenChange: (open: boolean) => void;
  onStatusChange?: (status: TaskStatus) => void;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const type = (task?.type ?? "other") as TaskType;
  const status = (task?.status ?? "pending") as TaskStatus;
  const TypeIcon = TYPE_ICONS[type] ?? Ellipsis;
  const StatusIcon = STATUS_ICONS[status] ?? Clock;
  const assigneeName = task?.assigneeName?.trim() || "";
  const createdByName = task?.createdByName?.trim() || "";
  const applicationStatus = task?.applicationStatus
    ? APPLICATION_STATUS_LABELS[task.applicationStatus as ApplicationStatus] ?? task.applicationStatus
    : "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[min(90vh,40rem)] w-full max-w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl">
        <DialogHeader className="shrink-0 border-b px-4 py-3 pr-12">
          <DialogTitle>Task</DialogTitle>
        </DialogHeader>
        {task ? (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="shrink-0 space-y-2 border-b px-4 py-2.5">
              <div className="flex items-center justify-between gap-4">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  {task.applicationId ? (
                    <p className="min-w-0 truncate text-sm">
                      <span className="font-medium">{task.company || "Untitled company"}</span>
                      <span className="text-muted-foreground"> · {task.jobTitle || "Untitled role"}</span>
                    </p>
                  ) : (
                    <p className="text-sm text-muted-foreground">No application</p>
                  )}
                  {task.profileId ? (
                    <Badge
                      variant="outline"
                      style={profileBadgeStyle(resolveProfileColor(task.profileId, task.profileColor))}
                      className="max-w-40 truncate border font-medium"
                    >
                      {task.profileName?.trim() || task.profileId}
                    </Badge>
                  ) : null}
                  {applicationStatus ? <Badge variant="outline">{applicationStatus}</Badge> : null}
                </div>
                {task.status === "pending" ? <DeadlineCountdown deadline={task.deadline} /> : null}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <span className="inline-flex items-center gap-1">
                  <TypeIcon className="size-3.5 shrink-0" />
                  {TASK_TYPE_LABELS[type] ?? task.type}
                </span>
                <span className="inline-flex items-center gap-1">
                  <StatusIcon className="size-3.5 shrink-0" />
                  {TASK_STATUS_LABELS[status] ?? task.status}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Avatar className="size-5">
                    <AvatarImage src={resolveAvatarUrl(task.assigneeAvatar)} alt="" />
                    <AvatarFallback className="text-[9px]">{initials(assigneeName || "?")}</AvatarFallback>
                  </Avatar>
                  <span className="truncate">{assigneeName || "—"}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">Creator</span>
                  <Avatar className="size-5">
                    <AvatarImage src={resolveAvatarUrl(task.createdByAvatar)} alt="" />
                    <AvatarFallback className="text-[9px]">{initials(createdByName || "?")}</AvatarFallback>
                  </Avatar>
                  <span className="truncate">{createdByName || "—"}</span>
                </span>
              </div>
            </div>
            <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-3">
              <p className="text-sm wrap-break-word whitespace-pre-wrap">{task.description?.trim() || "—"}</p>
            </div>
          </div>
        ) : (
          <p className="p-6 text-sm text-muted-foreground">This task is not on the current page.</p>
        )}
        <DialogFooter className="mx-0 mt-0 mb-0 shrink-0 rounded-none sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {task && onStatusChange ? (
              <NativeSelect
                size="sm"
                aria-label="Task status"
                value={status}
                onChange={(event) => onStatusChange(event.target.value as TaskStatus)}
              >
                {TASK_STATUSES.map((item) => (
                  <NativeSelectOption key={item} value={item}>
                    {TASK_STATUS_LABELS[item]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {onEdit ? (
              <Button type="button" variant="outline" onClick={onEdit}>
                Edit
              </Button>
            ) : null}
            {onDelete ? (
              <Button type="button" variant="destructive" onClick={onDelete}>
                Delete
              </Button>
            ) : null}
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
