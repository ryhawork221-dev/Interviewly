"use client";

import { Loader2Icon, X } from "lucide-react";
import { DeadlineCountdown } from "@/components/DeadlineCountdown";
import { ProfileNameLink } from "@/components/ProfileNameLink";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { resolveAvatarUrl } from "@/lib/avatar";
import type { TaskRecord } from "@/lib/graphql/api";
import { cn } from "@/lib/utils";
import {
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  TASK_TYPE_LABELS,
  type TaskStatus,
  type TaskType,
} from "@/types";

function formatTimeAgo(iso: string): string {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const delta = Date.now() - t;
  const min = Math.floor(delta / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day}d ago`;
  const month = Math.floor(day / 30);
  if (month < 12) return `${month}mo ago`;
  return `${Math.floor(month / 12)}y ago`;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0]![0]! + parts[1]![0]!).toUpperCase();
  return (parts[0] ?? "?").slice(0, 2).toUpperCase();
}

function taskTypeBadgeClass(type: string): string {
  switch (type) {
    case "assessment":
      return "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200";
    case "async_interview":
      return "bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-200";
    default:
      return "bg-muted text-muted-foreground";
  }
}

function TaskListItem({
  row,
  onSelect,
}: {
  row: TaskRecord;
  onSelect: (task: TaskRecord) => void;
}) {
  const hasApplication = Boolean(row.applicationId);
  const company = hasApplication
    ? row.company?.trim() || "—"
    : row.description?.trim() || "Task";
  const title = hasApplication ? row.jobTitle?.trim() || "—" : "";
  const type = (row.type || "other") as TaskType;
  const assigneeName = row.assigneeName?.trim() || "";
  const createdByName = row.createdByName?.trim() || "";
  const updatedAgo = row.updatedAt ? formatTimeAgo(row.updatedAt) : "";
  const showCountdown = row.status === "pending";

  return (
    <li>
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelect(row)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onSelect(row);
          }
        }}
        className="flex w-full cursor-pointer flex-col gap-0.5 rounded-lg border border-border/80 bg-card px-2 py-1.5 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <span className="block min-w-0 truncate text-sm font-medium text-foreground">
              {company}
            </span>
            {title ? (
              <span className="mt-0.5 block min-w-0 truncate text-xs text-foreground/90">{title}</span>
            ) : null}
          </div>
          <div className="flex shrink-0 flex-col items-end gap-0.5">
            <Badge
              className={cn(
                "h-auto border-transparent px-1.5 py-px text-[10px]",
                taskTypeBadgeClass(type)
              )}
            >
              {TASK_TYPE_LABELS[type] ?? row.type}
            </Badge>
            {row.profileId ? (
              <ProfileNameLink
                profileId={row.profileId}
                label={row.profileName || row.profileId}
                detailLink={row.profileDetailLink}
                color={row.profileColor}
                className="h-auto max-w-[7.5rem] px-1.5 py-px text-[10px]"
                onLinkClick={(event) => event.stopPropagation()}
              />
            ) : null}
          </div>
        </div>
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            {assigneeName || row.assigneeId ? (
              <span className="flex min-w-0 items-center gap-1">
                <Avatar className="size-4">
                  <AvatarImage src={resolveAvatarUrl(row.assigneeAvatar)} alt="" />
                  <AvatarFallback className="text-[8px]">
                    {initials(assigneeName || "?")}
                  </AvatarFallback>
                </Avatar>
                <span className="truncate text-[10px] text-muted-foreground">
                  {assigneeName || "Assigned"}
                </span>
              </span>
            ) : null}
            {createdByName || row.createdById ? (
              <span className="flex min-w-0 items-center gap-1">
                <span className="shrink-0 text-[10px] text-muted-foreground">by</span>
                <Avatar className="size-4">
                  <AvatarImage src={resolveAvatarUrl(row.createdByAvatar)} alt="" />
                  <AvatarFallback className="text-[8px]">
                    {initials(createdByName || "?")}
                  </AvatarFallback>
                </Avatar>
                <span className="truncate text-[10px] text-muted-foreground">
                  {createdByName || "Unknown"}
                </span>
              </span>
            ) : null}
          </div>
          {showCountdown ? (
            <div className="shrink-0" onClick={(event) => event.stopPropagation()}>
              <DeadlineCountdown deadline={row.deadline} size="xs" />
            </div>
          ) : updatedAgo ? (
            <span
              className="shrink-0 text-[10px] text-muted-foreground"
              title={row.updatedAt ? new Date(row.updatedAt).toLocaleString() : undefined}
            >
              {updatedAgo}
            </span>
          ) : null}
        </div>
      </div>
    </li>
  );
}

export function InterviewTasksPanel({
  rows,
  loading,
  status,
  pendingCount,
  onStatusChange,
  onClose,
  onSelect,
  onCreate,
}: {
  rows: TaskRecord[];
  loading?: boolean;
  status: TaskStatus;
  pendingCount: number;
  onStatusChange: (status: TaskStatus) => void;
  onClose: () => void;
  onSelect: (task: TaskRecord) => void;
  onCreate: () => void;
}) {
  const emptyLabel = TASK_STATUS_LABELS[status].toLowerCase();

  return (
    <div className="relative flex h-full min-h-0 flex-col p-px">
      <Card
        size="sm"
        className="flex h-full min-h-0 w-full flex-col gap-0 overflow-hidden pt-0"
      >
        <CardHeader className="flex h-12 shrink-0 flex-row items-center justify-between gap-2 rounded-t-xl border-b px-(--card-spacing) [.border-b]:pb-0">
          <CardTitle className="leading-none">Tasks</CardTitle>
          <div className="flex items-center gap-1">
            <Button type="button" size="xs" onClick={onCreate}>
              New task
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Close tasks panel"
              onClick={onClose}
            >
              <X className="size-4" />
            </Button>
          </div>
        </CardHeader>
        <div
          role="tablist"
          aria-label="Task status"
          className="flex w-full shrink-0 flex-nowrap border-b"
        >
          {TASK_STATUSES.map((item) => {
            const selected = status === item;
            return (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onStatusChange(item)}
                className={cn(
                  "relative inline-flex h-7 w-1/5 min-w-0 items-center justify-center gap-0.5 px-0.5 text-[10px] font-medium whitespace-nowrap",
                  selected
                    ? "text-foreground after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {TASK_STATUS_LABELS[item]}
                {item === "pending" && pendingCount > 0 ? (
                  <Badge
                    variant="secondary"
                    className="h-4 min-w-4 rounded-full bg-destructive px-1 text-[10px] font-bold text-highlight-foreground tabular-nums"
                  >
                    {pendingCount > 99 ? "99+" : pendingCount}
                  </Badge>
                ) : null}
              </button>
            );
          })}
        </div>
        <div className="flex min-h-0 flex-1 flex-col">
          <CardContent className="relative flex min-h-0 flex-1 flex-col overflow-hidden p-0">
            {loading ? (
              <div className="flex flex-1 items-center justify-center py-8">
                <Loader2Icon className="size-6 animate-spin text-muted-foreground" />
              </div>
            ) : rows.length === 0 ? (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                No {emptyLabel} tasks
              </p>
            ) : (
              <ScrollArea className="min-h-0 flex-1">
                <ul className="flex flex-col gap-1 p-1.5">
                  {rows.map((row) => (
                    <TaskListItem key={row._id} row={row} onSelect={onSelect} />
                  ))}
                </ul>
              </ScrollArea>
            )}
          </CardContent>
        </div>
      </Card>
    </div>
  );
}
