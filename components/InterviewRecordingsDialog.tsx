"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactElement } from "react";
import type { ApplicationInterviewListRow } from "@/components/applicationDetailTypes";
import { InterviewHistoryTimeline } from "@/components/InterviewHistoryTimeline";
import { JobTitleLink } from "@/components/JobTitleLink";
import { ProfileNameLink } from "@/components/ProfileNameLink";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { interviewDayKey, formatDayKey } from "@/lib/appTimezone";
import { interviewDetailSlug } from "@/lib/interviewSlug";
import {
  defaultInterviewDurationMinutes,
  parseInterviewClock,
} from "@/lib/interviewTimeline";
import {
  interviewRecordingUrl,
  INTERVIEW_RECORDING_MAX_BYTES,
  INTERVIEW_RECORDING_TOO_LARGE_MESSAGE,
  recordingKind,
} from "@/lib/interviewRecordingName";
import { updateInterview } from "@/lib/graphql/api";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  INTERVIEW_PLATFORM_LABELS,
  INTERVIEW_WORKFLOW_LABELS,
  type InterviewDetails,
  type InterviewPlatform,
  type InterviewWorkflowStatus,
} from "@/types";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  FileAudio,
  Loader2Icon,
  Phone,
  Monitor,
  Trash2,
  Upload,
  XIcon,
} from "lucide-react";

export type InterviewRecordingsDialogRow = {
  _id: string;
  associatedApplication: string;
  associatedProfile: string;
  associatedJob: { company: string; title: string; link: string } | null;
  interview?: InterviewDetails | null;
  recordings?: string[] | null;
  status?: InterviewWorkflowStatus | null;
};

type PendingUpload = {
  id: string;
  label: string;
  progress: number;
  file: File;
  xhr: XMLHttpRequest | null;
  cancelled: boolean;
};

function intervieweeInitials(label: string): string {
  const trimmed = label.trim();
  if (!trimmed || trimmed === "—") return "?";
  const parts = trimmed.split(/[\s—\-]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0]![0]! + parts[1]![0]!).toUpperCase();
  return trimmed.slice(0, 2).toUpperCase();
}

function statusBadgeClass(status: InterviewWorkflowStatus): string {
  switch (status) {
    case "pass":
      return "border-emerald-500/20 bg-emerald-500/10 text-emerald-800 dark:text-emerald-400";
    case "failed":
    case "canceled":
      return "border-destructive/20 bg-destructive/10 text-destructive";
    case "rescheduled":
      return "border-amber-500/20 bg-amber-500/10 text-amber-900 dark:text-amber-400";
    default:
      return "border-sky-500/20 bg-sky-500/10 text-sky-900 dark:text-sky-400";
  }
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
  return [dateLabel, timeLabel].filter(Boolean).join(" · ");
}

function platformLabel(platform?: string | null): string {
  if (!platform?.trim()) return "";
  const key = platform.trim().toLowerCase() as InterviewPlatform;
  return INTERVIEW_PLATFORM_LABELS[key] ?? platform.trim();
}

function roundLabel(round: InterviewDetails["round"]): string {
  if (round === undefined || round === null) return "";
  return String(round).trim();
}

function PlatformIcon({ platform }: { platform?: string | null }) {
  const label = platformLabel(platform);
  const key = platform?.trim().toLowerCase();
  const icon =
    key === "video" ? (
      <Monitor className="size-5" />
    ) : key === "phone" ? (
      <Phone className="size-5" />
    ) : null;
  if (!icon) return null;
  return (
    <span className="text-foreground" title={label || undefined} aria-label={label || "Platform"}>
      {icon}
    </span>
  );
}

/** Corner brackets pointing outward — maximize / enter fullscreen. */
function MaximizeCornersIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d="M4 9V4h5" />
      <path d="M20 9V4h-5" />
      <path d="M4 15v5h5" />
      <path d="M20 15v5h-5" />
    </svg>
  );
}

/** Corner brackets pointing inward — restore / exit fullscreen. */
function MinimizeCornersIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d="M9 4v5H4" />
      <path d="M15 4v5h5" />
      <path d="M9 20v-5H4" />
      <path d="M15 20v-5h5" />
    </svg>
  );
}

