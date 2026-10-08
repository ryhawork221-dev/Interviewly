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
import { ProfileNameLink } from "@/components/ProfileNameLink";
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
import { ColorPicker } from "@/components/ui/color-picker";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { resolveProfileColor } from "@/lib/profileTimelineColor";
import { deleteProfile, loadProfilesAdmin, loadTemplateOptions, updateProfile } from "@/lib/graphql/api";

interface ProfileDetail {
  firstName?: string;
  lastName?: string;
  addressLine1?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  county?: string;
  phone?: string;
  email?: string;
  linkedin?: string | null;
  linkedinT?: string | null;
  color?: string | null;
}

interface Profile {
  _id: string;
  detailLink?: string | null;
  detail?: ProfileDetail | null;
  templateId?: string | null;
  createdAt: string;
  updatedAt: string;
}

interface TemplateOption {
  _id: string;
  name: string;
}

function profileDisplayName(detail?: ProfileDetail | null): string {
  return [detail?.firstName, detail?.lastName].filter(Boolean).join(" ").trim();
}

function profileLocation(detail?: ProfileDetail | null): string {
  return [detail?.city, detail?.state].filter((p) => p?.trim()).join(", ");
}

function profileSearchText(profile: Profile): string {
  const detail = profile.detail;
  return [
    profileDisplayName(detail),
    detail?.email,
    detail?.phone,
    detail?.city,
    detail?.state,
    detail?.linkedin,
    detail?.linkedinT,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

export default function ProfileManagementPage() {
  const router = useRouter();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [templates, setTemplates] = useState<TemplateOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [globalFilter, setGlobalFilter] = useState("");
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [batchDeleting, setBatchDeleting] = useState(false);
  const [colorSavingId, setColorSavingId] = useState<string | null>(null);
  const [templateSavingId, setTemplateSavingId] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([loadProfilesAdmin(), loadTemplateOptions()])
      .then(([data, templateList]) => {
        setProfiles(data as unknown as Profile[]);
        setTemplates(templateList);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const handleDelete = useCallback(async (id: string) => {
    if (!confirm("Delete this profile?")) return;
    setDeletingId(id);
    try {
      await deleteProfile(id);
      setProfiles((prev) => prev.filter((p) => p._id !== id));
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

  const handleBatchDelete = useCallback(async (selected: Profile[]) => {
    if (selected.length === 0) return;
    if (!confirm(`Delete ${selected.length} selected profile(s)?`)) return;
    setBatchDeleting(true);
    for (const profile of selected) {
      await deleteProfile(profile._id).catch(() => {});
    }
    const deletedIds = new Set(selected.map((p) => p._id));
    setProfiles((prev) => prev.filter((p) => !deletedIds.has(p._id)));
    setRowSelection({});
    setBatchDeleting(false);
  }, []);

  const handleColorChange = useCallback(async (profile: Profile, color: string) => {
    const nextDetail = {
      firstName: profile.detail?.firstName ?? "",
      lastName: profile.detail?.lastName ?? "",
      addressLine1: profile.detail?.addressLine1 ?? "",
      city: profile.detail?.city ?? "",
      state: profile.detail?.state ?? "",
      zipCode: profile.detail?.zipCode ?? "",
      county: profile.detail?.county ?? "",
      phone: profile.detail?.phone ?? "",
      email: profile.detail?.email ?? "",
      linkedin: profile.detail?.linkedin ?? null,
      linkedinT: profile.detail?.linkedinT ?? null,
      color,
    };
    const snapshot = profile.detail;
    setProfiles((prev) =>
      prev.map((p) =>
        p._id === profile._id ? { ...p, detail: { ...p.detail, color } } : p,
      ),
    );
    setColorSavingId(profile._id);
    try {
      await updateProfile({ id: profile._id, detail: nextDetail });
    } catch {
      setProfiles((prev) =>
        prev.map((p) =>
          p._id === profile._id ? { ...p, detail: snapshot } : p,
        ),
      );
    } finally {
      setColorSavingId(null);
    }
  }, []);

  const handleTemplateChange = useCallback(async (profile: Profile, templateId: string) => {
    const nextTemplateId = templateId || null;
    const snapshot = profile.templateId ?? null;
    setProfiles((prev) =>
      prev.map((p) => (p._id === profile._id ? { ...p, templateId: nextTemplateId } : p)),
    );
    setTemplateSavingId(profile._id);
    try {
      await updateProfile({ id: profile._id, templateId: nextTemplateId });
    } catch {
      setProfiles((prev) =>
        prev.map((p) => (p._id === profile._id ? { ...p, templateId: snapshot } : p)),
      );
    } finally {
      setTemplateSavingId(null);
    }
  }, []);

  const columns = useMemo<ColumnDef<Profile>[]>(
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
            aria-label={`Select ${profileDisplayName(row.original.detail)}`}
            onClick={(e) => e.stopPropagation()}
          />
        ),
      },
      {
        id: "name",
        accessorFn: (row) => profileDisplayName(row.detail),
        meta: { label: "Name", widthRatio: 1.5 },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Name" />
        ),
        cell: ({ row }) => (
          <ProfileNameLink
            profileId={row.original._id}
            label={profileDisplayName(row.original.detail)}
            detailLink={row.original.detailLink}
            color={row.original.detail?.color}
            className="font-medium text-foreground"
            onLinkClick={(e) => e.stopPropagation()}
          />
        ),
      },
      {
        id: "color",
        accessorFn: (row) =>
          resolveProfileColor(row._id, row.detail?.color),
        enableSorting: false,
        enableColumnFilter: false,
        meta: { label: "Color", widthRatio: 0.9, truncate: false },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Color" />
        ),
        cell: ({ row }) => (
          <div onClick={(e) => e.stopPropagation()}>
            <ColorPicker
              value={resolveProfileColor(
                row.original._id,
                row.original.detail?.color,
              )}
              disabled={colorSavingId === row.original._id}
              onChange={(color) =>
                void handleColorChange(row.original, color)
              }
              aria-label={`Color for ${profileDisplayName(row.original.detail) || "profile"}`}
            />
          </div>
        ),
      },
      {
        id: "template",
        accessorFn: (row) =>
          templates.find((template) => template._id === row.templateId)?.name ?? "",
        enableColumnFilter: false,
        meta: { label: "Template", widthRatio: 1.2, truncate: false },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Template" />
        ),
        cell: ({ row }) => {
          const current = row.original.templateId ?? "";
          const missing =
            current !== "" && !templates.some((template) => template._id === current);
          return (
            <div onClick={(e) => e.stopPropagation()}>
              <NativeSelect
                size="sm"
                className="w-full min-w-36"
                value={current}
                disabled={templateSavingId === row.original._id}
                onChange={(e) => void handleTemplateChange(row.original, e.target.value)}
                aria-label={`Template for ${profileDisplayName(row.original.detail) || "profile"}`}
              >
                <NativeSelectOption value="">Default</NativeSelectOption>
                {missing ? (
                  <NativeSelectOption value={current}>Missing template</NativeSelectOption>
                ) : null}
                {templates.map((template) => (
                  <NativeSelectOption key={template._id} value={template._id}>
                    {template.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
          );
        },
      },
      {
        id: "email",
        accessorFn: (row) => row.detail?.email?.trim() ?? "",
        meta: { label: "Email", widthRatio: 1.5 },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Email" />
        ),
        cell: ({ row }) => {
          const email = row.original.detail?.email?.trim() ?? "";
          if (!email) return null;
          return (
            <span className="block truncate" title={email}>
              {email}
            </span>
          );
        },
      },
      {
        id: "location",
        accessorFn: (row) => profileLocation(row.detail),
        meta: { label: "Location", widthRatio: 1 },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Location" />
        ),
        cell: ({ row }) => {
          const location = profileLocation(row.original.detail);
          if (!location) return null;
          return (
            <span className="block truncate" title={location}>
              {location}
            </span>
          );
        },
      },
      {
        id: "phone",
        accessorFn: (row) => row.detail?.phone?.trim() ?? "",
        meta: { label: "Phone", widthRatio: 1 },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Phone" />
        ),
        cell: ({ row }) => {
          const phone = row.original.detail?.phone?.trim() ?? "";
          if (!phone) return null;
          return (
            <span className="block truncate" title={phone}>
              {phone}
            </span>
          );
        },
      },
      {
        id: "linkedin",
        enableSorting: false,
        enableColumnFilter: false,
        meta: { label: "LinkedIn", widthRatio: 0.6 },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="LinkedIn" />
        ),
        cell: ({ row }) => {
          const linkedin = row.original.detail?.linkedin?.trim();
          return linkedin ? (
            <a
              href={linkedin}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover:underline"
              onClick={(e) => e.stopPropagation()}
            >
              Link
            </a>
          ) : null;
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
                  onClick={() => router.push(`/admin/profiles/${row.original._id}`)}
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
    [colorSavingId, deletingId, handleColorChange, handleDelete, handleTemplateChange, router, templateSavingId, templates],
  );

  const table = useReactTable({
    data: profiles,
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
      return profileSearchText(row.original).includes(q);
    },
  });

  return (
    <div className="mx-auto flex max-h-full min-h-0 w-full max-w-8xl flex-col overflow-hidden px-4 py-4">
      <div className="mb-4 flex shrink-0 flex-wrap items-center justify-end gap-3">
        <Button type="button" render={<Link href="/admin/profiles/new" />}>
          Create new profile
        </Button>
      </div>

      <DataTable
        table={table}
        fillHeight
        loading={loading && profiles.length === 0}
        emptyMessage={
          globalFilter.trim()
            ? "No profiles match your search."
            : "No profiles yet."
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
