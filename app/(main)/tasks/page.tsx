"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  type ColumnDef,
  type ColumnFiltersState,
  getCoreRowModel,
  type PaginationState,
  type Updater,
  type VisibilityState,
  useReactTable,
} from "@tanstack/react-table";
import { CircleDot, MoreVertical, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { CreateTaskDialog } from "@/components/CreateTaskDialog";
import { DeadlineCountdown } from "@/components/DeadlineCountdown";
import { TaskViewDialog } from "@/components/TaskViewDialog";
import { ProfileNameLink } from "@/components/ProfileNameLink";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { Input } from "@/components/ui/input";
import { APP_TIMEZONE } from "@/lib/appTimezone";
import { resolveAvatarUrl } from "@/lib/avatar";
import {
  deleteTask,
  loadIntervieweeOptions,
  loadProfileOptions,
  loadTasks,
  updateTask,
  type ProfileOption,
  type TaskRecord,
} from "@/lib/graphql/api";
import { toastPromise } from "@/lib/toast";
import { isAdminRole } from "@/lib/userRole";
import {
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  TASK_TYPES,
  TASK_TYPE_LABELS,
  type TaskStatus,
  type TaskType,
} from "@/types";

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

function parseCsvParam(value: string | null): string[] {
  return value?.split(",").map((item) => item.trim()).filter(Boolean) ?? [];
}

function filtersEqual(a: ColumnFiltersState, b: ColumnFiltersState): boolean {
  if (a.length !== b.length) return false;
  return a.every((filter) => {
    const other = b.find((item) => item.id === filter.id);
    if (!other) return false;
    const av = filter.value;
    const bv = other.value;
    if (Array.isArray(av) && Array.isArray(bv)) {
      return av.length === bv.length && av.every((value, index) => String(value ?? "") === String(bv[index] ?? ""));
    }
    return String(av ?? "") === String(bv ?? "");
  });
}

function getArrayFilterValue(columnFilters: ColumnFiltersState, id: string): string[] {
  const filter = columnFilters.find((item) => item.id === id);
  if (!filter?.value) return [];
  return Array.isArray(filter.value) ? filter.value.map(String) : [String(filter.value)];
}

function columnFiltersFromSearchParams(searchParams: URLSearchParams): ColumnFiltersState {
  const filters: ColumnFiltersState = [];
  const statuses = parseCsvParam(searchParams.get("status")).filter((status) =>
    TASK_STATUSES.includes(status as TaskStatus)
  );
  const types = parseCsvParam(searchParams.get("type")).filter((type) =>
    TASK_TYPES.includes(type as TaskType)
  );
  const profiles = parseCsvParam(searchParams.get("profile")).filter((id) => /^[a-fA-F0-9]{24}$/.test(id));
  const assignees = parseCsvParam(searchParams.get("who")).filter((id) => /^[a-fA-F0-9]{24}$/.test(id));
  if (statuses.length) filters.push({ id: "status", value: statuses });
  if (types.length) filters.push({ id: "type", value: types });
  if (profiles.length) filters.push({ id: "profile", value: profiles });
  if (assignees.length) filters.push({ id: "who", value: assignees });
  return filters;
}

function pad2(value: string): string {
  return value.padStart(2, "0");
}

function TimestampCell({ value, hour12 = false }: { value?: string | null; hour12?: boolean }) {
  if (!value) return <span className="text-xs text-muted-foreground">—</span>;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return <span className="text-xs text-muted-foreground">—</span>;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12,
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const hour = !hour12 && get("hour") === "24" ? "00" : pad2(get("hour"));
  const clock = `${hour}:${pad2(get("minute"))}:${pad2(get("second"))}`;
  return (
    <span className="block text-xs tabular-nums leading-tight text-muted-foreground">
      <span className="block">{`${pad2(get("month"))}/${pad2(get("day"))}/${get("year")}`}</span>
      <span className="block">{hour12 ? `${clock} ${get("dayPeriod")}` : clock}</span>
    </span>
  );
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0]![0]! + parts[1]![0]!).toUpperCase();
  return (parts[0] ?? "?").slice(0, 2).toUpperCase();
}

function taskTypeBadgeClass(type: string): string {
  switch (type) {
    case "assessment":
      return "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200";
    case "async_interview":
      return "bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-200";
    case "other":
    default:
      return "bg-muted text-muted-foreground";
  }
}

