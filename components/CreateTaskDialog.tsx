"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { format, isValid, parseISO } from "date-fns";
import {
  Briefcase,
  ChevronDown,
  ClipboardCheck,
  Ellipsis,
  Loader2Icon,
  UserRound,
  Video,
} from "lucide-react";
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
import { Calendar } from "@/components/ui/calendar";
import {
  Command,
  CommandDialog,
  CommandInput,
  CommandList,
} from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { APP_TIMEZONE, endOfDayKeyIso, interviewWallClockMs, toDayKey } from "@/lib/appTimezone";
import { resolveAvatarUrl } from "@/lib/avatar";
import {
  createTask,
  loadApplication,
  loadApplications,
  type TaskRecord,
  loadIntervieweeOptions,
  loadProfileOptions,
  loadTask,
  updateTask,
} from "@/lib/graphql/api";
import { profileBadgeStyle, resolveProfileColor } from "@/lib/profileTimelineColor";
import { toastPromise } from "@/lib/toast";
import { cn } from "@/lib/utils";
import {
  APPLICATION_STATUS_LABELS,
  TASK_TYPE_LABELS,
  TASK_TYPES,
  type ApplicationStatus,
  type TaskType,
} from "@/types";

const TYPE_ICONS: Record<TaskType, typeof ClipboardCheck> = {
  assessment: ClipboardCheck,
  async_interview: Video,
  other: Ellipsis,
};

interface ApplicationChoice {
  id: string;
  company: string;
  title: string;
  profileId: string;
  profileName?: string;
  profileColor?: string | null;
  status: string;
}

interface ProfileOption {
  _id: string;
  profileName: string;
  color?: string;
}

interface AssigneeOption {
  _id: string;
  name: string;
  avatar?: string | null;
}

function graphqlErrorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === "object") {
    const fromGraphQL = (error as { graphQLErrors?: Array<{ message?: string }> }).graphQLErrors?.[0]?.message;
    if (fromGraphQL) return fromGraphQL;
  }
  return fallback;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0]![0]! + parts[1]![0]!).toUpperCase();
  return (parts[0] ?? "?").slice(0, 2).toUpperCase();
}

function easternTime(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: APP_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const hour = parts.find((part) => part.type === "hour")?.value ?? "00";
  const minute = parts.find((part) => part.type === "minute")?.value ?? "00";
  return `${hour === "24" ? "00" : hour}:${minute}`;
}

function wallClockIso(day: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const ms = interviewWallClockMs(day, time);
  return ms == null ? null : new Date(ms).toISOString();
}

