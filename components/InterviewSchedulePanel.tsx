"use client";

import { Loader2Icon, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  SCHEDULE_QUEUE_LABELS,
  type InterviewDetails,
  type ScheduleQueueMode,
} from "@/types";
import { cn } from "@/lib/utils";

export interface SchedulePanelRow {
  _id: string;
  associatedApplication: string;
  associatedProfile: string;
  associatedJob: { company: string; title: string; link: string } | null;
  scheduleQueueMode?: ScheduleQueueMode | null;
  interview?: InterviewDetails | null;
  applicationCreatedAt?: string;
  updatedAt: string;
}

function roundLabel(iv: InterviewDetails | null | undefined): string | null {
  const r = iv?.round;
  if (r === undefined || r === null || `${r}`.trim() === "") return null;
  return String(r).trim();
}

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

export function InterviewSchedulePanel({
  rows,
  loading,
  profileMap,
  onClose,
  onOpenInterview,
}: {
  rows: SchedulePanelRow[];
  loading?: boolean;
  profileMap: Record<string, string>;
  onClose: () => void;
  onOpenInterview: (row: SchedulePanelRow) => void;
}) {
  const sorted = [...rows].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );

  return (
    <div className="flex h-full min-h-0 flex-col p-px">
      <Card
        size="sm"
        className="flex h-full min-h-0 w-full flex-col gap-0 overflow-hidden"
      >
        <CardHeader className="shrink-0 flex items-center justify-between border-b [.border-b]:pb-3">
          <CardTitle className="flex items-center gap-2">
            Schedule
            {rows.length > 0 ? (
              <Badge variant="secondary" className="tabular-nums">
                {rows.length}
              </Badge>
            ) : null}
          </CardTitle>
          <CardAction className="self-center">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Close schedule panel"
              onClick={onClose}
            >
              <X className="size-4" />
            </Button>
          </CardAction>
        </CardHeader>

        <CardContent className="flex min-h-0 flex-1 flex-col overflow-hidden p-0">
          {loading ? (
            <div className="flex flex-1 items-center justify-center py-8">
              <Loader2Icon className="size-6 animate-spin text-muted-foreground" />
            </div>
          ) : sorted.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">
              No interviews to schedule
            </p>
          ) : (
            <ScrollArea className="min-h-0 flex-1">
              <ul className="flex flex-col gap-1.5 p-2">
                {sorted.map((row) => {
                  const company = row.associatedJob?.company?.trim() || "—";
                  const title = row.associatedJob?.title?.trim() || "—";
                  const mode = row.scheduleQueueMode ?? "todo";
                  const round = roundLabel(row.interview);
                  const profileId = row.associatedProfile;
                  const profileName = profileMap[profileId] || profileId || "—";
                  const updatedAgo = row.updatedAt ? formatTimeAgo(row.updatedAt) : "";

                  return (
                    <li key={row._id}>
                      <button
                        type="button"
                        className={cn(
                          "flex w-full flex-col gap-1 rounded-lg border border-border/80 bg-card px-2.5 py-2 text-left transition-colors",
                          "hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                        )}
                        onClick={() => onOpenInterview(row)}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="min-w-0 truncate text-sm font-medium text-foreground">
                            {company}
                          </span>
                          <div className="flex shrink-0 items-center gap-1">
                            {round ? (
                              <Badge
                                variant="outline"
                                className="h-auto rounded-full px-1.5 py-px text-[10px] font-semibold tabular-nums"
                                title={`Round ${round}`}
                              >
                                {round}
                              </Badge>
                            ) : null}
                            <Badge
                              variant={mode === "todo" ? "default" : "secondary"}
                              className="h-auto px-1.5 py-px text-[10px]"
                            >
                              {SCHEDULE_QUEUE_LABELS[mode]}
                            </Badge>
                          </div>
                        </div>
                        <span className="min-w-0 truncate text-xs text-foreground/90">
                          {title}
                        </span>
                        <div className="flex min-w-0 items-center justify-between gap-2">
                          <span className="min-w-0 truncate text-xs text-muted-foreground">
                            {profileName}
                          </span>
                          {updatedAgo ? (
                            <span
                              className="shrink-0 text-[10px] text-muted-foreground"
                              title={new Date(row.updatedAt).toLocaleString()}
                            >
                              {updatedAgo}
                            </span>
                          ) : null}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </ScrollArea>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
