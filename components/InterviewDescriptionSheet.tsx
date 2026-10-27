"use client";

import { useEffect, useState, type ReactNode } from "react";
import { JobTitleLink } from "@/components/JobTitleLink";
import { ProfileNameLink } from "@/components/ProfileNameLink";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { interviewDayKey, formatDayKey } from "@/lib/appTimezone";
import { interviewDetailSlug } from "@/lib/interviewSlug";
import { defaultInterviewDurationMinutes, parseInterviewClock } from "@/lib/interviewTimeline";
import { updateInterview } from "@/lib/graphql/api";
import { Phone, Video } from "lucide-react";
import {
  INTERVIEW_PLATFORM_LABELS,
  type InterviewDetails,
  type InterviewPlatform,
  type InterviewWorkflowStatus,
} from "@/types";

export type InterviewDescriptionSheetRow = {
  _id: string;
  associatedApplication: string;
  associatedProfile: string;
  associatedJob: { company: string; title: string; link: string } | null;
  status?: InterviewWorkflowStatus;
  interview?: InterviewDetails | null;
};

function intervieweeInitials(label: string): string {
  const trimmed = label.trim();
  if (!trimmed || trimmed === "—") return "?";
  const parts = trimmed.split(/[\s—\-]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0]![0]! + parts[1]![0]!).toUpperCase();
  return trimmed.slice(0, 2).toUpperCase();
}

function whenLabel(interview?: InterviewDetails | null): string {
  const day = interviewDayKey(interview?.date);
  const dateLabel = day
    ? formatDayKey(day, { month: "short", day: "numeric", year: "numeric" })
    : "";
  const clock = parseInterviewClock(interview?.time);
  const timeLabel = clock
    ? `${clock.h % 12 || 12}:${String(clock.m).padStart(2, "0")} ${clock.h < 12 ? "AM" : "PM"}`
    : "";
  return [dateLabel, timeLabel].filter(Boolean).join(" · ") || "—";
}

function platformLabel(platform?: string | null): string {
  if (!platform?.trim()) return "";
  const key = platform.trim().toLowerCase() as InterviewPlatform;
  return INTERVIEW_PLATFORM_LABELS[key] ?? platform.trim();
}

function PlatformIcon({ platform }: { platform?: string | null }) {
  const label = platformLabel(platform);
  const key = platform?.trim().toLowerCase();
  const icon =
    key === "video" ? (
      <Video className="size-4" />
    ) : key === "phone" ? (
      <Phone className="size-4" />
    ) : null;
  if (!icon) return null;
  return (
    <span className="text-foreground" title={label} aria-label={label}>
      {icon}
    </span>
  );
}

function roundLabel(round: InterviewDetails["round"]): string {
  if (round === undefined || round === null) return "—";
  const text = String(round).trim();
  return text || "—";
}

function HeaderDetail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[5.25rem_minmax(0,1fr)] gap-x-2 text-xs">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate text-foreground">{children}</dd>
    </div>
  );
}

export function InterviewDescriptionSheet({
  row,
  open,
  onOpenChange,
  profileMap,
  profileDetailLinks,
  profileColors,
  intervieweeName,
  avatarUrl,
  onOpenInterview,
  onSaved,
}: {
  row: InterviewDescriptionSheetRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profileMap: Record<string, string>;
  profileDetailLinks?: Record<string, string>;
  profileColors?: Record<string, string>;
  intervieweeName: string;
  avatarUrl: string;
  onOpenInterview: () => void;
  onSaved: (description: string) => void;
}) {
  const iv = row.interview;
  const storedDescription = iv?.description ?? "";
  const [draft, setDraft] = useState(storedDescription);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setDraft(storedDescription);
    setError("");
  }, [row._id, storedDescription]);

  const saveDescription = async () => {
    setSaving(true);
    setError("");
    try {
      const slug = interviewDetailSlug(row.associatedApplication, row._id);
      const next = draft.trim();
      await updateInterview({
        slug,
        interview: {
          ...(iv ?? {}),
          description: next,
        },
      });
      setDraft(next);
      onSaved(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const openCuiz = () => {
    const applicationId = row.associatedApplication?.trim() ?? "";
    if (!/^[a-f0-9]{24}$/i.test(applicationId)) {
      setError("Could not open Cuiz");
      return;
    }
    setError("");
    window.location.href = `cuiz://mode?applicationId=${applicationId}`;
  };

  const company = row.associatedJob?.company?.trim() || "—";
  const profileName = profileMap[row.associatedProfile] ?? row.associatedProfile;
  const who = intervieweeName.trim() && intervieweeName.trim() !== "—" ? intervieweeName.trim() : "—";
  const duration = `${defaultInterviewDurationMinutes(iv?.durationMinutes)} min`;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="gap-0 sm:max-w-lg min-w-lg">
        <SheetHeader className="shrink-0 border-b px-4 py-3 pr-12 text-left">
          <div className="flex items-start gap-3">
            <div className="flex w-12 shrink-0 flex-col items-center">
              <Avatar size="lg" className="size-12 data-[size=lg]:size-12">
                <AvatarImage src={avatarUrl} alt="" />
                <AvatarFallback>{intervieweeInitials(who)}</AvatarFallback>
              </Avatar>
              <div className="mt-3 flex flex-col items-center gap-1.5">
                <PlatformIcon platform={iv?.platform} />
                {roundLabel(iv?.round) !== "—" ? (
                  <Badge className="h-5 px-1.5 text-xs font-semibold tabular-nums">
                    R{roundLabel(iv?.round)}
                  </Badge>
                ) : null}
              </div>
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="min-w-0">
                <SheetTitle className="truncate text-sm">{company}</SheetTitle>
                {row.associatedJob?.title ? (
                  <JobTitleLink
                    title={row.associatedJob.title}
                    link={row.associatedJob.link}
                    linkClassName="truncate text-xs text-primary hover:underline"
                  />
                ) : (
                  <p className="truncate text-xs text-muted-foreground">—</p>
                )}
              </div>
              <dl className="flex flex-col gap-1">
                <HeaderDetail label="Profile">
                  <ProfileNameLink
                    profileId={row.associatedProfile}
                    label={profileName}
                    detailLink={profileDetailLinks?.[row.associatedProfile]}
                    color={profileColors?.[row.associatedProfile]}
                    className="truncate text-xs font-medium"
                  />
                </HeaderDetail>
                <HeaderDetail label="Interviewee">{who}</HeaderDetail>
                <HeaderDetail label="When">{whenLabel(iv)}</HeaderDetail>
                <HeaderDetail label="Duration">{duration}</HeaderDetail>
              </dl>
            </div>
          </div>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center justify-between gap-3 px-4 pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Description
            </p>
            <Button
              type="button"
              size="xs"
              disabled={draft === storedDescription || saving}
              onClick={() => void saveDescription()}
            >
              {saving ? "Updating…" : "Update"}
            </Button>
          </div>
          {error ? <p className="px-4 pt-2 text-sm text-destructive">{error}</p> : null}
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Description…"
            className="min-h-0 flex-1 resize-none rounded-none border-0 bg-transparent px-4 py-3 shadow-none ring-0 field-sizing-fixed focus-visible:border-0 focus-visible:ring-0 dark:bg-transparent"
          />
        </div>

        <SheetFooter className="shrink-0 flex-col gap-2 border-t px-4 py-4">
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={openCuiz}
          >
            Open Cuiz
          </Button>
          <Button type="button" className="w-full" onClick={onOpenInterview}>
            Open interview
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
