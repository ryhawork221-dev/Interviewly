"use client";

import Link from "next/link";
import { format } from "date-fns";
import { ApplicationBotToggle } from "@/components/ApplicationBotToggle";
import { JobTitleLink } from "@/components/JobTitleLink";
import { ProfileNameLink } from "@/components/ProfileNameLink";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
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
  /** Profile id → `#RRGGBB` accent color */
  profileColors?: Record<string, string>;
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
    <Card className="max-h-[calc(100dvh-7rem)] overflow-y-auto">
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
            <Label className="text-base font-medium text-foreground">Interviews</Label>
            <Button type="button" size="xs" variant="secondary" onClick={() => onStartNewInterview()}>
              New / schedule
            </Button>
          </div>
          <p className="mb-2 text-xs text-muted-foreground">
            Each interview has its own workflow and round. Open one to set date, time, and interviewer.
          </p>
          {interviews.length === 0 ? (
            <p className="text-xs text-muted-foreground">No interview rows yet.</p>
          ) : (
            <ul className="space-y-2">
              {interviewsSorted.map((iv) => {
                const href = `/interviews/${interviewDetailSlug(application._id, iv._id)}`;
                const active = highlightInterviewId && iv._id === highlightInterviewId;
                return (
                  <li key={iv._id}>
                    <Link
                      href={href}
                      className={cn(
                        "block rounded-md border px-2 py-2 text-xs transition-colors",
                        active
                          ? "border-primary/50 bg-primary/10 font-medium text-primary"
                          : iv.status === "rescheduled" || iv.status === "canceled"
                            ? "border-border bg-muted/50 text-muted-foreground"
                            : "border-border bg-muted/30 hover:bg-muted/60"
                      )}
                    >
                      <span className="font-medium text-foreground">
                        {INTERVIEW_WORKFLOW_LABELS[iv.status] ?? iv.status}
                      </span>
                      {iv.interview?.date ? (
                        <span className="ml-2 text-muted-foreground">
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
