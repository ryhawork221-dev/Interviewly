"use client";

import Link from "next/link";
import { useCallback, useMemo } from "react";
import { format } from "date-fns";
import { ApplicationBotToggle } from "@/components/ApplicationBotToggle";
import { InterviewHistoryTimeline } from "@/components/InterviewHistoryTimeline";
import { JobTitleLink } from "@/components/JobTitleLink";
import { ProfileNameLink } from "@/components/ProfileNameLink";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import {
  APPLICATION_STATUSES,
  APPLICATION_STATUS_LABELS,
} from "@/types";
import type { ApplicationDetailModel, ApplicationInterviewListRow } from "@/components/applicationDetailTypes";

type TimelineInterview = ApplicationInterviewListRow["interview"];

interface ApplicationDetailsSidebarProps {
  application: ApplicationDetailModel;
  applicationId: string;
  profileMap: Record<string, string>;
  /** Profile id → detail URL for linked profile name */
  profileDetailLinks?: Record<string, string>;
  /** Profile id → `#RRGGBB` accent color */
  profileColors?: Record<string, string>;
  /** Interviewee id → display name */
  intervieweeMap?: Record<string, string>;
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
  profileColors,
  intervieweeMap = {},
  interviews,
  onStartNewInterview,
  onDeleteApplication,
  highlightInterviewId,
  onChangeStatus,
  isAdmin = false,
  onToggleBot,
}: ApplicationDetailsSidebarProps) {
  const whoLabel = useCallback(
    (iv: TimelineInterview): string => {
      if (!iv) return "—";
      if (iv.intervieweeId && intervieweeMap[iv.intervieweeId]) {
        return intervieweeMap[iv.intervieweeId]!;
      }
      if (iv.who?.trim()) return iv.who.trim();
      return "—";
    },
    [intervieweeMap]
  );

  const interviewCountLabel = useMemo(() => {
    const n = interviews.length;
    return n === 1 ? "1 interview" : `${n} interviews`;
  }, [interviews.length]);

  return (
    <Card className="max-h-full overflow-y-auto">
      <CardHeader>
        <CardTitle>Application details</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="space-y-2 text-sm">
          <div>
            <dt className="text-muted-foreground">Company</dt>
            <dd className="font-medium text-foreground">
              {application.associatedJob?.company ?? "—"}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Job title</dt>
            <dd className="font-medium">
              <JobTitleLink
                title={application.associatedJob?.title}
                link={application.associatedJob?.link}
                className="text-foreground"
                wrap
              />
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Profile</dt>
            <dd className="font-medium text-foreground">
              <ProfileNameLink
                profileId={application.associatedProfile}
                label={profileMap[application.associatedProfile] ?? application.associatedProfile}
                detailLink={profileDetailLinks?.[application.associatedProfile]}
                color={profileColors?.[application.associatedProfile]}
                className="font-medium text-foreground"
              />
            </dd>
          </div>
          <div className={cn("grid gap-3", isAdmin ? "grid-cols-2" : "grid-cols-1")}>
            <div>
              <dt className="text-muted-foreground">Status</dt>
              <dd className="mt-1">
                {onChangeStatus ? (
                  <NativeSelect
                    className="w-full"
                    value={application.status}
                    onChange={(e) => onChangeStatus(e.target.value)}
                  >
                    {APPLICATION_STATUSES.map((s) => (
                      <NativeSelectOption key={s} value={s}>
                        {APPLICATION_STATUS_LABELS[s]}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                ) : (
                  <span className="font-medium text-foreground">
                    {APPLICATION_STATUS_LABELS[
                      application.status as keyof typeof APPLICATION_STATUS_LABELS
                    ] ?? application.status}
                  </span>
                )}
              </dd>
            </div>
            {isAdmin ? (
              <div>
                <dt className="text-muted-foreground">Bot</dt>
                <dd className="mt-1">
                  <ApplicationBotToggle bot={application.bot} onToggle={onToggleBot} />
                </dd>
              </div>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <dt className="text-muted-foreground">Created</dt>
              <dd className="text-muted-foreground">
                {application.createdAt
                  ? format(new Date(application.createdAt), "MM/dd/yyyy HH:mm:ss")
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Updated</dt>
              <dd className="text-muted-foreground">
                {application.updatedAt
                  ? format(new Date(application.updatedAt), "MM/dd/yyyy HH:mm:ss")
                  : "—"}
              </dd>
            </div>
          </div>
        </dl>

        <Separator />

        <div className="text-sm">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div>
              <Label className="text-base font-medium text-foreground">Interviews</Label>
              <p className="text-xs text-muted-foreground">{interviewCountLabel}</p>
            </div>
            <Button type="button" size="xs" variant="secondary" onClick={() => onStartNewInterview()}>
              New / schedule
            </Button>
          </div>
          <InterviewHistoryTimeline
            applicationId={application._id}
            interviews={interviews}
            highlightInterviewId={highlightInterviewId}
            whoLabel={whoLabel}
          />
        </div>

        <Button variant="secondary" className="w-full" render={<Link href={`/interviews?tasks=1&new=1&applicationId=${applicationId}`} />}>
          New task
        </Button>
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" render={<Link href={`/applications/${applicationId}/edit`} />}>
            Edit
          </Button>
          <Button type="button" variant="destructive" className="flex-1" onClick={onDeleteApplication}>
            Delete application
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
