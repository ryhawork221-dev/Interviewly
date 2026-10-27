"use client";

import { Suspense, useCallback, useEffect, useMemo, useState, useRef } from "react";
import Link from "next/link";
import { JobTitleLink } from "@/components/JobTitleLink";
import { ProfileNameLink } from "@/components/ProfileNameLink";
import { ApplicationDateTime } from "@/components/ApplicationDateTime";
import { ApplicationsTableActionBar } from "@/components/ApplicationsTableActionBar";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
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
import { Input } from "@/components/ui/input";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { interviewDetailSlug } from "@/lib/interviewSlug";
import { APPLICATION_STATUSES, APPLICATION_STATUS_LABELS } from "@/types";
import {
  createInterview,
  deleteApplications,
  loadApplications,
  loadProfileOptions,
  updateApplicationsStatus,
} from "@/lib/graphql/api";
import { toastPromise } from "@/lib/toast";
import { isAdminRole } from "@/lib/userRole";
import {
  type ColumnDef,
  type ColumnFiltersState,
  getCoreRowModel,
  type PaginationState,
  type RowSelectionState,
  type Updater,
  type VisibilityState,
  useReactTable,
} from "@tanstack/react-table";
import { Bot, CircleDot, MoreVertical, Pencil, Trash2, CalendarPlus, ListOrdered, Eye, ListTodo } from "lucide-react";

const PAGE_SIZES = [10, 25, 50, 100];
const DEFAULT_PAGE_SIZE = 10;

function parsePageParam(value: string | null): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

