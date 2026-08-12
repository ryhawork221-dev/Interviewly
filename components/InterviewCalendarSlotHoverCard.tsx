"use client";

import { useEffect, useState, type ReactElement } from "react";
import type { ApplicationInterviewListRow } from "@/components/applicationDetailTypes";
import { InterviewHistoryTimeline } from "@/components/InterviewHistoryTimeline";
import { ToggleSwitch } from "@/components/ToggleSwitch";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { DEFAULT_AVATAR_URL, resolveAvatarUrl } from "@/lib/avatar";
import { isInterviewStartInPast } from "@/lib/interviewScheduledAt";
import {
  defaultInterviewDurationMinutes,
  INTERVIEW_DURATION_MIN_MINUTES,
  INTERVIEW_DURATION_STEP_MINUTES,
  snapInterviewDurationMinutes,
} from "@/lib/interviewTimeline";
import { cn } from "@/lib/utils";
import {
  INTERVIEW_PLATFORM_LABELS,
  INTERVIEW_WORKFLOW_LABELS,
  type InterviewDetails,
  type InterviewPlatform,
  type InterviewWorkflowStatus,
} from "@/types";
import { Phone, Video } from "lucide-react";

export type InterviewSlotHoverRow = {
  _id: string;
  associatedApplication: string;
  associatedProfile?: string;
  associatedJob: { company: string; title: string; link: string } | null;
  interview?: InterviewDetails | null;
  status?: InterviewWorkflowStatus;
};

export type InterviewPlaceConfirmPatch = {
  platform: InterviewPlatform;
  intervieweeId: string;
  description: string;
  time: string;
  durationMinutes: number;
};

/** Minimal shape for who resolution — accepts both InterviewDetails and list-row interviews. */
type WhoLabelInput = {
  intervieweeId?: string;
  who?: string;
} | null | undefined;

type WhoLabelFn = (iv: WhoLabelInput) => string;

const EMPTY_INTERVIEWEE = "__none__";
const DURATION_PRESETS = [10, 15, 30, 45, 60, 90] as const;

function platformLabel(platform?: string | null): string {
  if (!platform?.trim()) return "—";
  const key = platform.trim().toLowerCase() as InterviewPlatform;
  return INTERVIEW_PLATFORM_LABELS[key] ?? platform.trim();
}

function formatTime(interview?: InterviewDetails | null): string {
  const date = interview?.date?.trim();
  if (!date) return "Unscheduled";
  const time = interview?.time?.trim();
  return time ? `${date} · ${time}` : date;
}

function toTimeInputValue(raw?: string | null): string {
  if (!raw?.trim()) return "";
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return "";
  const h = parseInt(m[1]!, 10);
  const min = parseInt(m[2]!, 10);
  if (
    !Number.isFinite(h) ||
    h < 0 ||
    h > 23 ||
    !Number.isFinite(min) ||
    min < 0 ||
    min > 59
  ) {
    return "";
  }
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

function initialsFromLabel(label: string): string {
  const trimmed = label.trim();
  if (!trimmed || trimmed === "—") return "?";
  const parts = trimmed.split(/[\s—\-]+/).filter(Boolean);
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
          {initialsFromLabel(name)}
        </AvatarFallback>
      </Avatar>
      <span className="truncate">{name}</span>
    </span>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-xs">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate font-medium text-foreground">{value}</dd>
    </div>
  );
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="text-[11px] text-destructive">{message}</p>;
}

