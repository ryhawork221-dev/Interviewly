"use client";

import { Suspense, useCallback, useEffect, useMemo, useState, useRef } from "react";
import Link from "next/link";
import { JobTitleLink } from "@/components/JobTitleLink";
import { ProfileNameLink } from "@/components/ProfileNameLink";
import { ApplicationBotToggle } from "@/components/ApplicationBotToggle";
import { ApplicationCreatedUpdated } from "@/components/ApplicationCreatedUpdated";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { interviewDetailSlug } from "@/lib/interviewSlug";
import { APPLICATION_STATUSES, APPLICATION_STATUS_LABELS } from "@/types";
import {
  createInterview,
  deleteApplication,
  loadApplications,
  loadProfileOptions,
  updateApplicationStatus,
} from "@/lib/graphql/api";

const PAGE_SIZES = [10, 25, 50, 100];

function applicationStatusBadgeClass(status: string): string {
  switch (status) {
    case "applied":
      return "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200";
    case "withheld":
      return "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200";
    case "accepted":
      return "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200";
    case "declined":
      return "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200";
    case "cancelled":
      return "bg-zinc-200 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300";
    case "applying":
    default:
      return "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200";
  }
}

interface Application {
  _id: string;
  associatedProfile: string;
  associatedJob: { company: string; title: string; link: string };
  schedulingInterviewId?: string | null;
  status: string;
  bot: boolean;
  createdAt: string;
  updatedAt: string;
  profileName?: string;
}

function parseBotParam(value: string | null): boolean | undefined {
  if (value === "true") return true;
  if (value === "false") return false;
  return undefined;
}

function ApplicationsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: session, status: sessionStatus } = useSession();
  const isAdmin =
    sessionStatus === "authenticated" &&
    Boolean((session?.user as { isAdmin?: boolean } | undefined)?.isAdmin);
  const searchParam = searchParams.get("q") ?? "";
  const profileFilter = searchParams.get("p") ?? "";
  const statusRaw = searchParams.get("status") ?? "";
  const statusFilter = APPLICATION_STATUSES.includes(statusRaw as (typeof APPLICATION_STATUSES)[number])
    ? statusRaw
    : "";
  const botParam = searchParams.get("bot");
  const botFilter = parseBotParam(botParam);

  const [applications, setApplications] = useState<Application[]>([]);
  const [total, setTotal] = useState(0);
  const [profiles, setProfiles] = useState<
    { _id: string; detailLink?: string; profileName: string }[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [batchMode, setBatchMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [batchDeleting, setBatchDeleting] = useState(false);
  const [searchQuery, setSearchQuery] = useState(searchParam);
  const [initialFetchDone, setInitialFetchDone] = useState(false);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectAllRef = useRef<HTMLInputElement>(null);

  const updateUrl = useCallback(
    (patch: Record<string, string | null | undefined>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(patch)) {
        if (value == null || value === "") params.delete(key);
        else params.set(key, value);
      }
      const qs = params.toString();
      router.replace(qs ? `/applications?${qs}` : "/applications", { scroll: false });
    },
    [router, searchParams]
  );

  useEffect(() => {
    setSearchQuery(searchParam);
  }, [searchParam]);

  useEffect(() => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => {
      const trimmed = searchQuery.trim();
      if (trimmed !== searchParam) {
        setPage(1);
        updateUrl({ q: trimmed || null });
      }
    }, 500);
    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, [searchQuery, searchParam, updateUrl]);

  useEffect(() => {
    loadProfileOptions().then(setProfiles).catch(() => {});
  }, []);

  useEffect(() => {
    if (sessionStatus !== "authenticated" || isAdmin || !botParam) return;
    updateUrl({ bot: null });
  }, [sessionStatus, isAdmin, botParam, updateUrl]);

  useEffect(() => {
    setPage(1);
  }, [searchParam, profileFilter, statusFilter, botParam]);

  const listQuery = useMemo(
    () => ({
      page,
      pageSize,
      ...(searchParam.trim() && { search: searchParam.trim() }),
      ...(profileFilter.trim() && { profileId: profileFilter.trim() }),
      ...(statusFilter.trim() && { status: statusFilter.trim() }),
      ...(isAdmin && botFilter !== undefined && { bot: botFilter }),
    }),
    [page, pageSize, searchParam, profileFilter, statusFilter, botFilter, isAdmin]
  );

  useEffect(() => {
    setLoading(true);
    loadApplications(listQuery)
      .then((data) => {
        setApplications((data.applications ?? []) as unknown as Application[]);
        setTotal(data.total ?? 0);
      })
      .catch(() => {
        setApplications([]);
        setTotal(0);
      })
      .finally(() => {
        setLoading(false);
        setInitialFetchDone(true);
      });
  }, [listQuery]);

  const profileMap = Object.fromEntries(profiles.map((p) => [p._id, p.profileName || p._id]));
  const profileDetailLinks = useMemo(
    () => Object.fromEntries(profiles.map((p) => [p._id, p.detailLink ?? ""])),
    [profiles]
  );
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const toggleSelect = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllOnPage = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        applications.forEach((app) => next.add(app._id));
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        applications.forEach((app) => next.delete(app._id));
        return next;
      });
    }
  };

  const allOnPageSelected =
    applications.length > 0 && applications.every((app) => selectedIds.has(app._id));
  const someOnPageSelected = applications.some((app) => selectedIds.has(app._id));

  useEffect(() => {
    const el = selectAllRef.current;
    if (el) el.indeterminate = someOnPageSelected && !allOnPageSelected;
  }, [someOnPageSelected, allOnPageSelected]);

  const refetch = () => {
    loadApplications(listQuery)
      .then((data) => {
        setApplications((data.applications ?? []) as unknown as Application[]);
        setTotal(data.total ?? 0);
      })
      .catch(() => {});
  };

  const handleScheduleInterview = async (appId: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      const data = await createInterview(appId);
      if (data?.slug) {
        router.push(`/interviews/${data.slug}`);
        refetch();
      }
    } catch {
      // ignore
    }
  };

  const handleChangeStatus = async (id: string, status: string) => {
    const prev = applications;
    setApplications((rows) => rows.map((a) => (a._id === id ? { ...a, status } : a)));
    try {
      await updateApplicationStatus(id, { status });
    } catch {
      setApplications(prev);
    }
  };

  const handleToggleBot = async (id: string, bot: boolean) => {
    const prev = applications;
    setApplications((rows) => rows.map((a) => (a._id === id ? { ...a, bot } : a)));
    try {
      await updateApplicationStatus(id, { bot });
    } catch {
      setApplications(prev);
    }
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!confirm("Delete this application?")) return;
    try {
      await deleteApplication(id);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      refetch();
    } catch {
      // ignore
    }
  };

  const handleBatchDelete = async () => {
    if (selectedIds.size === 0) return;
    if (!confirm(`Delete ${selectedIds.size} selected application(s)?`)) return;
    setBatchDeleting(true);
    const ids = Array.from(selectedIds);
    for (const id of ids) {
      await deleteApplication(id).catch(() => {});
    }
    setSelectedIds(new Set());
    setBatchMode(false);
    setBatchDeleting(false);
    refetch();
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
    setBatchMode(false);
  };

  const hasListFilters =
    Boolean(searchParam.trim()) ||
    Boolean(profileFilter.trim()) ||
    Boolean(statusFilter.trim()) ||
    (isAdmin && botFilter !== undefined);

  if (!initialFetchDone) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <p className="text-zinc-500">Loading...</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => {
              setBatchMode((b) => !b);
              if (batchMode) setSelectedIds(new Set());
            }}
            className={`rounded-md px-4 py-2 text-sm font-medium border transition-colors ${
              batchMode
                ? "bg-zinc-200 text-zinc-900 border-zinc-300 dark:bg-zinc-700 dark:text-zinc-100 dark:border-zinc-600"
                : "bg-white text-zinc-700 border-zinc-300 hover:bg-zinc-50 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-600 dark:hover:bg-zinc-700"
            }`}
          >
            {batchMode ? "Cancel batch" : "Select batch"}
          </button>
          <Link
            href="/applications/new"
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            Create application manually
          </Link>
      </div>

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="min-w-[200px] flex-1 max-w-md">
          <label className="mb-1 block text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Search
          </label>
          <input
            type="search"
            placeholder="Company, title, or link…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm placeholder:text-zinc-400 focus:border-zinc-500 focus:outline-none focus:ring-1 focus:ring-zinc-500 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100 dark:placeholder:text-zinc-500"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Profile
          </label>
          <select
            value={profileFilter}
            onChange={(e) => updateUrl({ p: e.target.value || null })}
            className="min-w-[180px] rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
          >
            <option value="">All profiles</option>
            {profiles.map((p) => (
              <option key={p._id} value={p._id}>
                {p.profileName || p._id}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Status
          </label>
          <select
            value={statusFilter}
            onChange={(e) => updateUrl({ status: e.target.value || null })}
            className="min-w-[150px] rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
          >
            <option value="">All statuses</option>
            {APPLICATION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {APPLICATION_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
        {isAdmin ? (
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Bot
            </label>
            <select
              value={botParam === "true" ? "true" : botParam === "false" ? "false" : ""}
              onChange={(e) => {
                const value = e.target.value;
                updateUrl({ bot: value === "true" || value === "false" ? value : null });
              }}
              className="min-w-[150px] rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
            >
              <option value="">All applications</option>
              <option value="true">Bot only</option>
              <option value="false">Non-bot only</option>
            </select>
          </div>
        ) : null}
      </div>

      {batchMode && selectedIds.size > 0 && (
        <div className="mb-4 flex items-center justify-between rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-3 dark:border-zinc-700 dark:bg-zinc-800/50">
          <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
            {selectedIds.size} selected
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={clearSelection}
              className="rounded px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-200 dark:text-zinc-400 dark:hover:bg-zinc-700"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={handleBatchDelete}
              disabled={batchDeleting}
              className="rounded bg-red-100 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-200 disabled:opacity-50 dark:bg-red-900/30 dark:text-red-400 dark:hover:bg-red-900/50"
            >
              {batchDeleting ? "Deleting…" : "Delete selected"}
            </button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800">
            <tr>
              {batchMode && (
                <th className="w-10 px-2 py-3" onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    ref={selectAllRef}
                    checked={allOnPageSelected}
                    onChange={toggleSelectAllOnPage}
                    className="h-4 w-4 rounded border-zinc-300 text-zinc-900 focus:ring-zinc-500 dark:border-zinc-600 dark:bg-zinc-700 dark:checked:bg-zinc-600"
                  />
                </th>
              )}
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Company</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Job title</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Profile</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Status</th>
              {isAdmin ? (
                <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Bot</th>
              ) : null}
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Created/Updated</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Actions</th>
            </tr>
          </thead>
          <tbody>
            {applications.map((app) => (
              <tr
                key={app._id}
                className="cursor-pointer border-b border-zinc-100 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800/50"
                onClick={() => !batchMode && router.push(`/applications/${app._id}`)}
              >
                {batchMode && (
                  <td className="w-10 px-2 py-3" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={selectedIds.has(app._id)}
                      onChange={() => {}}
                      onClick={(e) => toggleSelect(app._id, e as unknown as React.MouseEvent)}
                      className="h-4 w-4 rounded border-zinc-300 text-zinc-900 focus:ring-zinc-500 dark:border-zinc-600 dark:bg-zinc-700 dark:checked:bg-zinc-600"
                    />
                  </td>
                )}
                <td className="px-4 py-3 text-zinc-900 dark:text-zinc-100">
                  {app.associatedJob?.company ?? "—"}
                </td>
                <td className="px-4 py-3">
                  <JobTitleLink
                    title={app.associatedJob?.title}
                    link={app.associatedJob?.link}
                    onLinkClick={(e) => e.stopPropagation()}
                  />
                </td>
                <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">
                  <ProfileNameLink
                    profileId={app.associatedProfile}
                    label={profileMap[app.associatedProfile] ?? app.associatedProfile}
                    detailLink={profileDetailLinks[app.associatedProfile]}
                    className="text-zinc-700 dark:text-zinc-300"
                    onLinkClick={(e) => e.stopPropagation()}
                  />
                </td>
                <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                  {isAdmin ? (
                    <select
                      value={app.status}
                      onChange={(e) => handleChangeStatus(app._id, e.target.value)}
                      className="min-w-[120px] rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
                    >
                      {APPLICATION_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {APPLICATION_STATUS_LABELS[s]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span
                      className={[
                        "rounded px-2 py-0.5 text-xs font-medium",
                        applicationStatusBadgeClass(app.status),
                      ].join(" ")}
                    >
                      {APPLICATION_STATUS_LABELS[
                        app.status as keyof typeof APPLICATION_STATUS_LABELS
                      ] ?? app.status}
                    </span>
                  )}
                </td>
                {isAdmin ? (
                  <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                    <ApplicationBotToggle
                      bot={app.bot}
                      onToggle={(bot) => handleToggleBot(app._id, bot)}
                      size="sm"
                    />
                  </td>
                ) : null}
                <td className="px-4 py-3">
                  <ApplicationCreatedUpdated
                    createdAt={app.createdAt}
                    updatedAt={app.updatedAt}
                  />
                </td>
                <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={(e) => handleScheduleInterview(app._id, e)}
                      disabled={Boolean(app.schedulingInterviewId)}
                      className="rounded bg-amber-100 px-2 py-1 text-sm text-amber-900 hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-amber-900/30 dark:text-amber-200 dark:hover:bg-amber-900/50"
                    >
                      Schedule
                    </button>
                    {app.schedulingInterviewId ? (
                      <Link
                        href={`/interviews/${interviewDetailSlug(app._id, app.schedulingInterviewId)}`}
                        className="rounded border border-zinc-300 px-2 py-1 text-sm text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800"
                        onClick={(e) => e.stopPropagation()}
                      >
                        Queue
                      </Link>
                    ) : null}
                    <button
                      type="button"
                      onClick={(e) => handleDelete(app._id, e)}
                      className="rounded bg-red-100 px-2 py-1 text-sm text-red-700 hover:bg-red-200 dark:bg-red-900/30 dark:text-red-400 dark:hover:bg-red-900/50"
                    >
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && total === 0 && !hasListFilters && (
          <p className="p-8 text-center text-zinc-500">No applications yet.</p>
        )}
        {!loading && total === 0 && hasListFilters && (
          <p className="p-8 text-center text-zinc-500">No applications match your filters.</p>
        )}
      </div>

      {total > 0 && (
        <div className="mt-4 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <span className="text-sm text-zinc-600 dark:text-zinc-400">
              Rows per page
            </span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="rounded border border-zinc-300 bg-white px-2 py-1.5 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
            >
              {PAGE_SIZES.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            <span className="text-sm text-zinc-600 dark:text-zinc-400">
              {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="rounded border border-zinc-300 bg-white px-3 py-1.5 text-sm disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100 disabled:dark:opacity-50"
            >
              Previous
            </button>
            <span className="px-3 py-1.5 text-sm text-zinc-600 dark:text-zinc-400">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="rounded border border-zinc-300 bg-white px-3 py-1.5 text-sm disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100 disabled:dark:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ApplicationsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-8">
          <p className="text-zinc-500">Loading...</p>
        </div>
      }
    >
      <ApplicationsPageContent />
    </Suspense>
  );
}