function taskStatusBadgeClass(status: string): string {
  switch (status) {
    case "submitted":
      return "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200";
    case "passed":
      return "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200";
    case "failed":
      return "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200";
    case "overdue":
      return "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200";
    case "pending":
    default:
      return "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200";
  }
}

function TasksPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: session, status: sessionStatus } = useSession();
  const isAdmin = sessionStatus === "authenticated" && isAdminRole(session?.user?.role);
  const searchParam = searchParams.get("q") ?? "";
  const page = parsePageParam(searchParams.get("page"));
  const pageSize = parseLimitParam(searchParams.get("limit"));

  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>(() =>
    columnFiltersFromSearchParams(searchParams)
  );
  const [searchQuery, setSearchQuery] = useState(searchParam);
  const [initialFetchDone, setInitialFetchDone] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);
  const [profiles, setProfiles] = useState<ProfileOption[]>([]);
  const [assignees, setAssignees] = useState<{ _id: string; name: string }[]>([]);
  const userFilterChangeRef = useRef(false);

  const updateUrl = useCallback(
    (patch: Record<string, string | null | undefined>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(patch)) {
        if (value == null || value === "") params.delete(key);
        else params.set(key, value);
      }
      const qs = params.toString();
      const next = qs ? `/tasks?${qs}` : "/tasks";
      const currentQs = searchParams.toString();
      const current = currentQs ? `/tasks?${currentQs}` : "/tasks";
      if (next === current) return;
      router.replace(next, { scroll: false });
    },
    [router, searchParams]
  );

  const syncFiltersToUrl = useCallback(
    (filters: ColumnFiltersState) => {
      const statusValues = getArrayFilterValue(filters, "status").filter((status) =>
        TASK_STATUSES.includes(status as TaskStatus)
      );
      const typeValues = getArrayFilterValue(filters, "type").filter((type) =>
        TASK_TYPES.includes(type as TaskType)
      );
      const profileValues = getArrayFilterValue(filters, "profile");
      const whoValues = getArrayFilterValue(filters, "who");
      updateUrl({
        page: null,
        q: searchQuery.trim() || null,
        status: statusValues.length ? statusValues.join(",") : null,
        type: typeValues.length ? typeValues.join(",") : null,
        profile: profileValues.length ? profileValues.join(",") : null,
        who: whoValues.length ? whoValues.join(",") : null,
      });
    },
    [searchQuery, updateUrl]
  );

  useEffect(() => {
    setSearchQuery(searchParam);
  }, [searchParam]);

  useEffect(() => {
    const next = columnFiltersFromSearchParams(searchParams);
    setColumnFilters((prev) => (filtersEqual(prev, next) ? prev : next));
  }, [searchParams]);

  useEffect(() => {
    if (!userFilterChangeRef.current) return;
    userFilterChangeRef.current = false;
    syncFiltersToUrl(columnFilters);
  }, [columnFilters, syncFiltersToUrl]);

  const statusFilterValues = useMemo(
    () =>
      getArrayFilterValue(columnFilters, "status").filter((status) =>
        TASK_STATUSES.includes(status as TaskStatus)
      ),
    [columnFilters]
  );
  const typeFilterValues = useMemo(
    () =>
      getArrayFilterValue(columnFilters, "type").filter((type) =>
        TASK_TYPES.includes(type as TaskType)
      ),
    [columnFilters]
  );
  const profileFilterValues = useMemo(
    () => getArrayFilterValue(columnFilters, "profile"),
    [columnFilters]
  );
  const whoFilterValues = useMemo(() => getArrayFilterValue(columnFilters, "who"), [columnFilters]);

  const listQuery = useMemo(
    () => ({
      page,
      pageSize,
      ...(searchParam.trim() && { search: searchParam.trim() }),
      ...(statusFilterValues.length && { statuses: statusFilterValues }),
      ...(typeFilterValues.length && { types: typeFilterValues }),
      ...(profileFilterValues.length && { profileIds: profileFilterValues }),
      ...(whoFilterValues.length && { assigneeIds: whoFilterValues }),
    }),
    [page, pageSize, searchParam, statusFilterValues, typeFilterValues, profileFilterValues, whoFilterValues]
  );

  useEffect(() => {
    setLoading(true);
    loadTasks(listQuery)
      .then((data) => {
        setTasks(data.tasks ?? []);
        setTotal(data.total ?? 0);
      })
      .catch(() => {
        setTasks([]);
        setTotal(0);
      })
      .finally(() => {
        setLoading(false);
        setInitialFetchDone(true);
      });
  }, [listQuery, refreshToken]);

  const commitSearchQuery = useCallback(
    (raw?: string) => {
      const trimmed = (raw ?? searchQuery).trim();
      if (trimmed === searchParam) return;
      updateUrl({ q: trimmed || null, page: null });
    },
    [searchQuery, searchParam, updateUrl]
  );

  const openEdit = useCallback(
    (id: string) => {
      updateUrl({ edit: id, view: null, new: null, applicationId: null });
    },
    [updateUrl]
  );

  useEffect(() => {
    if (sessionStatus === "loading" || isAdmin) return;
    if (searchParams.get("edit")) updateUrl({ edit: null });
  }, [isAdmin, searchParams, sessionStatus, updateUrl]);

  const openView = useCallback(
    (id: string) => {
      updateUrl({ view: id, edit: null, new: null, applicationId: null });
    },
    [updateUrl]
  );

  const handleDelete = useCallback((id: string) => {
    if (!confirm("Delete this task?")) return;
    toastPromise(deleteTask(id), {
      loading: "Deleting…",
      success: "Task deleted",
      error: "Failed to delete task",
    })
      .then(() => setRefreshToken((value) => value + 1))
      .catch(() => {});
  }, []);

  const handleStatus = useCallback((task: TaskRecord, status: string) => {
    if (task.status === status) return;
    const deadline = task.deadline?.trim() ?? "";
    const assigneeId = task.assigneeId?.trim() ?? "";
    const description = task.description?.trim() ?? "";
    if (!deadline || !assigneeId || !description || !task.applicationId || !task.type) {
      toast.error("This task is missing required fields. Edit it before changing status.");
      return;
    }
    toastPromise(
      updateTask(task._id, {
        applicationId: task.applicationId,
        deadline,
        type: task.type,
        assigneeId,
        description,
        status,
      }),
      {
        loading: "Updating status…",
        success: "Status updated",
        error: "Failed to update status",
      }
    )
      .then(() => setRefreshToken((value) => value + 1))
      .catch(() => {});
  }, []);

  const statusOptions = useMemo(
    () => TASK_STATUSES.map((status) => ({ label: TASK_STATUS_LABELS[status], value: status })),
    []
  );
  const typeOptions = useMemo(
    () => TASK_TYPES.map((type) => ({ label: TASK_TYPE_LABELS[type], value: type })),
    []
  );
  const profileOptions = useMemo(
    () => profiles.map((profile) => ({ label: profile.profileName || profile._id, value: profile._id })),
    [profiles]
  );
  const whoOptions = useMemo(
    () => assignees.map((person) => ({ label: person.name?.trim() || person._id, value: person._id })),
    [assignees]
  );

  useEffect(() => {
    loadProfileOptions().then(setProfiles).catch(() => setProfiles([]));
    loadIntervieweeOptions()
      .then((rows) => setAssignees(rows.map((person) => ({ _id: person._id, name: person.name }))))
      .catch(() => setAssignees([]));
  }, []);

  const columns = useMemo<ColumnDef<TaskRecord>[]>(
    () => [
      {
        id: "application",
        accessorKey: "company",
        meta: { label: "Application", widthRatio: 1.6 },
        enableColumnFilter: false,
        header: ({ column }) => <DataTableColumnHeader column={column} label="Application" />,
        cell: ({ row }) => (
          <div className="min-w-0">
            <Link
              href={`/applications/${row.original.applicationId}`}
              onClick={(event) => event.stopPropagation()}
              className="block truncate font-medium text-primary underline-offset-4 hover:underline"
              title={row.original.company || row.original.applicationId}
            >
              {row.original.company || row.original.applicationId}
            </Link>
            <p className="truncate text-xs text-muted-foreground" title={row.original.jobTitle}>
              {row.original.jobTitle || "—"}
            </p>
          </div>
        ),
      },
      {
        id: "profile",
        accessorKey: "profileName",
        meta: {
          label: "Profile",
          widthRatio: 1.1,
          variant: "multiSelect",
          options: profileOptions,
        },
        enableColumnFilter: true,
        header: ({ column }) => <DataTableColumnHeader column={column} label="Profile" />,
        cell: ({ row }) => (
          <div onClick={(event) => event.stopPropagation()}>
            <ProfileNameLink
              profileId={row.original.profileId}
              label={row.original.profileName || row.original.profileId}
              detailLink={row.original.profileDetailLink}
              color={row.original.profileColor}
            />
          </div>
        ),
      },
      {
        id: "deadline",
        accessorKey: "deadline",
        meta: { label: "Deadline", widthRatio: 1.45, truncate: false, className: "px-4" },
        enableColumnFilter: false,
        header: ({ column }) => <DataTableColumnHeader column={column} label="Deadline" />,
        cell: ({ row }) =>
          row.original.status === "pending" ? (
            <DeadlineCountdown deadline={row.original.deadline} />
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
      },
      {
        id: "type",
        accessorKey: "type",
        meta: {
          label: "Type",
          widthRatio: 0.9,
          truncate: false,
          variant: "multiSelect",
          options: typeOptions,
        },
        enableColumnFilter: true,
        header: ({ column }) => <DataTableColumnHeader column={column} label="Type" />,
        cell: ({ row }) => (
          <Badge className={taskTypeBadgeClass(row.original.type)}>
            {TASK_TYPE_LABELS[row.original.type as TaskType] ?? row.original.type}
          </Badge>
        ),
      },
      {
        id: "who",
        accessorKey: "assigneeName",
        meta: {
          label: "Assignee",
          widthRatio: 1,
          truncate: false,
          variant: "multiSelect",
          options: whoOptions,
        },
        enableColumnFilter: true,
        header: ({ column }) => <DataTableColumnHeader column={column} label="Assignee" />,
        cell: ({ row }) => {
          const name = row.original.assigneeName?.trim() || "";
          if (!name && !row.original.assigneeId) return <span className="text-muted-foreground">—</span>;
          return (
            <span className="flex min-w-0 items-center gap-2">
              <Avatar className="size-7">
                <AvatarImage src={resolveAvatarUrl(row.original.assigneeAvatar)} alt="" />
                <AvatarFallback className="text-[10px]">{initials(name || "?")}</AvatarFallback>
              </Avatar>
              <span className="truncate">{name || "Assigned"}</span>
            </span>
          );
        },
      },
      {
        id: "status",
        accessorKey: "status",
        meta: {
          label: "Status",
          widthRatio: 0.85,
          truncate: false,
          variant: "multiSelect",
          options: statusOptions,
        },
        enableColumnFilter: true,
        header: ({ column }) => <DataTableColumnHeader column={column} label="Status" />,
        cell: ({ row }) => (
          <Badge className={taskStatusBadgeClass(row.original.status)}>
            {TASK_STATUS_LABELS[row.original.status as TaskStatus] ?? row.original.status}
          </Badge>
        ),
      },
      {
        id: "createdBy",
        accessorKey: "createdByName",
        meta: { label: "Creator", widthRatio: 1, truncate: false },
        enableColumnFilter: false,
        header: ({ column }) => <DataTableColumnHeader column={column} label="Creator" />,
        cell: ({ row }) => {
          const name = row.original.createdByName?.trim() || "";
          if (!name && !row.original.createdById) return <span className="text-muted-foreground">—</span>;
          return (
            <span className="flex min-w-0 items-center gap-2">
              <Avatar className="size-7">
                <AvatarImage src={resolveAvatarUrl(row.original.createdByAvatar)} alt="" />
                <AvatarFallback className="text-[10px]">{initials(name || "?")}</AvatarFallback>
              </Avatar>
              <span className="truncate">{name || "Unknown"}</span>
            </span>
          );
        },
      },
      {
        id: "createdAt",
        accessorKey: "createdAt",
        meta: { label: "Created", widthRatio: 0.85, truncate: false },
        enableColumnFilter: false,
        header: ({ column }) => <DataTableColumnHeader column={column} label="Created" />,
        cell: ({ row }) => <TimestampCell value={row.original.createdAt} hour12 />,
      },
      {
        id: "updatedAt",
        accessorKey: "updatedAt",
        meta: { label: "Updated", widthRatio: 0.85, truncate: false },
        enableColumnFilter: false,
        header: ({ column }) => <DataTableColumnHeader column={column} label="Updated" />,
        cell: ({ row }) => <TimestampCell value={row.original.updatedAt} hour12 />,
      },
      {
        id: "submittedAt",
        accessorKey: "submittedAt",
        meta: { label: "Submitted", widthRatio: 0.85, truncate: false },
        enableColumnFilter: false,
        header: ({ column }) => <DataTableColumnHeader column={column} label="Submitted" />,
        cell: ({ row }) => <TimestampCell value={row.original.submittedAt} />,
      },
      {
        id: "passedAt",
        accessorKey: "passedAt",
        meta: { label: "Passed", widthRatio: 0.85, truncate: false },
        enableColumnFilter: false,
        header: ({ column }) => <DataTableColumnHeader column={column} label="Passed" />,
        cell: ({ row }) => <TimestampCell value={row.original.passedAt} />,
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
          <div onClick={(event) => event.stopPropagation()}>
            <DropdownMenu>
              <DropdownMenuTrigger
                className="flex size-8 items-center justify-center rounded-md hover:bg-accent focus:outline-none focus:ring-1 focus:ring-ring"
                aria-label="Open actions menu"
              >
                <MoreVertical className="size-4 text-muted-foreground" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                {isAdmin ? (
                  <DropdownMenuItem onClick={() => openEdit(row.original._id)}>
                    <Pencil />
                    Edit
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <CircleDot />
                    Status
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="w-44">
                    <DropdownMenuRadioGroup
                      value={row.original.status}
                      onValueChange={(status) => handleStatus(row.original, status)}
                    >
                      {TASK_STATUSES.map((status) => (
                        <DropdownMenuRadioItem key={status} value={status}>
                          {TASK_STATUS_LABELS[status]}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={() => handleDelete(row.original._id)}>
                  <Trash2 />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ),
      },
    ],
    [handleDelete, handleStatus, isAdmin, openEdit, profileOptions, statusOptions, typeOptions, whoOptions]
  );

  const onColumnFiltersChange = useCallback((updater: Updater<ColumnFiltersState>) => {
    userFilterChangeRef.current = true;
    setColumnFilters((prev) => (typeof updater === "function" ? updater(prev) : updater));
  }, []);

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
    data: tasks,
    columns,
    pageCount: Math.ceil(total / pageSize) || 1,
    state: {
      pagination: { pageIndex: page - 1, pageSize },
      columnFilters,
      columnVisibility,
    },
    onPaginationChange,
    onColumnFiltersChange,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row._id,
    manualPagination: true,
    manualFiltering: true,
  });

  const hasListFilters =
    Boolean(searchParam.trim()) ||
    statusFilterValues.length > 0 ||
    typeFilterValues.length > 0 ||
    profileFilterValues.length > 0 ||
    whoFilterValues.length > 0;

  return (
    <div className="mx-auto flex max-h-full min-h-0 w-full max-w-7xl flex-col overflow-hidden px-4 py-4">
      <div className="mb-4 flex shrink-0 flex-wrap items-center justify-end gap-3">
        <Button
          type="button"
          onClick={() => updateUrl({ new: "1", edit: null, view: null, applicationId: null })}
        >
          New task
        </Button>
      </div>
      <CreateTaskDialog
        open={searchParams.get("new") === "1" || (isAdmin && Boolean(searchParams.get("edit")))}
        applicationId={searchParams.get("new") === "1" ? searchParams.get("applicationId") : null}
        taskId={searchParams.get("new") === "1" ? null : searchParams.get("edit")}
        task={
          searchParams.get("new") === "1"
            ? null
            : tasks.find((row) => row._id === searchParams.get("edit")) ?? null
        }
        catalogReady={initialFetchDone}
        onOpenChange={(next) => {
          if (!next) updateUrl({ new: null, edit: null, view: null, applicationId: null });
        }}
        onCreated={() => setRefreshToken((value) => value + 1)}
      />
      <TaskViewDialog
        open={Boolean(searchParams.get("view"))}
        task={tasks.find((row) => row._id === searchParams.get("view")) ?? null}
        onOpenChange={(next) => {
          if (!next) updateUrl({ view: null });
        }}
      />
      <DataTable
        table={table}
        fillHeight
        loading={loading && tasks.length === 0}
        pageSizeOptions={PAGE_SIZES}
        emptyMessage={hasListFilters ? "No tasks match your filters." : "No tasks yet."}
        onRowClick={(row) => openView(row._id)}
      >
        <div className="flex flex-col gap-2 p-1 pb-0 sm:flex-row sm:items-center">
          <Input
            type="search"
            placeholder="Company, title, or assignee…"
            value={searchQuery}
            onChange={(event) => {
              const next = event.target.value;
              setSearchQuery(next);
              if (next === "") commitSearchQuery("");
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                commitSearchQuery(event.currentTarget.value);
              }
            }}
            className="h-8 max-w-sm"
          />
          <DataTableToolbar table={table} className="flex-1 p-0" />
        </div>
      </DataTable>
    </div>
  );
}

export default function TasksPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-8">
          <p className="text-muted-foreground">Loading...</p>
        </div>
      }
    >
      <TasksPageContent />
    </Suspense>
  );
}