function parseLimitParam(value: string | null): number {
  const n = Number(value);
  return PAGE_SIZES.includes(n) ? n : DEFAULT_PAGE_SIZE;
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

interface Application {
  _id: string;
  associatedProfile: string;
  associatedJob: { company: string; title: string; link: string };
  schedulingInterviewId?: string | null;
  status: string;
  bot: boolean;
  createdAt: string;
  updatedAt: string;
  appliedAt?: string | null;
  profileName?: string;
}

function parseCsvParam(value: string | null): string[] {
  return value?.split(",").map((s) => s.trim()).filter(Boolean) ?? [];
}

function parseBotFilter(values: string[]): boolean | undefined {
  const hasTrue = values.includes("true");
  const hasFalse = values.includes("false");
  if (hasTrue && !hasFalse) return true;
  if (hasFalse && !hasTrue) return false;
  return undefined;
}

function columnFiltersFromSearchParams(
  searchParams: URLSearchParams,
  isAdmin: boolean
): ColumnFiltersState {
  const filters: ColumnFiltersState = [];

  const profileValues = [
    ...parseCsvParam(searchParams.get("profile")),
    ...parseCsvParam(searchParams.get("p")),
  ].filter((id, index, all) => all.indexOf(id) === index);
  if (profileValues.length) {
    filters.push({ id: "profile", value: profileValues });
  }

  const statusValues = parseCsvParam(searchParams.get("status"));
  if (statusValues.length) {
    filters.push({ id: "status", value: statusValues });
  }

  if (isAdmin) {
    const botValues = parseCsvParam(searchParams.get("bot"));
    if (botValues.length) {
      filters.push({ id: "bot", value: botValues });
    }
  }

  const createdFrom = searchParams.get("createdFrom");
  const createdTo = searchParams.get("createdTo");
  if (createdFrom || createdTo) {
    const from = createdFrom ? Number(createdFrom) : undefined;
    const to = createdTo ? Number(createdTo) : undefined;
    if (
      (from !== undefined && !Number.isNaN(from)) ||
      (to !== undefined && !Number.isNaN(to))
    ) {
      filters.push({ id: "createdAt", value: [from, to] });
    }
  }

  return filters;
}

function filtersEqual(a: ColumnFiltersState, b: ColumnFiltersState): boolean {
  if (a.length !== b.length) return false;
  return a.every((filter) => {
    const other = b.find((f) => f.id === filter.id);
    if (!other) return false;
    const av = filter.value;
    const bv = other.value;
    if (Array.isArray(av) && Array.isArray(bv)) {
      return (
        av.length === bv.length &&
        av.every((value, index) => String(value ?? "") === String(bv[index] ?? ""))
      );
    }
    return String(av ?? "") === String(bv ?? "");
  });
}

function getArrayFilterValue(
  columnFilters: ColumnFiltersState,
  id: string
): string[] {
  const filter = columnFilters.find((f) => f.id === id);
  if (!filter?.value) return [];
  return Array.isArray(filter.value)
    ? filter.value.map(String)
    : [String(filter.value)];
}

function getDateRangeFilter(
  columnFilters: ColumnFiltersState
): { createdFrom?: string; createdTo?: string } {
  const filter = columnFilters.find((f) => f.id === "createdAt");
  if (!filter?.value || !Array.isArray(filter.value)) return {};

  const [fromRaw, toRaw] = filter.value;
  const from =
    fromRaw !== undefined && fromRaw !== null && fromRaw !== ""
      ? Number(fromRaw)
      : undefined;
  const to =
    toRaw !== undefined && toRaw !== null && toRaw !== ""
      ? Number(toRaw)
      : undefined;

  return {
    ...(from !== undefined && !Number.isNaN(from)
      ? { createdFrom: new Date(from).toISOString() }
      : {}),
    ...(to !== undefined && !Number.isNaN(to)
      ? { createdTo: new Date(to).toISOString() }
      : {}),
  };
}

function ApplicationsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: session, status: sessionStatus } = useSession();
  const isAdmin = sessionStatus === "authenticated" && isAdminRole(session?.user?.role);
  const searchParam = searchParams.get("q") ?? "";
  const page = parsePageParam(searchParams.get("page"));
  const pageSize = parseLimitParam(searchParams.get("limit"));

  const [applications, setApplications] = useState<Application[]>([]);
  const [total, setTotal] = useState(0);
  const [profiles, setProfiles] = useState<
    { _id: string; detailLink?: string; profileName: string; color?: string }[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>(() =>
    columnFiltersFromSearchParams(searchParams, isAdmin)
  );
  const [batchDeleting, setBatchDeleting] = useState(false);
  const [batchUpdating, setBatchUpdating] = useState(false);
  const [searchQuery, setSearchQuery] = useState(searchParam);
  const [initialFetchDone, setInitialFetchDone] = useState(false);
  const userFilterChangeRef = useRef(false);

  const updateUrl = useCallback(
    (patch: Record<string, string | null | undefined>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(patch)) {
        if (value == null || value === "") params.delete(key);
        else params.set(key, value);
      }
      const qs = params.toString();
      const next = qs ? `/applications?${qs}` : "/applications";
      const currentQs = searchParams.toString();
      const current = currentQs ? `/applications?${currentQs}` : "/applications";
      if (next === current) return;
      router.replace(next, { scroll: false });
    },
    [router, searchParams]
  );

  const syncFiltersToUrl = useCallback(
    (filters: ColumnFiltersState) => {
      const profileValues = getArrayFilterValue(filters, "profile");
      const statusValues = getArrayFilterValue(filters, "status").filter((s) =>
        APPLICATION_STATUSES.includes(s as (typeof APPLICATION_STATUSES)[number])
      );
      const botValues = getArrayFilterValue(filters, "bot").filter(
        (v) => v === "true" || v === "false"
      );
      const createdFilter = filters.find((f) => f.id === "createdAt");
      const createdValue = createdFilter?.value;
      const createdFromTs =
        Array.isArray(createdValue) && createdValue[0] != null && createdValue[0] !== ""
          ? String(createdValue[0])
          : null;
      const createdToTs =
        Array.isArray(createdValue) && createdValue[1] != null && createdValue[1] !== ""
          ? String(createdValue[1])
          : null;

      const trimmedSearch = searchQuery.trim();
      updateUrl({
        p: null,
        page: null,
        q: trimmedSearch || null,
        profile: profileValues.length ? profileValues.join(",") : null,
        status: statusValues.length ? statusValues.join(",") : null,
        bot: isAdmin && botValues.length ? botValues.join(",") : null,
        createdFrom: createdFromTs,
        createdTo: createdToTs,
      });
    },
    [isAdmin, searchQuery, updateUrl]
  );

  useEffect(() => {
    setSearchQuery(searchParam);
  }, [searchParam]);

  useEffect(() => {
    const next = columnFiltersFromSearchParams(searchParams, isAdmin);
    setColumnFilters((prev) => (filtersEqual(prev, next) ? prev : next));
  }, [searchParams, isAdmin]);

  useEffect(() => {
    if (!userFilterChangeRef.current) return;
    userFilterChangeRef.current = false;
    syncFiltersToUrl(columnFilters);
  }, [columnFilters, syncFiltersToUrl]);

  const commitSearchQuery = useCallback(
    (raw?: string) => {
      const trimmed = (raw ?? searchQuery).trim();
      if (trimmed === searchParam) return;
      updateUrl({ q: trimmed || null, page: null });
    },
    [searchQuery, searchParam, updateUrl]
  );

  useEffect(() => {
    loadProfileOptions().then(setProfiles).catch(() => { });
  }, []);

  useEffect(() => {
    if (sessionStatus !== "authenticated" || isAdmin) return;
    if (searchParams.get("bot")) {
      updateUrl({ bot: null });
    }
  }, [sessionStatus, isAdmin, searchParams, updateUrl]);

  const profileFilterValues = useMemo(
    () => getArrayFilterValue(columnFilters, "profile"),
    [columnFilters]
  );
  const statusFilterValues = useMemo(
    () =>
      getArrayFilterValue(columnFilters, "status").filter((s) =>
        APPLICATION_STATUSES.includes(s as (typeof APPLICATION_STATUSES)[number])
      ),
    [columnFilters]
  );
  const botFilterValues = useMemo(
    () => getArrayFilterValue(columnFilters, "bot"),
    [columnFilters]
  );
  const botFilter = isAdmin ? parseBotFilter(botFilterValues) : undefined;
  const dateRangeFilter = useMemo(
    () => getDateRangeFilter(columnFilters),
    [columnFilters]
  );

  const listQuery = useMemo(
    () => ({
      page,
      pageSize,
      ...(searchParam.trim() && { search: searchParam.trim() }),
      ...(profileFilterValues.length && { profileIds: profileFilterValues }),
      ...(statusFilterValues.length && { statuses: statusFilterValues }),
      ...(botFilter !== undefined && { bot: botFilter }),
      ...dateRangeFilter,
    }),
    [
      page,
      pageSize,
      searchParam,
      profileFilterValues,
      statusFilterValues,
      botFilter,
      dateRangeFilter,
    ]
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
  const profileColors = useMemo(
    () => Object.fromEntries(profiles.map((p) => [p._id, p.color ?? ""])),
    [profiles]
  );

  const profileOptions = useMemo(
    () =>
      profiles.map((p) => ({
        label: p.profileName || p._id,
        value: p._id,
      })),
    [profiles]
  );

  const statusOptions = useMemo(
    () =>
      APPLICATION_STATUSES.map((s) => ({
        label: APPLICATION_STATUS_LABELS[s],
        value: s,
      })),
    []
  );

  const botOptions = useMemo(
    () => [
      { label: "Bot only", value: "true" },
      { label: "Non-bot only", value: "false" },
    ],
    []
  );

  const refetch = () => {
    loadApplications(listQuery)
      .then((data) => {
        setApplications((data.applications ?? []) as unknown as Application[]);
        setTotal(data.total ?? 0);
      })
      .catch(() => { });
  };

  const handleScheduleInterview = async (appId: string) => {
    try {
      const data = await toastPromise(createInterview(appId), {
        loading: "Creating interview…",
        success: "Interview created",
        error: "Failed to create interview",
      });
      if (data?.slug) {
        router.push("/interviews?schedule=1");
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
      await toastPromise(updateApplicationsStatus([id], { status }), {
        loading: "Updating…",
        success: "Status updated",
        error: "Failed to update status",
      });
    } catch {
      setApplications(prev);
    }
  };

  const handleToggleBot = async (id: string, bot: boolean) => {
    const prev = applications;
    setApplications((rows) => rows.map((a) => (a._id === id ? { ...a, bot } : a)));
    try {
      await toastPromise(updateApplicationsStatus([id], { bot }), {
        loading: "Updating…",
        success: bot ? "Marked as bot" : "Marked as non-bot",
        error: "Failed to update bot",
      });
    } catch {
      setApplications(prev);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this application?")) return;
    try {
      await toastPromise(deleteApplications([id]), {
        loading: "Deleting…",
        success: "Application deleted",
        error: "Failed to delete application",
      });
      setRowSelection((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      refetch();
    } catch {
      // ignore
    }
  };

  const handleBatchDelete = async (selectedIds: string[]) => {
    if (selectedIds.length === 0) return;
    if (!confirm(`Delete ${selectedIds.length} selected application(s)?`)) return;
    setBatchDeleting(true);
    try {
      await toastPromise(deleteApplications(selectedIds), {
        loading: "Deleting…",
        success: `${selectedIds.length} application(s) deleted`,
        error: "Failed to delete applications",
      });
      setRowSelection({});
      refetch();
    } catch {
      // ignore
    } finally {
      setBatchDeleting(false);
    }
  };

  const handleBatchChangeStatus = async (
    selectedIds: string[],
    status: (typeof APPLICATION_STATUSES)[number],
  ) => {
    if (selectedIds.length === 0) return;
    const idSet = new Set(selectedIds);
    const prev = applications;
    setApplications((rows) =>
      rows.map((a) => (idSet.has(a._id) ? { ...a, status } : a)),
    );
    setBatchUpdating(true);
    try {
      await toastPromise(updateApplicationsStatus(selectedIds, { status }), {
        loading: "Updating…",
        success: "Status updated",
        error: "Failed to update status",
      });
    } catch {
      setApplications(prev);
    } finally {
      setBatchUpdating(false);
    }
  };

  const handleBatchChangeBot = async (selectedIds: string[], bot: boolean) => {
    if (selectedIds.length === 0) return;
    const idSet = new Set(selectedIds);
    const prev = applications;
    setApplications((rows) =>
      rows.map((a) => (idSet.has(a._id) ? { ...a, bot } : a)),
    );
    setBatchUpdating(true);
    try {
      await toastPromise(updateApplicationsStatus(selectedIds, { bot }), {
        loading: "Updating…",
        success: bot ? "Marked as bot" : "Marked as non-bot",
        error: "Failed to update bot",
      });
    } catch {
      setApplications(prev);
    } finally {
      setBatchUpdating(false);
    }
  };

  const onColumnFiltersChange = useCallback(
    (updater: Updater<ColumnFiltersState>) => {
      userFilterChangeRef.current = true;
      setColumnFilters((prev) =>
        typeof updater === "function" ? updater(prev) : updater
      );
    },
    []
  );

  const hasListFilters =
    Boolean(searchParam.trim()) ||
    profileFilterValues.length > 0 ||
    statusFilterValues.length > 0 ||
    botFilter !== undefined ||
    Boolean(dateRangeFilter.createdFrom || dateRangeFilter.createdTo);

  const columns = useMemo<ColumnDef<Application>[]>(() => {
    const cols: ColumnDef<Application>[] = [
      {
        id: "select",
        size: 36,
        minSize: 36,
        maxSize: 36,
        enableResizing: false,
        meta: { className: "px-2" },
        header: ({ table }) => (
          <Checkbox
            checked={table.getIsAllPageRowsSelected()}
            onCheckedChange={(checked) =>
              table.toggleAllPageRowsSelected(checked === true)
            }
            aria-label="Select all on page"
            onClick={(e) => e.stopPropagation()}
          />
        ),
        cell: ({ row }) => (
          <Checkbox
            checked={row.getIsSelected()}
            onCheckedChange={(checked) => row.toggleSelected(checked === true)}
            aria-label={`Select ${row.original.associatedJob?.company ?? "application"}`}
            onClick={(e) => e.stopPropagation()}
          />
        ),
        enableSorting: false,
        enableHiding: false,
        enableColumnFilter: false,
      },
      {
        id: "company",
        accessorFn: (row) => row.associatedJob?.company ?? "—",
        meta: { label: "Company", widthRatio: 1.3 },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Company" />
        ),
        cell: ({ row }) => {
          const company = row.original.associatedJob?.company ?? "—";
          return (
            <span className="block truncate text-foreground" title={company}>
              {company}
            </span>
          );
        },
      },
      {
        id: "jobTitle",
        meta: { label: "Job title", widthRatio: 2 },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Job title" />
        ),
        cell: ({ row }) => (
          <JobTitleLink
            title={row.original.associatedJob?.title}
            link={row.original.associatedJob?.link}
            onLinkClick={(e) => e.stopPropagation()}
          />
        ),
      },
      {
        id: "profile",
        accessorFn: (row) =>
          profileMap[row.associatedProfile] ?? row.associatedProfile,
        meta: {
          label: "Profile",
          widthRatio: 1,
          variant: "multiSelect",
          options: profileOptions,
        },
        enableColumnFilter: true,
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Profile" />
        ),
        cell: ({ row }) => (
          <ProfileNameLink
            profileId={row.original.associatedProfile}
            label={
              profileMap[row.original.associatedProfile] ??
              row.original.associatedProfile
            }
            detailLink={profileDetailLinks[row.original.associatedProfile]}
            color={profileColors[row.original.associatedProfile]}
            className="text-muted-foreground truncate"
            onLinkClick={(e) => e.stopPropagation()}
          />
        ),
      },
      {
        id: "status",
        accessorKey: "status",
        meta: {
          label: "Status",
          widthRatio: 0.7,
          variant: "multiSelect",
          options: statusOptions,
        },
        enableColumnFilter: true,
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Status" />
        ),
        cell: ({ row }) => (
          <Badge className={applicationStatusBadgeClass(row.original.status)}>
            {APPLICATION_STATUS_LABELS[
              row.original.status as keyof typeof APPLICATION_STATUS_LABELS
            ] ?? row.original.status}
          </Badge>
        ),
      },
    ];

    if (isAdmin) {
      cols.push({
        id: "bot",
        accessorKey: "bot",
        meta: {
          label: "Bot",
          widthRatio: 0.5,
          variant: "multiSelect",
          options: botOptions,
        },
        enableColumnFilter: true,
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Bot" />
        ),
        cell: ({ row }) =>
          row.original.bot ? <Badge variant="secondary">bot</Badge> : null,
      });
    }

    cols.push(
      {
        id: "createdAt",
        accessorKey: "createdAt",
        meta: {
          label: "Created",
          widthRatio: 1,
          variant: "dateRange",
          truncate: false,
        },
        enableColumnFilter: true,
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Created" />
        ),
        cell: ({ row }) => <ApplicationDateTime value={row.original.createdAt} />,
      },
      {
        id: "appliedAt",
        accessorKey: "appliedAt",
        meta: {
          label: "Applied",
          widthRatio: 1,
          truncate: false,
        },
        enableColumnFilter: false,
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Applied" />
        ),
        cell: ({ row }) => <ApplicationDateTime value={row.original.appliedAt} />,
      },
      {
        id: "actions",
        size: 44,
        minSize: 44,
        maxSize: 44,
        enableResizing: false,
        meta: { label: "Actions", className: "px-1" },
        enableHiding: false,
        enableColumnFilter: false,
        header: () => <span className="sr-only">Actions</span>,
        cell: ({ row }) => (
          <div onClick={(e) => e.stopPropagation()}>
            <DropdownMenu>
              <DropdownMenuTrigger
                className="flex size-8 items-center justify-center rounded-md hover:bg-accent focus:outline-none focus:ring-1 focus:ring-ring"
                aria-label="Open actions menu"
              >
                <MoreVertical className="size-4 text-muted-foreground" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem
                  onClick={() => router.push(`/applications/${row.original._id}`)}
                >
                  <Eye />
                  View
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => router.push(`/applications/${row.original._id}/edit`)}
                >
                  <Pencil />
                  Edit
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={Boolean(row.original.schedulingInterviewId)}
                  onClick={() => handleScheduleInterview(row.original._id)}
                >
                  <CalendarPlus />
                  Schedule
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() =>
                    router.push(`/interviews?tasks=1&new=1&applicationId=${row.original._id}`)
                  }
                >
                  <ListTodo />
                  Create task
                </DropdownMenuItem>
                {row.original.schedulingInterviewId ? (
                  <DropdownMenuItem
                    onClick={() =>
                      router.push(
                        `/interviews/${interviewDetailSlug(row.original._id, row.original.schedulingInterviewId!)}`
                      )
                    }
                  >
                    <ListOrdered />
                    Queue
                  </DropdownMenuItem>
                ) : null}

                <DropdownMenuSeparator />

                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <CircleDot />
                    Status
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="w-44">
                    <DropdownMenuRadioGroup
                      value={row.original.status}
                      onValueChange={(status) =>
                        void handleChangeStatus(row.original._id, status)
                      }
                    >
                      {APPLICATION_STATUSES.map((s) => (
                        <DropdownMenuRadioItem key={s} value={s}>
                          {APPLICATION_STATUS_LABELS[s]}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>

                {isAdmin ? (
                  <DropdownMenuCheckboxItem
                    checked={row.original.bot}
                    closeOnClick={false}
                    onCheckedChange={(checked) =>
                      void handleToggleBot(row.original._id, checked === true)
                    }
                  >
                    <Bot />
                    Bot
                  </DropdownMenuCheckboxItem>
                ) : null}

                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => handleDelete(row.original._id)}
                >
                  <Trash2 />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ),
      }
    );

    return cols;
  }, [isAdmin, profileMap, profileDetailLinks, profileColors, profileOptions, statusOptions, botOptions, router]);

  const onPaginationChange = useCallback(
    (updater: Updater<PaginationState>) => {
      const current = { pageIndex: page - 1, pageSize };
      const next = typeof updater === "function" ? updater(current) : updater;
      if (next.pageSize !== pageSize) {
        updateUrl({
          limit: next.pageSize === DEFAULT_PAGE_SIZE ? null : String(next.pageSize),
          page: null,
        });
      } else if (next.pageIndex !== page - 1) {
        const nextPage = next.pageIndex + 1;
        updateUrl({ page: nextPage <= 1 ? null : String(nextPage) });
      }
    },
    [page, pageSize, updateUrl]
  );

  const table = useReactTable({
    data: applications,
    columns,
    pageCount: Math.ceil(total / pageSize) || 1,
    state: {
      pagination: { pageIndex: page - 1, pageSize },
      rowSelection,
      columnFilters,
      columnVisibility,
    },
    onPaginationChange,
    onRowSelectionChange: setRowSelection,
    onColumnFiltersChange,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row._id,
    manualPagination: true,
    manualFiltering: true,
    enableRowSelection: true,
  });

  const showTable = !initialFetchDone || total > 0 || hasListFilters || loading;

  return (
    <div className="mx-auto flex max-h-full min-h-0 w-full max-w-7xl flex-col overflow-hidden px-4 py-4">
      <div className="mb-4 flex shrink-0 flex-wrap items-center justify-end gap-3">
        <Button render={<Link href="/applications/new" />}>Create application manually</Button>
      </div>

      {showTable ? (
        <DataTable
          table={table}
          fillHeight
          loading={loading && applications.length === 0}
          pageSizeOptions={PAGE_SIZES}
          emptyMessage={
            hasListFilters
              ? "No applications match your filters."
              : "No applications yet."
          }
          actionBar={
            <ApplicationsTableActionBar
              table={table}
              onDelete={handleBatchDelete}
              onChangeStatus={handleBatchChangeStatus}
              onChangeBot={isAdmin ? handleBatchChangeBot : undefined}
              deleting={batchDeleting}
              updating={batchUpdating}
            />
          }
        >
          <div className="flex flex-col gap-2 p-1 pb-0 sm:flex-row sm:items-center">
            <Input
              type="search"
              placeholder="Company, title, or link…"
              value={searchQuery}
              onChange={(e) => {
                const next = e.target.value;
                setSearchQuery(next);
                // Native clear (×) empties the field without Enter
                if (next === "") commitSearchQuery("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitSearchQuery(e.currentTarget.value);
                }
              }}
              className="h-8 max-w-sm"
            />
            <DataTableToolbar table={table} className="flex-1 p-0" />
          </div>
        </DataTable>
      ) : (
        <Card className="overflow-hidden py-0">
          <p className="p-8 text-center text-muted-foreground">No applications yet.</p>
        </Card>
      )}
    </div>
  );
}

export default function ApplicationsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-8">
          <p className="text-muted-foreground">Loading...</p>
        </div>
      }
    >
      <ApplicationsPageContent />
    </Suspense>
  );
}