function TimerWidget({ deadlineIso }: { deadlineIso: string | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const remaining = deadlineIso ? new Date(deadlineIso).getTime() - now : null;
  const overdue = remaining != null && remaining <= 0;
  const total = remaining != null ? Math.max(0, Math.floor(remaining / 1000)) : 0;
  const parts = deadlineIso
    ? [
        { value: String(Math.floor(total / 86400)), label: "days" },
        { value: String(Math.floor((total % 86400) / 3600)).padStart(2, "0"), label: "hrs" },
        { value: String(Math.floor((total % 3600) / 60)).padStart(2, "0"), label: "min" },
        { value: String(total % 60).padStart(2, "0"), label: "sec" },
      ]
    : [
        { value: "–", label: "days" },
        { value: "–", label: "hrs" },
        { value: "–", label: "min" },
        { value: "–", label: "sec" },
      ];

  return (
    <div className={cn("flex overflow-hidden rounded-lg border bg-background", overdue && "border-destructive/40")}>
      {parts.map((part, index) => (
        <div
          key={part.label}
          className={cn(
            "flex min-w-0 flex-1 flex-col items-center px-1 py-1.5",
            index > 0 && "border-l",
            overdue && "border-destructive/30"
          )}
        >
          <span className={cn("font-mono text-lg leading-none font-semibold tabular-nums", overdue && "text-destructive")}>
            {part.value}
          </span>
          <span className="mt-1 text-[9px] tracking-wide text-muted-foreground uppercase">{part.label}</span>
        </div>
      ))}
    </div>
  );
}

function DeadlinePicker({
  deadlineIso,
  onChange,
}: {
  deadlineIso: string | null;
  onChange: (iso: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [durationDays, setDurationDays] = useState("");
  const [durationHours, setDurationHours] = useState("");
  const dayKey = deadlineIso ? toDayKey(new Date(deadlineIso)) : "";

  useEffect(() => {
    if (deadlineIso) return;
    setDurationDays("");
    setDurationHours("");
  }, [deadlineIso]);
  const timeValue = deadlineIso ? easternTime(deadlineIso) : "";
  const parsed = dayKey ? parseISO(dayKey) : undefined;
  const selectedDate = parsed && isValid(parsed) ? parsed : undefined;

  const applyDuration = (nextDays: string, nextHours: string) => {
    if (nextDays.trim() === "" && nextHours.trim() === "") return;
    const days = nextDays.trim() === "" ? 0 : Number(nextDays);
    const hours = nextHours.trim() === "" ? 0 : Number(nextHours);
    if (!Number.isFinite(days) || !Number.isFinite(hours) || days < 0 || hours < 0) return;
    onChange(new Date(Date.now() + (Math.floor(days) * 24 + Math.floor(hours)) * 60 * 60 * 1000).toISOString());
  };

  return (
    <div className="space-y-1.5">
      <TimerWidget deadlineIso={deadlineIso} />
      <div className="flex items-center gap-1.5">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-w-0 flex-1 justify-between px-2 font-normal"
              />
            }
          >
            <span className="truncate">{selectedDate ? format(selectedDate, "MMM d, yyyy") : "Date"}</span>
            <ChevronDown data-icon="inline-end" className="size-3.5 opacity-60" />
          </PopoverTrigger>
          <PopoverContent className="w-auto overflow-hidden p-0" align="start">
            <Calendar
              mode="single"
              selected={selectedDate}
              captionLayout="dropdown"
              defaultMonth={selectedDate}
              onSelect={(next) => {
                if (!next) return;
                const iso = wallClockIso(format(next, "yyyy-MM-dd"), timeValue || "17:00");
                if (iso) onChange(iso);
                setOpen(false);
              }}
            />
          </PopoverContent>
        </Popover>
        <Input
          type="time"
          step={60}
          value={timeValue}
          aria-label="Deadline time"
          disabled={!dayKey}
          onChange={(event) => {
            const iso = wallClockIso(dayKey, event.target.value);
            if (iso) onChange(iso);
          }}
          className="h-7 w-[6.5rem] shrink-0 appearance-none bg-background px-2 [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-calendar-picker-indicator]:appearance-none"
        />
        <span className="shrink-0 text-muted-foreground" aria-hidden>
          —
        </span>
        <label className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
          <Input
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            value={durationDays}
            aria-label="Duration days"
            placeholder="0"
            onChange={(event) => {
              const next = event.target.value;
              setDurationDays(next);
              applyDuration(next, durationHours);
            }}
            className="h-7 w-12 px-1.5 tabular-nums"
          />
          d
        </label>
        <label className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
          <Input
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            value={durationHours}
            aria-label="Duration hours"
            placeholder="0"
            onChange={(event) => {
              const next = event.target.value;
              setDurationHours(next);
              applyDuration(durationDays, next);
            }}
            className="h-7 w-12 px-1.5 tabular-nums"
          />
          h
        </label>
      </div>
    </div>
  );
}

function ProfileBadge({
  profileId,
  label,
  color,
}: {
  profileId: string;
  label: string;
  color?: string | null;
}) {
  const text = label.trim() || profileId;
  return (
    <Badge
      variant="outline"
      style={profileBadgeStyle(resolveProfileColor(profileId, color))}
      className="max-w-full truncate border font-medium"
      title={text}
    >
      {text}
    </Badge>
  );
}

function applicationStatusClass(status: string): string {
  switch (status) {
    case "processing":
      return "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200";
    case "applied":
      return "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200";
    case "withheld":
      return "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200";
    case "accepted":
      return "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200";
    case "declined":
      return "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200";
    case "cancelled":
      return "bg-muted text-muted-foreground";
    default:
      return "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200";
  }
}

function ApplicationPicker({
  dialogOpen,
  selected,
  profiles,
  disabled,
  onSelect,
  onClear,
}: {
  dialogOpen: boolean;
  selected: ApplicationChoice | null;
  profiles: ProfileOption[];
  disabled?: boolean;
  onSelect: (choice: ApplicationChoice) => void;
  onClear: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Array<ApplicationChoice & { status: string }>>([]);
  const [searching, setSearching] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const profileById = useMemo(
    () => Object.fromEntries(profiles.map((profile) => [profile._id, profile])),
    [profiles]
  );
  const profileLabel = (profileId: string) => profileById[profileId]?.profileName?.trim() || profileId;

  useEffect(() => {
    if (dialogOpen) return;
    setMenuOpen(false);
    setQuery("");
    setHits([]);
    setPage(1);
    setTotal(0);
  }, [dialogOpen]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!menuOpen || !trimmed) {
      setHits([]);
      setSearching(false);
      setPage(1);
      setTotal(0);
      return;
    }
    let cancelled = false;
    const handle = window.setTimeout(() => {
      setSearching(true);
      loadApplications({ search: trimmed, page: 1, pageSize: 10, sortBy: "updatedAt", sortOrder: "desc" })
        .then((data) => {
          if (cancelled) return;
          const rows = (data.applications ?? []) as {
            _id?: string;
            associatedProfile?: string;
            status?: string;
            associatedJob?: { company?: string; title?: string };
          }[];
          setHits(
            rows
              .filter((row) => row._id && row.associatedProfile)
              .map((row) => ({
                id: row._id!,
                company: row.associatedJob?.company?.trim() || "Untitled company",
                title: row.associatedJob?.title?.trim() || "Untitled role",
                profileId: row.associatedProfile!,
                status: row.status ?? "",
              }))
          );
          setPage(1);
          setTotal(data.total ?? rows.length);
        })
        .catch(() => {
          if (!cancelled) {
            setHits([]);
            setTotal(0);
          }
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [menuOpen, query]);

  const canLoadMore = Boolean(query.trim()) && hits.length > 0 && hits.length < total;

  const loadMore = () => {
    const trimmed = query.trim();
    if (!trimmed || searching || loadingMore || !canLoadMore) return;
    const nextPage = page + 1;
    setLoadingMore(true);
    loadApplications({ search: trimmed, page: nextPage, pageSize: 10, sortBy: "updatedAt", sortOrder: "desc" })
      .then((data) => {
        const rows = (data.applications ?? []) as {
          _id?: string;
          associatedProfile?: string;
          status?: string;
          associatedJob?: { company?: string; title?: string };
        }[];
        const mapped = rows
          .filter((row) => row._id && row.associatedProfile)
          .map((row) => ({
            id: row._id!,
            company: row.associatedJob?.company?.trim() || "Untitled company",
            title: row.associatedJob?.title?.trim() || "Untitled role",
            profileId: row.associatedProfile!,
            status: row.status ?? "",
          }));
        setHits((prev) => {
          const seen = new Set(prev.map((hit) => hit.id));
          return [...prev, ...mapped.filter((hit) => !seen.has(hit.id))];
        });
        setPage(nextPage);
        setTotal(data.total ?? total);
      })
      .catch(() => {})
      .finally(() => setLoadingMore(false));
  };

  const closeMenu = () => {
    setMenuOpen(false);
    setQuery("");
    setHits([]);
    setPage(1);
    setTotal(0);
  };

  const statusLabel = selected
    ? APPLICATION_STATUS_LABELS[selected.status as ApplicationStatus] ?? (selected.status || "—")
    : "";

  return (
    <>
      {selected ? (
        <div className="flex gap-3 rounded-xl border bg-gradient-to-r from-muted/80 via-background to-background p-3 shadow-sm">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-foreground text-background">
            <Briefcase className="size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-base leading-tight font-semibold">{selected.company}</p>
                <p className="mt-0.5 truncate text-sm text-muted-foreground">{selected.title}</p>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={disabled}
                  onClick={onClear}
                >
                  Remove
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disabled}
                  onClick={() => setMenuOpen(true)}
                >
                  Change
                </Button>
              </div>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <ProfileBadge
                profileId={selected.profileId}
                label={selected.profileName?.trim() || profileLabel(selected.profileId)}
                color={selected.profileColor || profileById[selected.profileId]?.color}
              />
              {selected.status ? (
                <Badge className={cn("border-transparent", applicationStatusClass(selected.status))}>{statusLabel}</Badge>
              ) : null}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed px-3 py-3">
          <p className="text-sm text-muted-foreground">{disabled ? "Loading…" : "No application selected"}</p>
          <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => setMenuOpen(true)}>
            Pick
          </Button>
        </div>
      )}
      <CommandDialog
        open={menuOpen}
        onOpenChange={(next) => {
          if (next) setMenuOpen(true);
          else closeMenu();
        }}
        title="Search applications"
        description="Search by company or job title"
        className="sm:max-w-3xl"
        forceOverlay
        overlayClassName="bg-black/30 backdrop-blur-sm"
      >
        <Command shouldFilter={false} className="max-h-[min(75vh,36rem)]">
          <CommandInput placeholder="Search company or title…" value={query} onValueChange={setQuery} />
          <CommandList className="max-h-[min(65vh,30rem)]">
            {searching ? (
              <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                <Loader2Icon className="size-4 animate-spin" />
                Searching…
              </div>
            ) : null}
            {!searching && !query.trim() && hits.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">Type a company or job title.</p>
            ) : null}
            {!searching && query.trim() && hits.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">No applications found.</p>
            ) : null}
            {!searching && hits.length > 0 ? (
              <div className="overflow-x-auto px-1 pb-2">
                <table className="w-full min-w-[32rem] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-border text-[11px] text-muted-foreground">
                      <th className="px-2 py-2 font-medium">Company</th>
                      <th className="px-2 py-2 font-medium">Title</th>
                      <th className="px-2 py-2 font-medium">Profile</th>
                      <th className="px-2 py-2 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hits.map((hit) => {
                      const statusLabel =
                        APPLICATION_STATUS_LABELS[hit.status as ApplicationStatus] ?? (hit.status || "—");
                      return (
                        <tr
                          key={hit.id}
                          className={cn(
                            "cursor-pointer border-b border-border/70 align-middle hover:bg-accent",
                            selected?.id === hit.id && "bg-accent"
                          )}
                          onClick={() => {
                            onSelect(hit);
                            closeMenu();
                          }}
                        >
                          <td className="max-w-48 truncate px-2 py-2 font-medium" title={hit.company}>
                            {hit.company}
                          </td>
                          <td className="max-w-48 truncate px-2 py-2 text-muted-foreground" title={hit.title}>
                            {hit.title}
                          </td>
                          <td className="px-2 py-2">
                            <ProfileBadge
                              profileId={hit.profileId}
                              label={profileLabel(hit.profileId)}
                              color={profileById[hit.profileId]?.color}
                            />
                          </td>
                          <td className="px-2 py-2">
                            <Badge className={cn("border-transparent", applicationStatusClass(hit.status))}>
                              {statusLabel}
                            </Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {canLoadMore ? (
                  <div className="flex justify-center border-t border-border/60 px-2 pt-2">
                    <Button type="button" variant="ghost" size="sm" disabled={loadingMore} onClick={loadMore}>
                      {loadingMore ? (
                        <>
                          <Loader2Icon className="size-3.5 animate-spin" />
                          Loading…
                        </>
                      ) : (
                        "Load more"
                      )}
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}

export function CreateTaskDialog({
  open,
  applicationId,
  taskId,
  task,
  catalogReady = false,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  applicationId?: string | null;
  taskId?: string | null;
  task?: TaskRecord | null;
  catalogReady?: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}) {
  const [selected, setSelected] = useState<ApplicationChoice | null>(null);
  const [loadingApplication, setLoadingApplication] = useState(false);
  const [profiles, setProfiles] = useState<ProfileOption[]>([]);
  const [assignees, setAssignees] = useState<AssigneeOption[]>([]);
  const [deadlineIso, setDeadlineIso] = useState<string | null>(null);
  const [typeValue, setTypeValue] = useState<TaskType>("assessment");
  const [assigneeId, setAssigneeId] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [loadingTask, setLoadingTask] = useState(false);
  const seededFor = useRef<string | null>(null);
  const editing = Boolean(taskId?.trim());

  useEffect(() => {
    if (!open) {
      seededFor.current = null;
      return;
    }
    const presetId = applicationId?.trim() ?? "";
    const existingId = taskId?.trim() ?? "";
    const seedKey = existingId ? `edit:${existingId}` : `new:${presetId}`;
    if (seededFor.current === seedKey) return;
    if (existingId && task?._id !== existingId) {
      if (!catalogReady) return;
    }
    seededFor.current = seedKey;

    setSelected(null);
    setDeadlineIso(null);
    setTypeValue("assessment");
    setAssigneeId("");
    setDescription("");
    setError("");
    setSaving(false);
    setLoadingTask(false);

    loadProfileOptions()
      .then(setProfiles)
      .catch(() => setProfiles([]));
    loadIntervieweeOptions()
      .then((rows) =>
        setAssignees(
          (rows ?? []).map((row) => ({
            _id: row._id,
            name: row.name?.trim() || row._id,
            avatar: row.avatar,
          }))
        )
      )
      .catch(() => setAssignees([]));

    const fillTask = (row: TaskRecord) => {
      if (row.applicationId) {
        setSelected({
          id: row.applicationId,
          company: row.company?.trim() || "Untitled company",
          title: row.jobTitle?.trim() || "Untitled role",
          profileId: row.profileId ?? "",
          profileName: row.profileName,
          profileColor: row.profileColor,
          status: row.applicationStatus ?? "",
        });
      } else {
        setSelected(null);
      }
      if (TASK_TYPES.includes(row.type as TaskType)) setTypeValue(row.type as TaskType);
      setAssigneeId(row.assigneeId ?? "");
      setDescription(row.description ?? "");
      const rawDeadline = row.deadline?.trim() ?? "";
      if (/^\d{4}-\d{2}-\d{2}$/.test(rawDeadline)) setDeadlineIso(endOfDayKeyIso(rawDeadline));
      else if (rawDeadline && !Number.isNaN(Date.parse(rawDeadline))) {
        setDeadlineIso(new Date(rawDeadline).toISOString());
      }
    };

    if (existingId && task) {
      fillTask(task);
      return;
    }

    let cancelled = false;
    if (existingId) {
      setLoadingTask(true);
      loadTask(existingId)
        .then((row) => {
          if (cancelled) return;
          if (!row) {
            setError("Task not found.");
            return;
          }
          fillTask(row);
        })
        .catch(() => {
          if (!cancelled) setError("Task not found.");
        })
        .finally(() => {
          if (!cancelled) setLoadingTask(false);
        });
    } else if (presetId) {
      setLoadingApplication(true);
      loadApplication(presetId)
        .then((app) => {
          if (cancelled || !app) return;
          const job = app.associatedJob as { company?: string; title?: string } | undefined;
          setSelected({
            id: presetId,
            company: job?.company?.trim() || "Untitled company",
            title: job?.title?.trim() || "Untitled role",
            profileId: String(app.associatedProfile ?? ""),
            status: typeof app.status === "string" ? app.status : "",
          });
        })
        .catch(() => {
          if (!cancelled) setSelected(null);
        })
        .finally(() => {
          if (!cancelled) setLoadingApplication(false);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [open, applicationId, taskId, task, catalogReady]);

  const assignee = assignees.find((person) => person._id === assigneeId) ?? null;
  const TypeIcon = TYPE_ICONS[typeValue];

  const formValid = Boolean(
    deadlineIso && typeValue && assigneeId.trim() && description.trim()
  );

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!formValid || !deadlineIso) return;
    setSaving(true);
    const input = {
      ...(selected ? { applicationId: selected.id } : {}),
      deadline: deadlineIso,
      type: typeValue,
      assigneeId,
      description: description.trim(),
    };
    const promise = editing && taskId
      ? updateTask(taskId, input).then(() => undefined)
      : createTask(input).then(() => undefined);
    toastPromise(promise, {
      loading: editing ? "Saving…" : "Creating task…",
      success: editing ? "Task saved" : "Task created",
      error: (err) => graphqlErrorMessage(err, editing ? "Failed to save task" : "Failed to create task"),
    })
      .then(() => {
        onCreated();
        onOpenChange(false);
      })
      .catch(() => setSaving(false));
  };

  const applicationPicker = (
    <ApplicationPicker
      dialogOpen={open}
      selected={selected}
      profiles={profiles}
      disabled={loadingApplication || loadingTask}
      onSelect={(choice) => {
        setSelected(choice);
      }}
      onClear={() => setSelected(null)}
    />
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[min(90vh,40rem)] w-full max-w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl">
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <DialogHeader className="shrink-0 border-b px-4 py-3 pr-12">
            <DialogTitle>{editing ? "Edit task" : "New task"}</DialogTitle>
          </DialogHeader>
          <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-2 md:overflow-hidden">
            <div className="min-h-0 space-y-4 p-4 md:overflow-y-auto">
            <div className="space-y-2">
              <Label>
                Application
                <span className="ml-1.5 font-normal text-muted-foreground">Optional</span>
              </Label>
              {applicationPicker}
            </div>

            <div className="space-y-1.5">
              <Label>Deadline</Label>
              <DeadlinePicker deadlineIso={deadlineIso} onChange={setDeadlineIso} />
            </div>

            <div className="grid grid-cols-2 gap-2">
            <div className="min-w-0 space-y-2">
              <Label>Type</Label>
              <DropdownMenu>
                <DropdownMenuTrigger
                  type="button"
                  className="flex h-8 w-full items-center justify-between gap-2 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none hover:bg-accent focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <TypeIcon className="size-4 shrink-0" />
                    <span className="truncate">{TASK_TYPE_LABELS[typeValue]}</span>
                  </span>
                  <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-52">
                  {TASK_TYPES.map((item) => {
                    const Icon = TYPE_ICONS[item];
                    return (
                      <DropdownMenuItem key={item} onClick={() => setTypeValue(item)}>
                        <Icon />
                        {TASK_TYPE_LABELS[item]}
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            <div className="min-w-0 space-y-2">
              <Label>Assignee</Label>
              <DropdownMenu>
                <DropdownMenuTrigger
                  type="button"
                  className="flex h-8 w-full items-center justify-between gap-2 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none hover:bg-accent focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {assignee ? (
                      <Avatar className="size-5">
                        <AvatarImage src={resolveAvatarUrl(assignee.avatar)} alt="" />
                        <AvatarFallback className="text-[9px]">{initials(assignee.name)}</AvatarFallback>
                      </Avatar>
                    ) : (
                      <UserRound className="size-4 shrink-0 text-muted-foreground" />
                    )}
                    <span className={cn("truncate", !assignee && "text-muted-foreground")}>
                      {assignee?.name || "Select assignee"}
                    </span>
                  </span>
                  <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="max-h-64 w-56 overflow-y-auto">
                  {assignees.map((person) => (
                    <DropdownMenuItem key={person._id} onClick={() => setAssigneeId(person._id)}>
                      <Avatar className="size-5">
                        <AvatarImage src={resolveAvatarUrl(person.avatar)} alt="" />
                        <AvatarFallback className="text-[9px]">{initials(person.name)}</AvatarFallback>
                      </Avatar>
                      <span className="truncate">{person.name}</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            </div>

            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            </div>
            <div className="flex min-h-64 flex-col gap-2 border-t p-4 md:min-h-0 md:border-t-0 md:border-l">
              <Label htmlFor="create-task-description" className="shrink-0">
                Description
              </Label>
              <Textarea
                id="create-task-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="What needs to be done"
                className="min-h-48 flex-1 resize-none rounded-none border-0 bg-transparent px-0 shadow-none field-sizing-fixed focus-visible:border-transparent focus-visible:ring-0 md:min-h-0 dark:bg-transparent"
              />
            </div>
          </div>
          <DialogFooter className="mx-0 mt-0 mb-0 shrink-0 rounded-none">
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" disabled={!formValid || saving || loadingTask}>
                {saving ? "Saving…" : editing ? "Save task" : "Create task"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
