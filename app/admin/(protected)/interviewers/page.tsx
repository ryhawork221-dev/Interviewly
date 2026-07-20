"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import {
  type ColumnDef,
  type ColumnFiltersState,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  type RowSelectionState,
  useReactTable,
  type VisibilityState,
} from "@tanstack/react-table";
import { MoreVertical, Pencil, Trash2 } from "lucide-react";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { ScheduleTableActionBar } from "@/components/ScheduleTableActionBar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { deleteInterviewer, loadInterviewers } from "@/lib/graphql/api";

interface InterviewerRow {
  _id: string;
  name: string;
  email: string;
  location: string;
  linkedin: string;
  phone: string;
  createdAt: string;
  updatedAt: string;
}

function interviewerSearchText(row: InterviewerRow): string {
  return [row.name, row.email, row.location, row.phone, row.linkedin]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

export default function InterviewerManagementPage() {
  const router = useRouter();
  const [rows, setRows] = useState<InterviewerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [globalFilter, setGlobalFilter] = useState("");
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [batchDeleting, setBatchDeleting] = useState(false);

  useEffect(() => {
    loadInterviewers()
      .then((data) => {
        setRows(Array.isArray(data) ? data : []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const handleDelete = useCallback(async (id: string) => {
    if (!confirm("Delete this interviewer?")) return;
    setDeletingId(id);
    try {
      await deleteInterviewer(id);
      setRows((prev) => prev.filter((p) => p._id !== id));
      setRowSelection((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    } catch {
      // ignore
    } finally {
      setDeletingId(null);
    }
  }, []);

  const handleBatchDelete = useCallback(async (selected: InterviewerRow[]) => {
    if (selected.length === 0) return;
    if (!confirm(`Delete ${selected.length} selected interviewer(s)?`)) return;
    setBatchDeleting(true);
    for (const row of selected) {
      await deleteInterviewer(row._id).catch(() => {});
    }
    const deletedIds = new Set(selected.map((r) => r._id));
    setRows((prev) => prev.filter((r) => !deletedIds.has(r._id)));
    setRowSelection({});
    setBatchDeleting(false);
  }, []);

  const columns = useMemo<ColumnDef<InterviewerRow>[]>(
    () => [
      {
        id: "select",
        size: 36,
        minSize: 36,
        maxSize: 36,
        enableResizing: false,
        enableSorting: false,
        enableHiding: false,
        enableColumnFilter: false,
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
            aria-label={`Select ${row.original.name || "interviewer"}`}
            onClick={(e) => e.stopPropagation()}
          />
        ),
      },
      {
        accessorKey: "name",
        meta: { label: "Name", widthRatio: 1.2 },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Name" />
        ),
        cell: ({ row }) => {
          const name = row.original.name?.trim() ?? "";
          if (!name) return null;
          return (
            <span className="block truncate font-medium" title={name}>
              {name}
            </span>
          );
        },
      },
      {
        accessorKey: "email",
        meta: { label: "Email", widthRatio: 1.5 },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Email" />
        ),
        cell: ({ row }) => {
          const email = row.original.email?.trim() ?? "";
          if (!email) return null;
          return (
            <span className="block truncate" title={email}>
              {email}
            </span>
          );
        },
      },
      {
        accessorKey: "location",
        meta: { label: "Location", widthRatio: 1 },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Location" />
        ),
        cell: ({ row }) => {
          const location = row.original.location?.trim() ?? "";
          if (!location) return null;
          return (
            <span className="block truncate" title={location}>
              {location}
            </span>
          );
        },
      },
      {
        accessorKey: "linkedin",
        enableSorting: false,
        enableColumnFilter: false,
        meta: { label: "LinkedIn", widthRatio: 0.6 },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="LinkedIn" />
        ),
        cell: ({ row }) =>
          row.original.linkedin ? (
            <a
              href={row.original.linkedin}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover:underline"
              onClick={(e) => e.stopPropagation()}
            >
              Link
            </a>
          ) : null,
      },
      {
        accessorKey: "phone",
        meta: { label: "Phone", widthRatio: 1 },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Phone" />
        ),
        cell: ({ row }) => {
          const phone = row.original.phone?.trim() ?? "";
          if (!phone) return null;
          return (
            <span className="block truncate" title={phone}>
              {phone}
            </span>
          );
        },
      },
      {
        accessorKey: "createdAt",
        enableColumnFilter: false,
        meta: { label: "Created", widthRatio: 0.8 },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Created" />
        ),
        cell: ({ row }) => {
          if (!row.original.createdAt) return null;
          const label = format(new Date(row.original.createdAt), "MMM d, yyyy");
          return (
            <span className="block truncate text-muted-foreground" title={label}>
              {label}
            </span>
          );
        },
      },
      {
        accessorKey: "updatedAt",
        enableColumnFilter: false,
        meta: { label: "Updated", widthRatio: 0.8 },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Updated" />
        ),
        cell: ({ row }) => {
          if (!row.original.updatedAt) return null;
          const label = format(new Date(row.original.updatedAt), "MMM d, yyyy");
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
        enableSorting: false,
        enableHiding: false,
        enableColumnFilter: false,
        meta: { label: "Actions", className: "px-1" },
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
              <DropdownMenuContent align="end" className="w-40">
                <DropdownMenuItem
                  onClick={() =>
                    router.push(`/admin/interviewers/${row.original._id}`)
                  }
                >
                  <Pencil />
                  Edit
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  disabled={deletingId === row.original._id}
                  onClick={() => void handleDelete(row.original._id)}
                >
                  <Trash2 />
                  {deletingId === row.original._id ? "Deleting…" : "Delete"}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ),
      },
    ],
    [deletingId, handleDelete, router],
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
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getRowId: (row) => row._id,
    globalFilterFn: (row, _columnId, filterValue) => {
      const q = String(filterValue ?? "").trim().toLowerCase();
      if (!q) return true;
      return interviewerSearchText(row.original).includes(q);
    },
  });

  return (
    <div className="mx-auto flex max-h-[calc(100dvh-3.5rem)] max-w-8xl flex-col overflow-hidden px-4 py-4">
      <div className="mb-4 flex shrink-0 flex-wrap items-center justify-end gap-3">
        <Button type="button" render={<Link href="/admin/interviewers/new" />}>
          Add interviewer
        </Button>
      </div>

      <DataTable
        table={table}
        fillHeight
        loading={loading && rows.length === 0}
        emptyMessage={
          globalFilter.trim()
            ? "No interviewers match your search."
            : "No interviewers yet."
        }
        onRowClick={(row) => router.push(`/admin/interviewers/${row._id}`)}
        actionBar={
          <ScheduleTableActionBar
            table={table}
            onDelete={handleBatchDelete}
            deleting={batchDeleting}
          />
        }
      >
        <div className="flex flex-col gap-2 p-1 pb-0 sm:flex-row sm:items-center">
          <Input
            type="search"
            placeholder="Search name, email, location…"
            value={globalFilter}
            onChange={(e) => setGlobalFilter(e.target.value)}
            className="h-8 max-w-sm"
          />
          <DataTableToolbar table={table} className="flex-1 p-0" />
        </div>
      </DataTable>
    </div>
  );
}