function InterviewSlotHoverBody({
  row,
  whoLabel,
  avatarUrl,
  history,
  profileName,
  onSelectHistoryInterview,
}: {
  row: InterviewSlotHoverRow;
  whoLabel: WhoLabelFn;
  avatarUrl: string;
  history: ApplicationInterviewListRow[];
  profileName?: string;
  onSelectHistoryInterview?: (interview: ApplicationInterviewListRow) => void;
}) {
  const iv = row.interview;
  const appId = row.associatedApplication;
  const company = row.associatedJob?.company?.trim() || "—";
  const title = row.associatedJob?.title?.trim() || "—";
  const who = whoLabel(iv);
  const round =
    iv?.round !== undefined && iv?.round !== null && `${iv.round}`.trim() !== ""
      ? String(iv.round).trim()
      : "—";
  const platform = platformLabel(iv?.platform);
  const time = formatTime(iv);
  const duration = `${defaultInterviewDurationMinutes(iv?.durationMinutes)} min`;
  const status =
    row.status != null
      ? (INTERVIEW_WORKFLOW_LABELS[row.status] ?? row.status)
      : "—";
  const profile = profileName?.trim() || row.associatedProfile?.trim() || "—";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-foreground">{company}</p>
          <p className="truncate text-xs text-muted-foreground">{title}</p>
          <dl className="mt-3 flex flex-col gap-1.5">
            <DetailRow label="Profile" value={profile} />
            <DetailRow label="Who" value={who} />
            <DetailRow label="Round" value={round} />
            <DetailRow label="Platform" value={platform} />
            <DetailRow label="Time" value={time} />
            <DetailRow label="Duration" value={duration} />
            <DetailRow label="Status" value={status} />
          </dl>
        </div>
        <div className="flex shrink-0 flex-col items-end justify-between self-stretch">
          <Avatar size="lg" className="size-12 data-[size=lg]:size-12">
            <AvatarImage src={avatarUrl} alt="" />
            <AvatarFallback>{initialsFromLabel(who)}</AvatarFallback>
          </Avatar>
        </div>
      </div>
      <Separator />
      <div>
        <p className="mb-2 text-xs font-medium text-foreground">Interview history</p>
        <InterviewHistoryTimeline
          applicationId={appId}
          interviews={history}
          highlightInterviewId={row._id}
          whoLabel={whoLabel}
          onSelectInterview={onSelectHistoryInterview}
        />
      </div>
    </div>
  );
}

