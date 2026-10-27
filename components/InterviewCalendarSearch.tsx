"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  CalendarPlus,
  CircleDot,
  EllipsisVertical,
  Eye,
  ListTodo,
  Loader2Icon,
  RotateCcw,
  SearchIcon,
} from "lucide-react";
import type { ApplicationInterviewListRow } from "@/components/applicationDetailTypes";
import { JobTitleLink } from "@/components/JobTitleLink";
import { ProfileNameLink } from "@/components/ProfileNameLink";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandInput,
  CommandList,
} from "@/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  createInterview,
  loadApplications,
  loadInterviews,
  updateApplicationsStatus,
  updateInterview,
} from "@/lib/graphql/api";
import { interviewDayKey } from "@/lib/appTimezone";
import { interviewScheduledAtMs } from "@/lib/interviewScheduledAt";
import { interviewDetailSlug } from "@/lib/interviewSlug";
import { resolveProfileColor } from "@/lib/profileTimelineColor";
import { toastPromise } from "@/lib/toast";
import { cn } from "@/lib/utils";
import {
  APPLICATION_STATUSES,
  APPLICATION_STATUS_LABELS,
  INTERVIEW_WORKFLOW_LABELS,
  type ApplicationStatus,
  type InterviewWorkflowStatus,
} from "@/types";

type SearchApplication = {
  _id: string;
  associatedProfile: string;
  associatedJob: { company: string; title: string; link: string } | null;
  status: string;
  bot: boolean;
  createdAt: string;
  updatedAt: string;
  appliedAt?: string | null;
};

function formatShortDate(iso?: string | null): string {
  if (!iso) return "—";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "—";
  return new Date(t).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatInterviewLabel(row: ApplicationInterviewListRow): string {
  const date = row.interview?.date?.trim();
  const time = row.interview?.time?.trim();
  const when = date ? (time ? `${date} · ${time}` : date) : "Unscheduled";
  const status =
    INTERVIEW_WORKFLOW_LABELS[row.status as InterviewWorkflowStatus] ?? row.status;
  return `${when} · ${status}`;
}

function appStatusLabel(status: string): string {
  return (
    APPLICATION_STATUS_LABELS[status as ApplicationStatus] ?? status ?? "—"
  );
}

function applicationStatusBadgeClass(status: string): string {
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
    case "applying":
    default:
      return "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200";
  }
}

const PAGE_SIZE = 10;

function sortInterviewRows(list: ApplicationInterviewListRow[]) {
  list.sort((a, b) => {
    const da = a.interview?.date ?? "";
    const db = b.interview?.date ?? "";
    if (da !== db) return db.localeCompare(da);
    const ta = a.interview?.time ?? "";
    const tb = b.interview?.time ?? "";
    return tb.localeCompare(ta);
  });
}

function latestInterviewForApp(
  interviews: ApplicationInterviewListRow[]
): ApplicationInterviewListRow | null {
  if (interviews.length === 0) return null;
  let best: ApplicationInterviewListRow | null = null;
  let bestStart = -Infinity;
  let bestRound = -Infinity;
  for (const row of interviews) {
    const start = interviewScheduledAtMs(row.interview);
    if (start === null) continue;
    const roundRaw = (row.interview as { round?: number | string | null } | null | undefined)?.round;
    const round =
      roundRaw === undefined || roundRaw === null || `${roundRaw}`.trim() === ""
        ? 0
        : Number(roundRaw);
    const roundN = Number.isFinite(round) ? round : 0;
    if (roundN > bestRound || (roundN === bestRound && start >= bestStart)) {
      bestStart = start;
      bestRound = roundN;
      best = row;
    }
  }
  if (best) return best;
  return [...interviews].sort((a, b) => {
    const ua = Date.parse(a.updatedAt ?? "") || 0;
    const ub = Date.parse(b.updatedAt ?? "") || 0;
    return ub - ua;
  })[0] ?? null;
}

