"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { JobTitleLink } from "@/components/JobTitleLink";
import { ProfileNameLink } from "@/components/ProfileNameLink";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { ScheduleTableActionBar } from "@/components/ScheduleTableActionBar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Badge } from "@/components/ui/badge";
import { format } from "date-fns";
import {
  SCHEDULE_QUEUE_LABELS,
  SCHEDULE_QUEUE_MODES,
  type ScheduleQueueMode,
} from "@/types";
import { interviewDetailSlug } from "@/lib/interviewSlug";
import {
  deleteInterview as deleteInterviewApi,
  loadInterviews,
  loadProfileOptions,
  updateInterview,
} from "@/lib/graphql/api";
import {
  type ColumnDef,
  type ColumnFiltersState,
  getCoreRowModel,
  getFilteredRowModel,
  type RowSelectionState,
  type VisibilityState,
  useReactTable,
} from "@tanstack/react-table";
import { CalendarCheck, MoreVertical, Trash2 } from "lucide-react";

interface ScheduleRow {
  _id: string;
  associatedApplication: string;
  associatedProfile: string;
  associatedJob: { company: string; title: string; link: string } | null;
  scheduleQueueMode?: ScheduleQueueMode | null;
  applicationCreatedAt: string;
  updatedAt: string;
}

function multiSelectFilterFn<T>(
  row: { getValue: (id: string) => unknown; original: T },
  columnId: string,
  filterValue: unknown,
  getValue: (row: T) => string
): boolean {
  if (!Array.isArray(filterValue) || filterValue.length === 0) return true;
  return filterValue.includes(getValue(row.original));
}

function dateRangeFilterFn(
  row: { original: ScheduleRow },
  _columnId: string,
  filterValue: unknown
): boolean {
  if (!Array.isArray(filterValue) || (filterValue[0] == null && filterValue[1] == null)) {
    return true;
  }
  const raw = row.original.applicationCreatedAt;
  if (!raw) return false;
  const time = new Date(raw).getTime();
  if (Number.isNaN(time)) return false;
  const from =
    filterValue[0] != null && filterValue[0] !== ""
      ? Number(filterValue[0])
      : undefined;
  const to =
    filterValue[1] != null && filterValue[1] !== ""
      ? Number(filterValue[1])
      : undefined;
  if (from !== undefined && !Number.isNaN(from) && time < from) return false;
  if (to !== undefined && !Number.isNaN(to)) {
    const end = new Date(to);
    end.setHours(23, 59, 59, 999);
    if (time > end.getTime()) return false;
  }
  return true;
}