function MediaPreview({ interviewId, filename }: { interviewId: string; filename: string }) {
  const url = interviewRecordingUrl(interviewId, filename);
  const kind = recordingKind(filename);
  if (kind === "audio") {
    return (
      <div className="flex w-full max-w-md flex-col items-center gap-4 px-4">
        <FileAudio className="size-12 text-muted-foreground" />
        <p className="line-clamp-2 text-center text-xs text-muted-foreground">{filename}</p>
        <audio key={url} controls preload="metadata" src={url} className="w-full" />
      </div>
    );
  }
  return (
    <video
      key={url}
      controls
      playsInline
      preload="metadata"
      src={url}
      className="max-h-full max-w-full rounded-md bg-black"
    />
  );
}

export function InterviewRecordingsDialog({
  row,
  children,
  profileMap,
  profileDetailLinks,
  profileColors,
  intervieweeName,
  avatarUrl,
  history = [],
  whoLabel,
  onSelectHistoryInterview,
  onNoteSaved,
  onDescriptionSaved,
  onRecordingsChange,
  open,
  onOpenChange,
}: {
  row: InterviewRecordingsDialogRow;
  children?: ReactElement;
  profileMap: Record<string, string>;
  profileDetailLinks?: Record<string, string>;
  profileColors?: Record<string, string>;
  intervieweeName: string;
  avatarUrl: string;
  history?: ApplicationInterviewListRow[];
  whoLabel?: (interview: { intervieweeId?: string; who?: string } | null | undefined) => string;
  onSelectHistoryInterview?: (interview: ApplicationInterviewListRow) => void;
  onNoteSaved: (note: string) => void;
  onDescriptionSaved: (description: string) => void;
  onRecordingsChange: (recordings: string[]) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const iv = row.interview;
  const storedNote = iv?.note ?? "";
  const storedDescription = iv?.description ?? "";
  const [recordings, setRecordings] = useState<string[]>(row.recordings ?? []);
  const [selected, setSelected] = useState<string | null>(row.recordings?.[0] ?? null);
  const [note, setNote] = useState(storedNote);
  const [descriptionDraft, setDescriptionDraft] = useState(storedDescription);
  const [savingNote, setSavingNote] = useState(false);
  const [savingDescription, setSavingDescription] = useState(false);
  const [uploads, setUploads] = useState<PendingUpload[]>([]);
  const [deletingName, setDeletingName] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<Record<string, number>>({});
  const [dragOver, setDragOver] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const stripRef = useRef<HTMLDivElement>(null);
  const uploadsRef = useRef<PendingUpload[]>([]);
  const downloadXhrRef = useRef<Map<string, XMLHttpRequest>>(new Map());
  const recordingsRef = useRef(recordings);
  recordingsRef.current = recordings;

  useEffect(() => {
    const next = row.recordings ?? [];
    setRecordings(next);
    setSelected(next[0] ?? null);
    setNote(iv?.note ?? "");
    setDescriptionDraft(iv?.description ?? "");
    setSavingNote(false);
    setSavingDescription(false);
    setDeletingName(null);
    setDragOver(false);
    setDownloadProgress({});

    const pending = uploadsRef.current;
    uploadsRef.current = [];
    for (const job of pending) job.xhr?.abort();
    setUploads([]);
    for (const xhr of downloadXhrRef.current.values()) xhr.abort();
    downloadXhrRef.current.clear();
  }, [row._id]);

  useEffect(() => {
    const next = row.recordings ?? [];
    setRecordings(next);
    setSelected((current) => (current && next.includes(current) ? current : (next[0] ?? null)));
  }, [row.recordings]);

  useEffect(() => {
    setNote(storedNote);
    setDescriptionDraft(storedDescription);
  }, [storedNote, storedDescription]);

  useEffect(() => {
    return () => {
      const pending = uploadsRef.current;
      uploadsRef.current = [];
      for (const job of pending) job.xhr?.abort();
      for (const xhr of downloadXhrRef.current.values()) xhr.abort();
      downloadXhrRef.current.clear();
    };
  }, []);

  const company = row.associatedJob?.company?.trim() || "Interview";
  const profileName = profileMap[row.associatedProfile] ?? row.associatedProfile;
  const when = whenLabel(iv);
  const who =
    intervieweeName.trim() && intervieweeName.trim() !== "—"
      ? intervieweeName.trim()
      : "—";
  const duration = `${defaultInterviewDurationMinutes(iv?.durationMinutes)} min`;
  const round = roundLabel(iv?.round);
  const noteDirty = note !== storedNote;
  const resolveWho =
    whoLabel ??
    ((interview: { intervieweeId?: string; who?: string } | null | undefined) => {
      const id = interview?.intervieweeId?.trim();
      if (id && profileMap[id]) return profileMap[id]!;
      return interview?.who?.trim() || "—";
    });

  const saveField = async (field: "note" | "description", value: string) => {
    const slug = interviewDetailSlug(row.associatedApplication, row._id);
    await updateInterview({
      slug,
      interview: {
        ...(iv ?? {}),
        [field]: value.trim(),
      },
    });
  };

  const saveNote = async () => {
    setSavingNote(true);
    try {
      const next = note.trim();
      await saveField("note", next);
      setNote(next);
      onNoteSaved(next);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save note");
    } finally {
      setSavingNote(false);
    }
  };

  const saveDescription = async () => {
    setSavingDescription(true);
    try {
      const next = descriptionDraft.trim();
      await saveField("description", next);
      setDescriptionDraft(next);
      onDescriptionSaved(next);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save description");
    } finally {
      setSavingDescription(false);
    }
  };

  const publishUploads = () => {
    setUploads(uploadsRef.current.map((job) => ({ ...job })));
  };

  const removeUpload = (id: string) => {
    uploadsRef.current = uploadsRef.current.filter((item) => item.id !== id);
    publishUploads();
  };

  const startUpload = (job: PendingUpload) => {
    const form = new FormData();
    form.append("files", job.file);
    const xhr = new XMLHttpRequest();
    job.xhr = xhr;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      removeUpload(job.id);
    };
    xhr.open("POST", `/api/interviews/${encodeURIComponent(row._id)}/recordings`);
    xhr.upload.onprogress = (event) => {
      if (settled) return;
      const total = event.lengthComputable && event.total > 0 ? event.total : job.file.size;
      if (total <= 0) return;
      const pct = Math.min(100, Math.round((event.loaded / total) * 100));
      const current = uploadsRef.current.find((item) => item.id === job.id);
      if (!current || current.progress === pct) return;
      current.progress = pct;
      publishUploads();
    };
    xhr.onabort = finish;
    xhr.onerror = () => {
      if (job.cancelled) {
        finish();
        return;
      }
      toast.error("Upload failed");
      finish();
    };
    xhr.onload = () => {
      if (job.cancelled || xhr.status === 0 || xhr.status === 499) {
        finish();
        return;
      }
      let data: { error?: string; recordings?: string[] } = {};
      try {
        data = JSON.parse(xhr.responseText) as { error?: string; recordings?: string[] };
      } catch {
        data = {};
      }
      if (xhr.status < 200 || xhr.status >= 300 || !Array.isArray(data.recordings)) {
        toast.error(data.error || "Upload failed");
        finish();
        return;
      }
      const prev = recordingsRef.current;
      const merged = [...prev];
      for (const name of data.recordings) {
        if (!merged.includes(name)) merged.push(name);
      }
      const added = merged.find((name) => !prev.includes(name));
      recordingsRef.current = merged;
      setRecordings(merged);
      if (added) setSelected(added);
      onRecordingsChange(merged);
      finish();
    };
    xhr.send(form);
  };

  const cancelUpload = (id: string) => {
    const job = uploadsRef.current.find((item) => item.id === id);
    if (!job || job.cancelled) return;
    job.cancelled = true;
    if (job.xhr && job.xhr.readyState !== XMLHttpRequest.DONE) {
      job.xhr.abort();
      return;
    }
    removeUpload(id);
  };

  const downloadRecording = (filename: string) => {
    if (downloadXhrRef.current.has(filename)) return;
    const xhr = new XMLHttpRequest();
    downloadXhrRef.current.set(filename, xhr);
    setDownloadProgress((prev) => ({ ...prev, [filename]: 0 }));
    let settled = false;
    const clear = () => {
      if (settled) return;
      settled = true;
      downloadXhrRef.current.delete(filename);
      setDownloadProgress((prev) => {
        if (!(filename in prev)) return prev;
        const next = { ...prev };
        delete next[filename];
        return next;
      });
    };
    xhr.open("GET", `${interviewRecordingUrl(row._id, filename)}&download=1`);
    xhr.responseType = "blob";
    xhr.onprogress = (event) => {
      if (settled || !event.lengthComputable || event.total <= 0) return;
      const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
      setDownloadProgress((prev) => ({ ...prev, [filename]: pct }));
    };
    xhr.onabort = clear;
    xhr.onerror = () => {
      toast.error("Download failed");
      clear();
    };
    xhr.onload = () => {
      if (xhr.status === 0) {
        clear();
        return;
      }
      if (xhr.status < 200 || xhr.status >= 300 || !(xhr.response instanceof Blob)) {
        toast.error("Download failed");
        clear();
        return;
      }
      const objectUrl = URL.createObjectURL(xhr.response);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      clear();
    };
    xhr.send();
  };

  const deleteRecording = async (filename: string) => {
    if (deletingName) return;
    if (!confirm("Delete this recording?")) return;
    setDeletingName(filename);
    try {
      const res = await fetch(
        `/api/interviews/${encodeURIComponent(row._id)}/recordings?name=${encodeURIComponent(filename)}`,
        { method: "DELETE" }
      );
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        recordings?: string[];
      };
      if (!res.ok || !Array.isArray(data.recordings)) {
        throw new Error(data.error || "Could not delete recording");
      }
      setRecordings(data.recordings);
      setSelected((current) =>
        current === filename ? (data.recordings?.[0] ?? null) : current
      );
      onRecordingsChange(data.recordings);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete recording");
    } finally {
      setDeletingName(null);
    }
  };

  const uploadFiles = (list: FileList | File[] | null) => {
    const files = list ? [...list] : [];
    if (!files.length) return;
    const tooLarge = files.find((file) => file.size > INTERVIEW_RECORDING_MAX_BYTES);
    if (tooLarge) {
      toast.error(INTERVIEW_RECORDING_TOO_LARGE_MESSAGE);
      return;
    }
    const jobs: PendingUpload[] = files.map((file) => ({
      id: crypto.randomUUID(),
      label: file.name,
      progress: 0,
      file,
      xhr: null,
      cancelled: false,
    }));
    uploadsRef.current = [...uploadsRef.current, ...jobs];
    publishUploads();
    for (const job of jobs) startUpload(job);
  };

  const scrollStrip = (direction: -1 | 1) => {
    stripRef.current?.scrollBy({ left: direction * 220, behavior: "smooth" });
  };

  const openCuiz = () => {
    const applicationId = row.associatedApplication?.trim() ?? "";
    if (!/^[a-f0-9]{24}$/i.test(applicationId)) {
      toast.error("Could not open Cuiz");
      return;
    }
    window.location.href = `cuiz://mode?applicationId=${applicationId}`;
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          const pending = uploadsRef.current;
          uploadsRef.current = [];
          for (const job of pending) job.xhr?.abort();
          setUploads([]);
          setMaximized(false);
        }
        onOpenChange(next);
      }}
    >
      {children ? <DialogTrigger render={children} /> : null}
      <DialogContent
        showCloseButton={false}
        className={cn(
          "top-1/2 left-1/2 flex max-h-none max-w-none origin-center -translate-x-1/2 -translate-y-1/2 flex-col gap-0 overflow-hidden p-0 ring-0 sm:max-w-none",
          "transition-[width,height,border-radius] duration-300 ease-in-out",
          maximized
            ? "h-[100dvh] w-[100vw] rounded-none"
            : "h-[100dvh] w-[100vw] rounded-none lg:h-[min(52rem,calc(100dvh-2rem))] lg:w-[min(92rem,calc(100vw-2rem))] lg:rounded-xl lg:ring-1"
        )}
      >
        <DialogHeader className="shrink-0 border-b px-4 py-3 text-left">
          <div className="flex items-stretch gap-5">
            <div className="flex w-16 shrink-0 flex-col items-center justify-center self-stretch">
              <Avatar size="lg" className="size-16 data-[size=lg]:size-16">
                <AvatarImage src={avatarUrl} alt="" />
                <AvatarFallback className="text-sm">{intervieweeInitials(who)}</AvatarFallback>
              </Avatar>
            </div>
            <div className="flex shrink-0 flex-col items-center justify-center gap-1.5 self-stretch">
              <PlatformIcon platform={iv?.platform} />
              {round ? (
                <Badge className="h-5 px-1.5 text-xs font-semibold tabular-nums">
                  R{round}
                </Badge>
              ) : null}
            </div>
            <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 self-stretch">
              <div className="flex min-w-0 items-center gap-2">
                <DialogTitle className="min-w-0 text-sm">
                  <Link
                    href={`/interviews/${interviewDetailSlug(row.associatedApplication, row._id)}`}
                    className="inline-flex max-w-full items-center gap-1 text-foreground underline-offset-2 hover:underline"
                    title="Open interview"
                  >
                    <span className="truncate">{company}</span>
                    <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  </Link>
                </DialogTitle>
                {row.status ? (
                  <Badge
                    variant="outline"
                    className={cn("h-5 shrink-0 px-1.5", statusBadgeClass(row.status))}
                  >
                    {INTERVIEW_WORKFLOW_LABELS[row.status] ?? row.status}
                  </Badge>
                ) : null}
              </div>
              <DialogDescription className="sr-only">
                {[when, who !== "—" ? who : ""].filter(Boolean).join(" · ") || "Interview"}
              </DialogDescription>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                {row.associatedJob?.title ? (
                  <span className="inline-flex min-w-0 max-w-full items-center gap-1">
                    <JobTitleLink
                      title={row.associatedJob.title}
                      link={row.associatedJob.link}
                      linkClassName="min-w-0 truncate text-xs text-primary hover:underline"
                    />
                    {row.associatedJob.link?.trim() ? (
                      <ExternalLink className="size-3 shrink-0 text-muted-foreground" aria-hidden />
                    ) : null}
                  </span>
                ) : (
                  <span className="text-xs text-muted-foreground">—</span>
                )}
                <ProfileNameLink
                  profileId={row.associatedProfile}
                  label={profileName}
                  detailLink={profileDetailLinks?.[row.associatedProfile]}
                  color={profileColors?.[row.associatedProfile]}
                  className="shrink-0 truncate text-xs font-medium"
                />
              </div>
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <Calendar className="size-3.5 shrink-0" aria-hidden />
                  <span className="truncate">{when || "—"}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="size-3.5 shrink-0" aria-hidden />
                  <span>{duration}</span>
                </span>
                {who !== "—" ? (
                  <Badge variant="secondary" className="h-5 max-w-40 truncate px-1.5 font-medium">
                    {who}
                  </Badge>
                ) : null}
              </div>
            </div>
            <div className="flex shrink-0 flex-col justify-between self-stretch">
              <div className="flex items-center justify-end gap-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={maximized ? "Restore modal" : "Maximize modal"}
                  title={maximized ? "Restore" : "Maximize"}
                  onClick={() => setMaximized((value) => !value)}
                >
                  {maximized ? (
                    <MinimizeCornersIcon className="size-4" />
                  ) : (
                    <MaximizeCornersIcon className="size-4" />
                  )}
                </Button>
                <DialogClose
                  render={
                    <Button type="button" variant="ghost" size="icon-sm" aria-label="Close" />
                  }
                >
                  <XIcon className="size-4" />
                  <span className="sr-only">Close</span>
                </DialogClose>
              </div>
              <Button type="button" size="sm" className="self-end" onClick={openCuiz}>
                Open Cuiz
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(16rem,0.9fr)_minmax(0,2fr)_minmax(0,1fr)]">
          <div className="flex min-h-0 flex-col border-b lg:border-r lg:border-b-0">
            <div className="shrink-0 border-b px-3 py-2">
              <p className="text-xs font-medium text-foreground">Interview history</p>
            </div>
            <ScrollArea className="min-h-0 flex-1">
              <div className="px-3 py-3">
                <InterviewHistoryTimeline
                  applicationId={row.associatedApplication}
                  interviews={history}
                  highlightInterviewId={row._id}
                  whoLabel={resolveWho}
                  requireScheduled={false}
                  showRecordingPreviews
                  onSelectInterview={onSelectHistoryInterview}
                />
              </div>
            </ScrollArea>
          </div>

          <div className="flex min-h-0 flex-col border-b lg:border-r lg:border-b-0">
            <div className="flex min-h-48 min-w-0 flex-1 items-center justify-center overflow-hidden bg-muted/40 p-3">
              {selected ? (
                <MediaPreview interviewId={row._id} filename={selected} />
              ) : (
                <p className="text-sm text-muted-foreground">No recordings yet</p>
              )}
            </div>

            <div className="shrink-0 border-t">
              <div className="flex items-stretch gap-1 p-2">
              <Button
                type="button"
                variant="ghost"
                aria-label="Scroll recordings left"
                disabled={!recordings.length}
                onClick={() => scrollStrip(-1)}
                className="h-auto w-8 shrink-0 self-stretch"
              >
                <ChevronLeft />
              </Button>
              <div className="relative min-w-0 flex-1 self-stretch">
              <div
                ref={stripRef}
                className="flex h-full gap-2 overflow-x-auto scroll-smooth"
                onDragEnter={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={(e) => {
                  if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                  setDragOver(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  uploadFiles(e.dataTransfer.files);
                }}
              >
                {recordings.map((filename) => {
                  const kind = recordingKind(filename);
                  const url = interviewRecordingUrl(row._id, filename);
                  const active = filename === selected;
                  const deleting = deletingName === filename;
                  const downloadPct = downloadProgress[filename];
                  return (
                    <div
                      key={filename}
                      className={cn(
                        "group relative h-23 w-28 shrink-0 snap-start overflow-hidden rounded-lg border border-border bg-muted",
                        active || deleting || downloadPct != null ? "opacity-100" : "opacity-50"
                      )}
                    >
                      <button
                        type="button"
                        title={filename}
                        onClick={() => setSelected(filename)}
                        className="absolute inset-0 text-left outline-none"
                      >
                        {kind === "video" ? (
                          <video
                            muted
                            playsInline
                            preload="metadata"
                            src={`${url}#t=0.1`}
                            className="size-full object-cover"
                          />
                        ) : (
                          <span className="flex size-full items-center justify-center">
                            <FileAudio className="size-5 text-muted-foreground" />
                          </span>
                        )}
                        <span className="absolute inset-x-0 bottom-0 line-clamp-2 bg-black/60 px-1 py-0.5 text-[10px] leading-tight text-white">
                          {filename}
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Download ${filename}`}
                        disabled={downloadPct != null || deleting}
                        onClick={() => downloadRecording(filename)}
                        className="pointer-events-none absolute top-1 left-1 z-10 flex size-5 items-center justify-center rounded-full bg-background/90 text-foreground opacity-0 shadow-sm ring-1 ring-border transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 hover:bg-foreground hover:text-background focus-visible:opacity-100 disabled:opacity-50"
                      >
                        <Download className="size-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${filename}`}
                        disabled={deletingName === filename}
                        onClick={() => void deleteRecording(filename)}
                        className="pointer-events-none absolute top-1 right-1 z-10 flex size-5 items-center justify-center rounded-full bg-background/90 text-foreground opacity-0 shadow-sm ring-1 ring-border transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 hover:bg-destructive hover:text-white focus-visible:opacity-100 disabled:opacity-50"
                      >
                        <Trash2 className="size-3" />
                      </button>
                      {deleting || downloadPct != null ? (
                        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-1 bg-black/55 text-white">
                          <Loader2Icon className="size-5 animate-spin" />
                          {!deleting && downloadPct != null ? (
                            <span className="text-[10px] tabular-nums">{downloadPct}%</span>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
                {uploads.map((job) => (
                  <div
                    key={job.id}
                    className="flex h-23 w-28 shrink-0 flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-border bg-background px-2"
                  >
                    <div
                      className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
                      role="progressbar"
                      aria-valuenow={job.progress}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`Upload progress for ${job.label}`}
                    >
                      <div
                        className="h-full rounded-full bg-primary transition-[width] duration-150"
                        style={{ width: `${job.progress}%` }}
                      />
                    </div>
                    <span className="text-[10px] tabular-nums text-muted-foreground">
                      {job.progress}%
                    </span>
                    <Button type="button" variant="outline" size="xs" onClick={() => cancelUpload(job.id)}>
                      Cancel
                    </Button>
                  </div>
                ))}
                <label className="flex h-23 w-28 shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border text-xs text-muted-foreground hover:bg-muted/50">
                    <input
                      type="file"
                      accept="video/*,audio/*,.mp4,.webm,.mov,.mkv,.mp3,.wav,.m4a,.aac,.ogg,.flac"
                      multiple
                      className="sr-only"
                      onChange={(e) => {
                        const picked = e.target.files ? Array.from(e.target.files) : [];
                        e.target.value = "";
                        uploadFiles(picked);
                      }}
                    />
                    <Upload className="size-4" />
                    Upload
                  </label>
              </div>
              {dragOver ? (
                <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center border-2 border-dashed border-primary bg-background/80 text-sm font-medium text-foreground">
                  Drop video or audio
                </div>
              ) : null}
              </div>
              <Button
                type="button"
                variant="ghost"
                aria-label="Scroll recordings right"
                disabled={!recordings.length}
                onClick={() => scrollStrip(1)}
                className="h-auto w-8 shrink-0 self-stretch"
              >
                <ChevronRight />
              </Button>
              </div>
            </div>
          </div>

          <Tabs defaultValue="note" className="flex h-full min-h-0 flex-col gap-0">
            <div className="flex shrink-0 items-center border-b px-3 py-2">
              <TabsList variant="line" className="h-8">
                <TabsTrigger value="note">Note</TabsTrigger>
                <TabsTrigger value="description">Description</TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="note" className="flex min-h-0 flex-1 flex-col data-hidden:hidden">
              <Textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Notes from this interview…"
                className="min-h-0 flex-1 resize-none rounded-none border-0 bg-transparent px-3 py-3 shadow-none ring-0 field-sizing-fixed focus-visible:border-0 focus-visible:ring-0 dark:bg-transparent"
              />
              <div className="shrink-0 border-t p-3">
                <Button
                  type="button"
                  className="w-full"
                  disabled={!noteDirty || savingNote}
                  onClick={() => void saveNote()}
                >
                  {savingNote ? "Updating…" : "Update"}
                </Button>
              </div>
            </TabsContent>
            <TabsContent
              value="description"
              className="flex min-h-0 flex-1 flex-col data-hidden:hidden"
            >
              <Textarea
                value={descriptionDraft}
                onChange={(e) => setDescriptionDraft(e.target.value)}
                placeholder="Description…"
                className="min-h-0 flex-1 resize-none rounded-none border-0 bg-transparent px-3 py-3 shadow-none ring-0 field-sizing-fixed focus-visible:border-0 focus-visible:ring-0 dark:bg-transparent"
              />
              <div className="shrink-0 border-t p-3">
                <Button
                  type="button"
                  className="w-full"
                  disabled={descriptionDraft === storedDescription || savingDescription}
                  onClick={() => void saveDescription()}
                >
                  {savingDescription ? "Updating…" : "Update"}
                </Button>
              </div>
            </TabsContent>
          </Tabs>
        </div>
      </DialogContent>
    </Dialog>
  );
}