async function loadInterviewsForApplicationIds(
  ids: string[]
): Promise<Record<string, ApplicationInterviewListRow[]>> {
  if (ids.length === 0) return {};
  const ivRes = await loadInterviews({
    page: 1,
    pageSize: 200,
    applicationIds: ids,
  });
  const rows = (ivRes.interviews ?? []) as unknown as ApplicationInterviewListRow[];
  const byApp: Record<string, ApplicationInterviewListRow[]> = {};
  for (const row of rows) {
    const appId = row.associatedApplication;
    if (!appId) continue;
    (byApp[appId] ??= []).push(row);
  }
  for (const list of Object.values(byApp)) {
    sortInterviewRows(list);
  }
  return byApp;
}

export function InterviewCalendarSearch({
  profileMap,
  profileColors,
  profileDetailLinks,
  onSelectInterview,
  onScheduleCreated,
  onCreateTask,
}: {
  profileMap: Record<string, string>;
  profileColors?: Record<string, string>;
  profileDetailLinks?: Record<string, string>;
  onSelectInterview: (interview: ApplicationInterviewListRow) => void;
  onScheduleCreated: () => void;
  onCreateTask: (applicationId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [schedulingId, setSchedulingId] = useState<string | null>(null);
  const [applications, setApplications] = useState<SearchApplication[]>([]);
  const [interviewsByApp, setInterviewsByApp] = useState<
    Record<string, ApplicationInterviewListRow[]>
  >({});
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [activeSearch, setActiveSearch] = useState("");
  const searchGenRef = useRef(0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setLoading(false);
      return;
    }

    const gen = ++searchGenRef.current;
    setLoading(true);
    const t = window.setTimeout(() => {
      void (async () => {
        try {
          const appsRes = await loadApplications({
            page: 1,
            pageSize: PAGE_SIZE,
            search: q,
            sortBy: "updatedAt",
            sortOrder: "desc",
          });
          if (gen !== searchGenRef.current) return;
          const apps = (appsRes.applications ?? []) as unknown as SearchApplication[];
          setApplications(apps);
          setPage(1);
          setTotal(appsRes.total ?? apps.length);
          setActiveSearch(q);

          const ids = apps.map((a) => a._id).filter(Boolean);
          if (ids.length === 0) {
            setInterviewsByApp({});
            return;
          }
          const byApp = await loadInterviewsForApplicationIds(ids);
          if (gen !== searchGenRef.current) return;
          setInterviewsByApp(byApp);
        } catch {
          if (gen !== searchGenRef.current) return;
          setApplications([]);
          setInterviewsByApp({});
          setPage(1);
          setTotal(0);
          setActiveSearch(q);
        } finally {
          if (gen === searchGenRef.current) setLoading(false);
        }
      })();
    }, 280);

    return () => window.clearTimeout(t);
  }, [query]);

  const canLoadMore =
    Boolean(activeSearch) && applications.length > 0 && applications.length < total;

  const handleLoadMore = useCallback(async () => {
    if (!activeSearch || loading || loadingMore || !canLoadMore) return;
    const nextPage = page + 1;
    const gen = searchGenRef.current;
    setLoadingMore(true);
    try {
      const appsRes = await loadApplications({
        page: nextPage,
        pageSize: PAGE_SIZE,
        search: activeSearch,
        sortBy: "updatedAt",
        sortOrder: "desc",
      });
      if (gen !== searchGenRef.current) return;
      const apps = (appsRes.applications ?? []) as unknown as SearchApplication[];
      if (apps.length === 0) {
        setTotal(applications.length);
        return;
      }
      setApplications((prev) => {
        const seen = new Set(prev.map((a) => a._id));
        return [...prev, ...apps.filter((a) => !seen.has(a._id))];
      });
      setPage(nextPage);
      setTotal(appsRes.total ?? applications.length + apps.length);

      const ids = apps.map((a) => a._id).filter(Boolean);
      const byApp = await loadInterviewsForApplicationIds(ids);
      if (gen !== searchGenRef.current) return;
      setInterviewsByApp((prev) => ({ ...prev, ...byApp }));
    } catch {
      // keep existing results
    } finally {
      if (gen === searchGenRef.current) setLoadingMore(false);
    }
  }, [
    activeSearch,
    applications.length,
    canLoadMore,
    loading,
    loadingMore,
    page,
  ]);

  const handleSchedule = useCallback(
    async (applicationId: string) => {
      if (schedulingId) return;
      setSchedulingId(applicationId);
      try {
        await toastPromise(createInterview(applicationId), {
          loading: "Adding to schedule…",
          success: "Added to schedule queue",
          error: (e) => (e instanceof Error ? e.message : "Failed to schedule"),
        });
        setOpen(false);
        onScheduleCreated();
      } catch {
        // toastPromise surfaced the error
      } finally {
        setSchedulingId(null);
      }
    },
    [onScheduleCreated, schedulingId]
  );

  const handleReschedule = useCallback(
    async (applicationId: string, interviewId: string) => {
      if (schedulingId) return;
      setSchedulingId(applicationId);
      try {
        await toastPromise(
          updateInterview({
            slug: interviewDetailSlug(applicationId, interviewId),
            reschedule: true,
          }),
          {
            loading: "Rescheduling…",
            success: "Interview rescheduled",
            error: (e) => (e instanceof Error ? e.message : "Reschedule failed"),
          }
        );
        setOpen(false);
        onScheduleCreated();
      } catch {
        // toastPromise surfaced the error
      } finally {
        setSchedulingId(null);
      }
    },
    [onScheduleCreated, schedulingId]
  );

  const handleChangeStatus = useCallback(
    async (applicationId: string, status: string) => {
      const prev = applications.find((a) => a._id === applicationId)?.status;
      setApplications((rows) =>
        rows.map((a) => (a._id === applicationId ? { ...a, status } : a))
      );
      try {
        await toastPromise(updateApplicationsStatus([applicationId], { status }), {
          loading: "Updating status…",
          success: "Status updated",
          error: (e) => (e instanceof Error ? e.message : "Update failed"),
        });
      } catch {
        if (prev !== undefined) {
          setApplications((rows) =>
            rows.map((a) => (a._id === applicationId ? { ...a, status: prev } : a))
          );
        }
      }
    },
    [applications]
  );

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-w-48 justify-start gap-1.5 px-3 text-muted-foreground"
        aria-label="Search applications"
        title="Search applications (⌘K)"
        onClick={() => setOpen(true)}
      >
        <SearchIcon className="size-3.5 shrink-0" />
        <span className="hidden flex-1 text-left sm:inline">Search</span>
        <kbd className="pointer-events-none ml-auto hidden h-5 select-none items-center gap-0.5 rounded border bg-muted px-1.5 font-mono text-[10px] font-medium text-muted-foreground sm:inline-flex">
          ⌘K
        </kbd>
      </Button>

      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="Search applications"
        description="Search by company or job title"
        className="sm:max-w-5xl"
      >
        <Command shouldFilter={false} className="max-h-[min(75vh,36rem)]">
          <CommandInput
            placeholder="Search company or title…"
            value={query}
            onValueChange={setQuery}
          />
          <CommandList className="max-h-[min(65vh,30rem)]">
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                <Loader2Icon className="size-4 animate-spin" />
                Searching…
              </div>
            ) : null}

            {!loading && !query.trim() && applications.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                Type a company or job title.
              </p>
            ) : null}

            {!loading && query.trim() && applications.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                No applications found.
              </p>
            ) : null}

            {!loading && applications.length > 0 ? (
              <div className="overflow-x-auto px-1 pb-2">
                <table className="w-full min-w-160 border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-border text-[11px] text-muted-foreground">
                      <th className="px-2 py-2 font-medium">Company</th>
                      <th className="px-2 py-2 font-medium">Title</th>
                      <th className="w-0 px-1.5 py-2 font-medium">Profile</th>
                      <th className="w-0 px-1.5 py-2 font-medium">Status</th>
                      <th className="px-2 py-2 font-medium">Bot</th>
                      <th className="w-0 whitespace-nowrap px-1.5 py-2 font-medium">
                        Created
                      </th>
                      <th className="w-0 whitespace-nowrap px-1.5 py-2 font-medium">
                        Applied
                      </th>
                      <th className="px-2 py-2 font-medium" />
                    </tr>
                  </thead>
                  <tbody>
                    {applications.map((app) => {
                      const company = app.associatedJob?.company?.trim() || "—";
                      const title = app.associatedJob?.title?.trim() || "—";
                      const jobLink = app.associatedJob?.link?.trim() || null;
                      const profileId = app.associatedProfile;
                      const profileName =
                        profileMap[profileId] || profileId || "—";
                      const interviews = interviewsByApp[app._id] ?? [];
                      const busy = schedulingId === app._id;
                      return (
                        <AppResultRows
                          key={app._id}
                          applicationId={app._id}
                          company={company}
                          title={title}
                          jobLink={jobLink}
                          profileId={profileId}
                          profileName={profileName}
                          profileColor={
                            profileColors?.[profileId] ??
                            resolveProfileColor(profileId)
                          }
                          profileDetailLink={profileDetailLinks?.[profileId]}
                          status={app.status}
                          statusLabel={appStatusLabel(app.status)}
                          bot={Boolean(app.bot)}
                          createdAt={formatShortDate(app.createdAt)}
                          appliedAt={formatShortDate(app.appliedAt)}
                          interviews={interviews}
                          menuDisabled={Boolean(schedulingId)}
                          scheduleBusy={busy}
                          canReschedule={Boolean(latestInterviewForApp(interviews))}
                          onSchedule={() => {
                            void handleSchedule(app._id);
                          }}
                          onReschedule={() => {
                            const last = latestInterviewForApp(interviews);
                            if (!last) return;
                            void handleReschedule(app._id, last._id);
                          }}
                          onChangeStatus={(status) => {
                            void handleChangeStatus(app._id, status);
                          }}
                          onCreateTask={() => {
                            setOpen(false);
                            onCreateTask(app._id);
                          }}
                          onClose={() => setOpen(false)}
                          onSelectInterview={(iv) => {
                            setOpen(false);
                            onSelectInterview(iv);
                          }}
                        />
                      );
                    })}
                  </tbody>
                </table>
                {canLoadMore ? (
                  <div className="flex justify-center border-t border-border/60 px-2 pt-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 text-xs text-muted-foreground"
                      disabled={loadingMore}
                      onClick={() => {
                        void handleLoadMore();
                      }}
                    >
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

function AppResultRows({
  applicationId,
  company,
  title,
  jobLink,
  profileId,
  profileName,
  profileColor,
  profileDetailLink,
  status,
  statusLabel,
  bot,
  createdAt,
  appliedAt,
  interviews,
  menuDisabled,
  scheduleBusy,
  canReschedule,
  onSchedule,
  onReschedule,
  onCreateTask,
  onChangeStatus,
  onClose,
  onSelectInterview,
}: {
  applicationId: string;
  company: string;
  title: string;
  jobLink?: string | null;
  profileId: string;
  profileName: string;
  profileColor?: string | null;
  profileDetailLink?: string | null;
  status: string;
  statusLabel: string;
  bot: boolean;
  createdAt: string;
  appliedAt: string;
  interviews: ApplicationInterviewListRow[];
  menuDisabled: boolean;
  scheduleBusy: boolean;
  canReschedule: boolean;
  onSchedule: () => void;
  onReschedule: () => void;
  onCreateTask: () => void;
  onChangeStatus: (status: string) => void;
  onClose: () => void;
  onSelectInterview: (interview: ApplicationInterviewListRow) => void;
}) {
  return (
    <>
      <tr className="border-b border-border/70 bg-muted/20 align-top">
        <td className="min-w-40 max-w-56 truncate px-2 py-2 font-medium text-foreground" title={company}>
          {company}
        </td>
        <td className="max-w-44 px-2 py-2">
          <JobTitleLink
            title={title}
            link={jobLink}
            className="text-foreground"
            linkClassName="py-px underline-offset-2 hover:underline"
            onLinkClick={(e) => e.stopPropagation()}
          />
        </td>
        <td className="w-0 max-w-32 px-1.5 py-2">
          <ProfileNameLink
            profileId={profileId}
            label={profileName}
            color={profileColor}
            detailLink={profileDetailLink}
            className="h-auto max-w-32 px-1.5 py-px text-[10px]"
            onLinkClick={(e) => e.stopPropagation()}
          />
        </td>
        <td className="w-0 max-w-24 px-1.5 py-2">
          <Badge
            className={cn(
              "h-auto max-w-24 truncate border-transparent px-1.5 py-px text-[10px]",
              applicationStatusBadgeClass(status)
            )}
            title={statusLabel}
          >
            {statusLabel}
          </Badge>
        </td>
        <td className="whitespace-nowrap px-2 py-2 text-muted-foreground">
          {bot ? "Yes" : "No"}
        </td>
        <td className="w-0 whitespace-nowrap px-1.5 py-2 text-muted-foreground tabular-nums">
          {createdAt}
        </td>
        <td className="w-0 whitespace-nowrap px-1.5 py-2 text-muted-foreground tabular-nums">
          {appliedAt}
        </td>
        <td className="px-2 py-1">
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger
              disabled={menuDisabled}
              className="inline-flex size-7 items-center justify-center rounded-md hover:bg-accent focus:outline-none focus:ring-1 focus:ring-ring disabled:pointer-events-none disabled:opacity-50"
              aria-label="Application actions"
            >
              {scheduleBusy ? (
                <Loader2Icon className="size-3.5 animate-spin" />
              ) : (
                <EllipsisVertical className="size-3.5" />
              )}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem
                render={<Link href={`/applications/${applicationId}`} />}
                onClick={onClose}
              >
                <Eye />
                View
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={menuDisabled}
                onClick={() => onSchedule()}
              >
                <CalendarPlus />
                Schedule
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={menuDisabled}
                onClick={() => onCreateTask()}
              >
                <ListTodo />
                Create task
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={menuDisabled || !canReschedule}
                onClick={() => onReschedule()}
              >
                <RotateCcw />
                Reschedule
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <CircleDot />
                  Status
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="w-44">
                  <DropdownMenuRadioGroup
                    value={status}
                    onValueChange={onChangeStatus}
                  >
                    {APPLICATION_STATUSES.map((s) => (
                      <DropdownMenuRadioItem key={s} value={s}>
                        {APPLICATION_STATUS_LABELS[s]}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            </DropdownMenuContent>
          </DropdownMenu>
        </td>
      </tr>
      {interviews.map((iv) => {
        const canFocus = Boolean(interviewDayKey(iv.interview?.date));
        const label = formatInterviewLabel(iv);
        return (
          <tr key={iv._id} className="border-b border-border/40 last:border-b-0">
            <td colSpan={8} className="px-2 py-1.5 text-[11px]">
              <span className="text-muted-foreground">↳ </span>
              {canFocus ? (
                <a
                  href="#"
                  title="Show on calendar"
                  onClick={(e) => {
                    e.preventDefault();
                    onSelectInterview(iv);
                  }}
                  className="text-foreground underline-offset-2 hover:underline"
                >
                  {label}
                </a>
              ) : (
                <span className="text-muted-foreground" title="No calendar slot">
                  {label}
                </span>
              )}
            </td>
          </tr>
        );
      })}
    </>
  );
}