export default function SchedulePage() {
  const router = useRouter();
  const [rows, setRows] = useState<ScheduleRow[]>([]);
  const [profiles, setProfiles] = useState<
    { _id: string; detailLink?: string; profileName: string; color?: string }[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [globalFilter, setGlobalFilter] = useState("");
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [batchDeleting, setBatchDeleting] = useState(false);

  const load = useCallback((opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    loadInterviews({ scheduleOnly: true, pageSize: 100, page: 1 })
      .then((data) => {
        setRows((data.interviews ?? []) as unknown as ScheduleRow[]);
      })
      .catch(() => setRows([]))
      .finally(() => {
        if (!opts?.silent) setLoading(false);
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    loadProfileOptions().then(setProfiles).catch(() => {});
  }, []);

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

  const queueModeOptions = useMemo(
    () =>
      SCHEDULE_QUEUE_MODES.map((mode) => ({
        label: SCHEDULE_QUEUE_LABELS[mode],
        value: mode,
      })),
    []
  );

  const setQueueMode = async (row: ScheduleRow, mode: ScheduleQueueMode) => {
    const slug = interviewDetailSlug(row.associatedApplication, row._id);
    try {
      await updateInterview({ slug, scheduleQueueMode: mode });
      load({ silent: true });
    } catch {
      // ignore
    }
  };

  const deleteInterview = async (row: ScheduleRow) => {
    if (!confirm("Delete this interview? The application will stay; only this interview row is removed.")) {
      return;
    }
    const slug = interviewDetailSlug(row.associatedApplication, row._id);
    try {
      await deleteInterviewApi(slug);
      setRowSelection((prev) => {
        const next = { ...prev };
        delete next[row._id];
        return next;
      });
      load({ silent: true });
    } catch {
      // ignore
    }
  };

  const handleBatchDelete = async (selected: ScheduleRow[]) => {
    if (selected.length === 0) return;
    if (
      !confirm(
        `Delete ${selected.length} selected interview(s)? The applications will stay; only these interview rows are removed.`
      )
    ) {
      return;
    }
    setBatchDeleting(true);
    for (const row of selected) {
      const slug = interviewDetailSlug(row.associatedApplication, row._id);
      await deleteInterviewApi(slug).catch(() => {});
    }
    setRowSelection({});
    setBatchDeleting(false);
    load({ silent: true });
  };

  const columns = useMemo<ColumnDef<ScheduleRow>[]>(
    () => [
      {
        id: "select",
        size: 36,
        minSize: 36,
        maxSize: 36,
        enableResizing: false,
        meta: { className: "px-2", fitContent: false },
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
            aria-label={`Select ${row.original.associatedJob?.company ?? "interview"}`}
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
        meta: { label: "Company", widthRatio: 1 },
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
        filterFn: (row, columnId, filterValue) =>
          multiSelectFilterFn(
            row,
            columnId,
            filterValue,
            (original) => original.associatedProfile
          ),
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
          />
        ),
      },
      {
        id: "queueMode",
        accessorFn: (row) => row.scheduleQueueMode ?? "todo",
        meta: {
          label: "TODO / Waiting",
          widthRatio: 1,
          variant: "multiSelect",
          options: queueModeOptions,
        },
        enableColumnFilter: true,
        filterFn: (row, columnId, filterValue) =>
          multiSelectFilterFn(
            row,
            columnId,
            filterValue,
            (original) => original.scheduleQueueMode ?? "todo"
          ),
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="TODO / Waiting" />
        ),
        cell: ({ row }) => {
          const mode = row.original.scheduleQueueMode ?? "todo";
          return (
            <Badge variant={mode === "todo" ? "default" : "secondary"}>
              {SCHEDULE_QUEUE_LABELS[mode]}
            </Badge>
          );
        },
      },
      {
        id: "appliedAt",
        accessorKey: "applicationCreatedAt",
        meta: {
          label: "Applied at",
          widthRatio: 1,
          variant: "dateRange",
        },
        enableColumnFilter: true,
        filterFn: dateRangeFilterFn,
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Applied at" />
        ),
        cell: ({ row }) => {
          const label = row.original.applicationCreatedAt
            ? format(new Date(row.original.applicationCreatedAt), "MMM d, yyyy HH:mm")
            : "—";
          return (
            <span className="block truncate text-muted-foreground" title={label}>
              {label}
            </span>
          );
        },
      },
      {
        id: "updated",
        accessorKey: "updatedAt",
        meta: { label: "Updated", widthRatio: 1 },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Updated" />
        ),
        cell: ({ row }) => {
          const label = row.original.updatedAt
            ? format(new Date(row.original.updatedAt), "MMM d, yyyy")
            : "—";
          return (
            <span className="block truncate text-muted-foreground" title={label}>
              {label}
            </span>
          );
        },
      },
      {
        id: "actions",
        size: 44,
        minSize: 44,
        maxSize: 44,
        enableResizing: false,
        meta: { label: "Actions", className: "px-1", fitContent: false },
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
                  onClick={() =>
                    router.push(
                      `/interviews/${interviewDetailSlug(row.original.associatedApplication, row.original._id)}`
                    )
                  }
                >
                  <CalendarCheck />
                  Confirm
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>TODO / Waiting</DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="w-40">
                    <DropdownMenuRadioGroup
                      value={row.original.scheduleQueueMode ?? "todo"}
                      onValueChange={(value) =>
                        void setQueueMode(
                          row.original,
                          value as ScheduleQueueMode,
                        )
                      }
                    >
                      {SCHEDULE_QUEUE_MODES.map((mode) => (
                        <DropdownMenuRadioItem key={mode} value={mode}>
                          {SCHEDULE_QUEUE_LABELS[mode]}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => deleteInterview(row.original)}
                >
                  <Trash2 />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ),
      },
    ],
    [profileMap, profileDetailLinks, profileColors, profileOptions, queueModeOptions, router]
  );

  const table = useReactTable({
    data: rows,
    columns,
    state: {
      globalFilter,
      columnFilters,
      columnVisibility,
      rowSelection,
    },
    onGlobalFilterChange: setGlobalFilter,
    onColumnFiltersChange: setColumnFilters,
    onColumnVisibilityChange: setColumnVisibility,
    onRowSelectionChange: setRowSelection,
    enableRowSelection: true,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getRowId: (row) => row._id,
    globalFilterFn: (row, _columnId, filterValue) => {
      const q = String(filterValue ?? "").trim().toLowerCase();
      if (!q) return true;
      const job = row.original.associatedJob;
      return (
        (job?.company ?? "").toLowerCase().includes(q) ||
        (job?.title ?? "").toLowerCase().includes(q)
      );
    },
  });

  const hasFilters =
    Boolean(globalFilter.trim()) || columnFilters.length > 0;
  const filteredCount = table.getFilteredRowModel().rows.length;

  return (
    <div className="mx-auto flex max-h-[calc(100dvh-3.5rem)] max-w-7xl flex-col overflow-hidden px-4 py-4">
      <Card className="mb-4 shrink-0">
        <CardContent>
          <p className="text-sm text-muted-foreground">
            New interviews waiting for a slot, and new rows created when you{" "}
            <span className="font-medium text-foreground">Reschedule</span> a scheduled interview (the
            old row stays as a record).
            Toggle <span className="font-medium text-foreground">TODO</span> when you need to act, or{" "}
            <span className="font-medium text-foreground">Waiting</span> when you&apos;re waiting on
            them (via the row menu). Use <span className="font-medium">Confirm</span> to open the interview page and set date &amp; time
            (then it lists under{" "}
            <Button variant="link" size="sm" className="h-auto p-0" render={<Link href="/interviews" />}>
              Interviews
            </Button>
            ).
          </p>
        </CardContent>
      </Card>

      {loading || rows.length > 0 || hasFilters ? (
        <DataTable
          table={table}
          fillHeight
          loading={loading && rows.length === 0}
          showPagination={false}
          emptyMessage={
            hasFilters
              ? "No scheduling rows match your filters."
              : "Nothing in scheduling. Use Schedule on Applications, start a new interview round, or reschedule from the Interviews list or interview page."
          }
          actionBar={
            <ScheduleTableActionBar
              table={table}
              onDelete={handleBatchDelete}
              deleting={batchDeleting}
            />
          }
        >
          <div className="flex flex-col gap-2 p-1 sm:flex-row sm:items-center">
            <Input
              type="search"
              placeholder="Company or job title…"
              value={globalFilter}
              onChange={(e) => setGlobalFilter(e.target.value)}
              className="h-8 max-w-sm"
            />
            <DataTableToolbar table={table} className="flex-1 p-0" />
          </div>
        </DataTable>
      ) : (
        <Card className="overflow-hidden py-0">
          <p className="p-8 text-center text-muted-foreground">
            Nothing in scheduling. Use Schedule on Applications, start a new interview round, or
            reschedule from the Interviews list or interview page.
          </p>
        </Card>
      )}

      {!loading && rows.length > 0 && hasFilters ? (
        <p className="mt-2 shrink-0 text-sm text-muted-foreground">
          Showing {filteredCount} of {rows.length} row(s)
        </p>
      ) : null}
    </div>
  );
}