function InterviewSlotPlaceBody({
  row,
  intervieweeOptions,
  profileName,
  confirming,
  onConfirm,
  onCancel,
  onDraftChange,
}: {
  row: InterviewSlotHoverRow;
  intervieweeOptions: { id: string; name: string; avatar?: string | null }[];
  profileName?: string;
  confirming?: boolean;
  onConfirm: (patch: InterviewPlaceConfirmPatch) => void;
  onCancel?: () => void;
  onDraftChange?: (patch: Partial<InterviewDetails>) => void;
}) {
  const iv = row.interview;
  const company = row.associatedJob?.company?.trim() || "—";
  const title = row.associatedJob?.title?.trim() || "—";
  const profile = profileName?.trim() || row.associatedProfile?.trim() || "—";
  const dateLabel = iv?.date?.trim() || "—";
  const round =
    iv?.round !== undefined && iv?.round !== null && `${iv.round}`.trim() !== ""
      ? String(iv.round).trim()
      : "—";

  const initialPlatform: InterviewPlatform =
    iv?.platform === "phone" ? "phone" : "video";
  const [platform, setPlatform] = useState<InterviewPlatform>(initialPlatform);
  const [intervieweeId, setIntervieweeId] = useState(
    iv?.intervieweeId?.trim() || EMPTY_INTERVIEWEE
  );
  const [description, setDescription] = useState(iv?.description ?? "");
  const [time, setTime] = useState(toTimeInputValue(iv?.time));
  const [durationMinutes, setDurationMinutes] = useState(
    defaultInterviewDurationMinutes(iv?.durationMinutes)
  );
  const [errors, setErrors] = useState<{
    interviewee?: string;
    description?: string;
    time?: string;
    duration?: string;
  }>({});
  const [attempted, setAttempted] = useState(false);

  useEffect(() => {
    setPlatform(iv?.platform === "phone" ? "phone" : "video");
    setIntervieweeId(iv?.intervieweeId?.trim() || EMPTY_INTERVIEWEE);
    setDescription(iv?.description ?? "");
    setTime(toTimeInputValue(iv?.time));
    setDurationMinutes(defaultInterviewDurationMinutes(iv?.durationMinutes));
    setErrors({});
    setAttempted(false);
    // Reset only when switching to a different placed slot — not on draft time/duration edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: row._id only
  }, [row._id]);

  // Keep time/duration in sync when the slot is moved or resized on the calendar.
  useEffect(() => {
    setTime(toTimeInputValue(iv?.time));
    setDurationMinutes(defaultInterviewDurationMinutes(iv?.durationMinutes));
  }, [iv?.time, iv?.durationMinutes]);

  const selectedInterviewee = intervieweeOptions.find((o) => o.id === intervieweeId);
  const descriptionRequired = platform === "video";
  const presetMatch = DURATION_PRESETS.includes(
    durationMinutes as (typeof DURATION_PRESETS)[number]
  );

  const validate = (next?: {
    platform?: InterviewPlatform;
    intervieweeId?: string;
    description?: string;
    time?: string;
    durationMinutes?: number;
  }) => {
    const p = next?.platform ?? platform;
    const who = next?.intervieweeId ?? intervieweeId;
    const desc = next?.description ?? description;
    const t = next?.time ?? time;
    const dur = next?.durationMinutes ?? durationMinutes;
    const nextErrors: typeof errors = {};
    if (!who || who === EMPTY_INTERVIEWEE) {
      nextErrors.interviewee = "Interviewee is required";
    }
    if (p === "video" && !desc.trim()) {
      nextErrors.description = "Description is required for video interviews";
    }
    if (!toTimeInputValue(t)) {
      nextErrors.time = "Time is required";
    } else if (isInterviewStartInPast(iv?.date, t)) {
      nextErrors.time = "Time can't be in the past";
    }
    if (
      !Number.isFinite(dur) ||
      dur < INTERVIEW_DURATION_MIN_MINUTES ||
      dur % INTERVIEW_DURATION_STEP_MINUTES !== 0
    ) {
      nextErrors.duration = `Duration must be at least ${INTERVIEW_DURATION_MIN_MINUTES} minutes (steps of ${INTERVIEW_DURATION_STEP_MINUTES})`;
    }
    return nextErrors;
  };

  const selectedIntervieweeId =
    intervieweeId === EMPTY_INTERVIEWEE ? undefined : intervieweeId;

  return (
    <div className="flex flex-col gap-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-foreground">{company}</p>
        <p className="truncate text-xs text-muted-foreground">{title}</p>
        <dl className="mt-3 flex flex-col gap-1.5">
          <DetailRow label="Profile" value={profile} />
          <DetailRow label="Date" value={dateLabel} />
          <DetailRow label="Round" value={round} />
        </dl>
      </div>

      <Separator />

      <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] items-start gap-2">
        <div className="min-w-0 space-y-1.5">
          <Label className="text-xs text-muted-foreground">
            Time <span className="text-destructive">*</span>
          </Label>
          <Input
            type="time"
            step={60}
            value={time}
            disabled={confirming}
            onChange={(e) => {
              const next = toTimeInputValue(e.target.value);
              setTime(next);
              if (next && !isInterviewStartInPast(iv?.date, next)) {
                onDraftChange?.({ time: next });
              }
              if (attempted) {
                setErrors(validate({ time: next }));
              }
            }}
            aria-invalid={Boolean(errors.time)}
            className="h-7 appearance-none bg-background [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-calendar-picker-indicator]:appearance-none"
          />
          <FieldError message={errors.time} />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs text-muted-foreground">
            Duration <span className="text-destructive">*</span>
          </Label>
          <Input
            type="number"
            min={INTERVIEW_DURATION_MIN_MINUTES}
            max={480}
            step={INTERVIEW_DURATION_STEP_MINUTES}
            value={durationMinutes}
            disabled={confirming}
            onChange={(e) => {
              const n = parseInt(e.target.value, 10);
              if (!Number.isFinite(n)) {
                setDurationMinutes(0);
                if (attempted) {
                  setErrors(validate({ durationMinutes: 0 }));
                }
                return;
              }
              setDurationMinutes(n);
              if (n >= INTERVIEW_DURATION_MIN_MINUTES) {
                onDraftChange?.({ durationMinutes: n });
              }
              if (attempted) {
                setErrors(validate({ durationMinutes: n }));
              }
            }}
            onBlur={() => {
              const next = snapInterviewDurationMinutes(
                Number.isFinite(durationMinutes) && durationMinutes > 0
                  ? durationMinutes
                  : INTERVIEW_DURATION_MIN_MINUTES
              );
              setDurationMinutes(next);
              onDraftChange?.({ durationMinutes: next });
              if (attempted) {
                setErrors(validate({ durationMinutes: next }));
              }
            }}
            aria-invalid={Boolean(errors.duration)}
            className="h-7 px-1.5 text-center text-xs tabular-nums"
            aria-label="Duration minutes"
          />
          <FieldError message={errors.duration} />
        </div>
      </div>

      <div className="flex flex-wrap gap-1">
        {DURATION_PRESETS.map((mins) => (
          <Button
            key={mins}
            type="button"
            size="xs"
            variant={presetMatch && durationMinutes === mins ? "default" : "outline"}
            disabled={confirming}
            onClick={() => {
              setDurationMinutes(mins);
              onDraftChange?.({ durationMinutes: mins });
              if (attempted) {
                setErrors(validate({ durationMinutes: mins }));
              }
            }}
            className="min-w-0 flex-1 px-1 tabular-nums"
          >
            {mins}m
          </Button>
        ))}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
        <div className="min-w-0 space-y-1.5">
          <Label className="text-xs text-muted-foreground">
            Interviewee <span className="text-destructive">*</span>
          </Label>
          <Select
            value={intervieweeId}
            disabled={confirming}
            onValueChange={(value) => {
              const next = value ?? EMPTY_INTERVIEWEE;
              setIntervieweeId(next);
              onDraftChange?.({
                intervieweeId:
                  next === EMPTY_INTERVIEWEE ? undefined : next,
              });
              if (attempted) {
                setErrors(validate({ intervieweeId: next }));
              }
            }}
          >
            <SelectTrigger
              size="sm"
              className={cn(
                "w-full min-w-0",
                errors.interviewee && "border-destructive"
              )}
              aria-invalid={Boolean(errors.interviewee)}
            >
              <SelectValue placeholder="Select interviewee">
                {selectedInterviewee ? (
                  <IntervieweeSelectItemContent
                    name={selectedInterviewee.name}
                    avatar={selectedInterviewee.avatar}
                  />
                ) : (
                  "Select interviewee"
                )}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={EMPTY_INTERVIEWEE}>Select interviewee</SelectItem>
              {intervieweeOptions.map((opt) => (
                <SelectItem key={opt.id} value={opt.id}>
                  <IntervieweeSelectItemContent
                    name={opt.name}
                    avatar={opt.avatar}
                  />
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldError message={errors.interviewee} />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs text-muted-foreground">Platform</Label>
          <ToggleSwitch
            size="sm"
            value={platform}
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
            onChange={(next) => {
              setPlatform(next);
              onDraftChange?.({ platform: next });
              if (attempted) {
                setErrors(validate({ platform: next }));
              }
            }}
            aria-label="Interview platform"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs text-muted-foreground">
          Description
          {descriptionRequired ? (
            <span className="text-destructive"> *</span>
          ) : null}
        </Label>
        <Textarea
          value={description}
          onChange={(e) => {
            const next = e.target.value;
            setDescription(next);
            if (attempted) {
              setErrors(validate({ description: next }));
            }
          }}
          rows={6}
          disabled={confirming}
          aria-invalid={Boolean(errors.description)}
          className={cn(
            "min-h-32 max-h-64 resize-y overflow-y-auto text-xs",
            errors.description && "border-destructive"
          )}
          placeholder={
            descriptionRequired
              ? "Meeting link / agenda (required for video)…"
              : "Interview notes…"
          }
        />
        <FieldError message={errors.description} />
      </div>

      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="flex-1"
          disabled={confirming}
          onClick={() => onCancel?.()}
        >
          Cancel
        </Button>
        <Button
          type="button"
          size="sm"
          className="flex-1"
          disabled={confirming}
          onClick={() => {
            setAttempted(true);
            const nextErrors = validate();
            setErrors(nextErrors);
            if (Object.keys(nextErrors).length > 0) return;
            if (!selectedIntervieweeId) return;
            const normalizedTime = toTimeInputValue(time);
            const normalizedDuration = snapInterviewDurationMinutes(durationMinutes);
            if (!normalizedTime || normalizedDuration < INTERVIEW_DURATION_MIN_MINUTES) {
              return;
            }
            setDurationMinutes(normalizedDuration);
            onConfirm({
              platform,
              intervieweeId: selectedIntervieweeId,
              description: description.trim(),
              time: normalizedTime,
              durationMinutes: normalizedDuration,
            });
          }}
        >
          {confirming ? "Saving…" : "Confirm"}
        </Button>
      </div>
    </div>
  );
}

export function InterviewCalendarSlotHoverCard({
  row,
  whoLabel,
  avatarUrl = DEFAULT_AVATAR_URL,
  history = [],
  children,
  mode = "view",
  open: openProp,
  onOpenChange,
  intervieweeOptions = [],
  profileName,
  confirming,
  onConfirmPlacement,
  onCancelPlacement,
  onDraftChange,
  onSelectHistoryInterview,
}: {
  row: InterviewSlotHoverRow;
  whoLabel: WhoLabelFn;
  avatarUrl?: string;
  history?: ApplicationInterviewListRow[];
  children: ReactElement;
  mode?: "view" | "place";
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  intervieweeOptions?: { id: string; name: string; avatar?: string | null }[];
  profileName?: string;
  confirming?: boolean;
  onConfirmPlacement?: (patch: InterviewPlaceConfirmPatch) => void;
  onCancelPlacement?: () => void;
  onDraftChange?: (patch: Partial<InterviewDetails>) => void;
  onSelectHistoryInterview?: (interview: ApplicationInterviewListRow) => void;
}) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const controlled = openProp !== undefined;
  const open = controlled ? openProp : uncontrolledOpen;
  const setOpen = (next: boolean) => {
    if (!controlled) setUncontrolledOpen(next);
    onOpenChange?.(next);
  };
  const resolvedAvatar = resolveAvatarUrl(avatarUrl);
  const resolvedProfileName =
    profileName?.trim() || row.associatedProfile?.trim() || undefined;

  return (
    <HoverCard open={open} onOpenChange={setOpen}>
      <HoverCardTrigger delay={0} closeDelay={0} render={children} />
      <HoverCardContent
        side="left"
        align="center"
        sideOffset={8}
        className={cn(
          "w-80 p-3",
          mode === "place" && "border-primary ring-1 ring-primary/40"
        )}
      >
        {mode === "place" && onConfirmPlacement ? (
          <InterviewSlotPlaceBody
            row={row}
            intervieweeOptions={intervieweeOptions}
            profileName={resolvedProfileName}
            confirming={confirming}
            onConfirm={onConfirmPlacement}
            onCancel={onCancelPlacement}
            onDraftChange={onDraftChange}
          />
        ) : (
          <InterviewSlotHoverBody
            row={row}
            whoLabel={whoLabel}
            avatarUrl={resolvedAvatar}
            history={history}
            profileName={resolvedProfileName}
            onSelectHistoryInterview={
              onSelectHistoryInterview
                ? (interview) => {
                    setOpen(false);
                    onSelectHistoryInterview(interview);
                  }
                : undefined
            }
          />
        )}
      </HoverCardContent>
    </HoverCard>
  );
}
