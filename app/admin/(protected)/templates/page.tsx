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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { deleteTemplate, loadTemplatesAdmin, updateTemplate } from "@/lib/graphql/api";

interface Template {
  _id: string;
  name: string;
  default?: boolean;
  createdAt: string;
  updatedAt: string;
}

const DEFAULT_FILTER_OPTIONS = [
  { label: "Yes", value: "true" },
  { label: "No", value: "false" },
];

export default function ResumeTemplateManagementPage() {
  const router = useRouter();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [globalFilter, setGlobalFilter] = useState("");
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [batchDeleting, setBatchDeleting] = useState(false);

  useEffect(() => {
    loadTemplatesAdmin()
      .then((data) => {
        setTemplates(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const handleDelete = useCallback(async (id: string) => {
    if (!confirm("Delete this template?")) return;
    setDeletingId(id);
    try {
      await deleteTemplate(id);
      setTemplates((prev) => prev.filter((t) => t._id !== id));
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

  const handleBatchDelete = useCallback(async (selected: Template[]) => {
    if (selected.length === 0) return;
    if (!confirm(`Delete ${selected.length} selected template(s)?`)) return;
    setBatchDeleting(true);
    for (const template of selected) {
      await deleteTemplate(template._id).catch(() => {});
    }
    const deletedIds = new Set(selected.map((t) => t._id));
    setTemplates((prev) => prev.filter((t) => !deletedIds.has(t._id)));
    setRowSelection({});
    setBatchDeleting(false);
  }, []);

  const handleDefaultChange = useCallback(
    async (template: Template, checked: boolean) => {
      setUpdatingId(template._id);
      try {
        await updateTemplate({ id: template._id, default: checked });
        setTemplates((prev) =>
          prev.map((t) => ({
            ...t,
            default: checked
              ? t._id === template._id
              : t._id === template._id
                ? false
                : t.default,
          })),
        );
      } catch {
        // ignore
      } finally {
        setUpdatingId(null);
      }
    },
    [],
  );

  const columns = useMemo<ColumnDef<Template>[]>(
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
            aria-label={`Select ${row.original.name || "template"}`}
            onClick={(e) => e.stopPropagation()}
          />
        ),
      },
      {
        accessorKey: "name",
        meta: { label: "Name", widthRatio: 2 },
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
        accessorKey: "default",
        enableSorting: false,
        enableColumnFilter: true,
        filterFn: (row, _columnId, filterValue) => {
          if (!Array.isArray(filterValue) || filterValue.length === 0) return true;
          const key = row.original.default ? "true" : "false";
          return filterValue.map(String).includes(key);
        },
        meta: {
          label: "Default",
          widthRatio: 0.6,
          variant: "multiSelect",
          options: DEFAULT_FILTER_OPTIONS,
        },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Default" />
        ),
        cell: ({ row }) =>
          row.original.default ? <Badge variant="secondary">default</Badge> : null,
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
        cell: ({ row }) => {
          const busy =
            deletingId === row.original._id || updatingId === row.original._id;
          return (
            <div onClick={(e) => e.stopPropagation()}>
              <DropdownMenu>
                <DropdownMenuTrigger
                  className="flex size-8 items-center justify-center rounded-md hover:bg-accent focus:outline-none focus:ring-1 focus:ring-ring"
                  aria-label="Open actions menu"
                >
                  <MoreVertical className="size-4 text-muted-foreground" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuItem
                    onClick={() =>
                      router.push(`/admin/templates/${row.original._id}`)
                    }
                  >
                    <Pencil />
                    Edit
                  </DropdownMenuItem>
                  <DropdownMenuCheckboxItem
                    checked={Boolean(row.original.default)}
                    closeOnClick={false}
                    disabled={busy}
                    onCheckedChange={(checked) =>
                      void handleDefaultChange(row.original, checked === true)
                    }
                  >
                    Default
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    disabled={busy}
                    onClick={() => void handleDelete(row.original._id)}
                  >
                    <Trash2 />
                    {deletingId === row.original._id ? "Deleting…" : "Delete"}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        },
      },
    ],
    [deletingId, handleDefaultChange, handleDelete, router, updatingId],
  );

  const table = useReactTable({
    data: templates,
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
      return row.original.name.toLowerCase().includes(q);
    },
  });

  return (
    <div className="mx-auto flex max-h-[calc(100dvh-3.5rem)] max-w-7xl flex-col overflow-hidden px-4 py-4">
      <div className="mb-4 flex shrink-0 flex-wrap items-center justify-end gap-3">
        <Button type="button" render={<Link href="/admin/templates/new" />}>
          Create new template
        </Button>
      </div>

      <DataTable
        table={table}
        fillHeight
        loading={loading && templates.length === 0}
        emptyMessage={
          globalFilter.trim() || columnFilters.length > 0
            ? "No templates match your filters."
            : "No templates yet."
        }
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
            placeholder="Search name…"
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
