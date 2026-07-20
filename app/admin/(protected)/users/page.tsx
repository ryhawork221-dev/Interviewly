"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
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
import { useSession } from "next-auth/react";
import { MoreVertical, Trash2 } from "lucide-react";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { ScheduleTableActionBar } from "@/components/ScheduleTableActionBar";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createUser,
  deleteUser,
  loadInterviewerOptions,
  loadProfileOptions,
  loadTemplateOptions,
  loadUsers,
  updateUser,
} from "@/lib/graphql/api";
import { profileBadgeStyle, resolveProfileColor } from "@/lib/profileTimelineColor";

interface User {
  _id: string;
  email: string;
  banned: boolean;
  isAdmin: boolean;
  accessibleProfiles: string[];
  accessibleTemplates: string[];
  accessibleInterviewers: string[];
  createdAt: string;
  updatedAt: string;
}

interface Profile {
  _id: string;
  profileName: string;
  color?: string;
}

interface Template {
  _id: string;
  name?: string;
}

interface Interviewer {
  _id: string;
  name: string;
}

const BOOL_FILTER_OPTIONS = [
  { label: "Yes", value: "true" },
  { label: "No", value: "false" },
];

function normalizeUser(raw: Record<string, unknown>): User {
  const idArr = (v: unknown) =>
    Array.isArray(v) ? v.map((x) => String(x)) : [];
  const dateStr = (v: unknown) =>
    v instanceof Date ? v.toISOString() : typeof v === "string" ? v : "";
  return {
    _id: String(raw._id),
    email: String(raw.email ?? ""),
    banned: Boolean(raw.banned),
    isAdmin: Boolean(raw.isAdmin),
    accessibleProfiles: idArr(raw.accessibleProfiles),
    accessibleTemplates: idArr(raw.accessibleTemplates),
    accessibleInterviewers: idArr(raw.accessibleInterviewers),
    createdAt: dateStr(raw.createdAt),
    updatedAt: dateStr(raw.updatedAt),
  };
}

function booleanMultiSelectFilter(
  rowValue: boolean,
  filterValue: unknown,
): boolean {
  if (!Array.isArray(filterValue) || filterValue.length === 0) return true;
  const selected = filterValue.map(String);
  const key = rowValue ? "true" : "false";
  return selected.includes(key);
}

function idsMultiSelectFilter(
  rowIds: string[],
  filterValue: unknown,
): boolean {
  if (!Array.isArray(filterValue) || filterValue.length === 0) return true;
  const selected = filterValue.map(String);
  return selected.some((id) => rowIds.includes(id));
}

function dateRangeFilterFn(
  rowDate: string | undefined,
  filterValue: unknown,
): boolean {
  if (!Array.isArray(filterValue) || (filterValue[0] == null && filterValue[1] == null)) {
    return true;
  }
  if (!rowDate) return false;
  const time = new Date(rowDate).getTime();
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

type ResourceOption = { id: string; label: string; color?: string | null };

function hasAllAccess(selectedIds: string[], options: ResourceOption[]) {
  return (
    options.length > 0 && options.every((option) => selectedIds.includes(option.id))
  );
}

function ResourceAccessBadges({
  selectedIds,
  options,
  showAllBadge = false,
  colored = false,
}: {
  selectedIds: string[];
  options: ResourceOption[];
  showAllBadge?: boolean;
  /** When true, badges use each option's profile color. */
  colored?: boolean;
}) {
  if (showAllBadge && hasAllAccess(selectedIds, options)) {
    return <Badge variant="secondary">all</Badge>;
  }

  const items = selectedIds
    .map((id) => {
      const option = options.find((o) => o.id === id);
      return {
        id,
        label: option?.label ?? id,
        color: option?.color,
      };
    })
    .filter((item) => item.label);

  if (items.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-wrap gap-1">
      {items.map((item) => (
        <Badge
          key={item.id}
          variant="outline"
          style={
            colored
              ? profileBadgeStyle(resolveProfileColor(item.id, item.color))
              : undefined
          }
          className="h-auto max-w-full overflow-visible whitespace-normal border text-left leading-snug"
        >
          {item.label}
        </Badge>
      ))}
    </div>
  );
}

function toggleId(ids: string[], id: string, checked: boolean) {
  if (checked) return ids.includes(id) ? ids : [...ids, id];
  return ids.filter((x) => x !== id);
}

function UserRowActionsMenu({
  user,
  myUserId,
  profileOptions,
  templateOptions,
  interviewerOptions,
  saving,
  deleting,
  onToggleAccess,
  onUpdateFlags,
  onDelete,
}: {
  user: User;
  myUserId?: string;
  profileOptions: ResourceOption[];
  templateOptions: ResourceOption[];
  interviewerOptions: ResourceOption[];
  saving: boolean;
  deleting: boolean;
  onToggleAccess: (
    field: "accessibleProfiles" | "accessibleTemplates" | "accessibleInterviewers",
    optionId: string,
    checked: boolean,
  ) => void;
  onUpdateFlags: (updates: Partial<Pick<User, "banned" | "isAdmin">>) => void;
  onDelete: () => void;
}) {
  const isSelf = user._id === myUserId;
  const busy = saving || deleting;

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
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Profiles</DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="max-h-64 w-56 overflow-y-auto">
              {profileOptions.length === 0 ? (
                <div className="px-2 py-1.5 text-xs text-muted-foreground">No profiles</div>
              ) : (
                profileOptions.map((option) => {
                  const checked = user.accessibleProfiles.includes(option.id);
                  return (
                    <DropdownMenuCheckboxItem
                      key={option.id}
                      checked={checked}
                      closeOnClick={false}
                      disabled={busy}
                      onCheckedChange={(next) =>
                        onToggleAccess("accessibleProfiles", option.id, next === true)
                      }
                    >
                      <span className="truncate">{option.label}</span>
                    </DropdownMenuCheckboxItem>
                  );
                })
              )}
            </DropdownMenuSubContent>
          </DropdownMenuSub>

          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Templates</DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="max-h-64 w-56 overflow-y-auto">
              {templateOptions.length === 0 ? (
                <div className="px-2 py-1.5 text-xs text-muted-foreground">No templates</div>
              ) : (
                templateOptions.map((option) => {
                  const checked = user.accessibleTemplates.includes(option.id);
                  return (
                    <DropdownMenuCheckboxItem
                      key={option.id}
                      checked={checked}
                      closeOnClick={false}
                      disabled={busy}
                      onCheckedChange={(next) =>
                        onToggleAccess("accessibleTemplates", option.id, next === true)
                      }
                    >
                      <span className="truncate">{option.label}</span>
                    </DropdownMenuCheckboxItem>
                  );
                })
              )}
            </DropdownMenuSubContent>
          </DropdownMenuSub>

          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Interviewers</DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="max-h-64 w-56 overflow-y-auto">
              {interviewerOptions.length === 0 ? (
                <div className="px-2 py-1.5 text-xs text-muted-foreground">No interviewers</div>
              ) : (
                interviewerOptions.map((option) => {
                  const checked = user.accessibleInterviewers.includes(option.id);
                  return (
                    <DropdownMenuCheckboxItem
                      key={option.id}
                      checked={checked}
                      closeOnClick={false}
                      disabled={busy}
                      onCheckedChange={(next) =>
                        onToggleAccess(
                          "accessibleInterviewers",
                          option.id,
                          next === true,
                        )
                      }
                    >
                      <span className="truncate">{option.label}</span>
                    </DropdownMenuCheckboxItem>
                  );
                })
              )}
            </DropdownMenuSubContent>
          </DropdownMenuSub>

          <DropdownMenuSeparator />

          <DropdownMenuSub>
            <DropdownMenuSubTrigger>More</DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-44">
              <DropdownMenuCheckboxItem
                checked={user.banned}
                closeOnClick={false}
                disabled={busy}
                onCheckedChange={(next) => onUpdateFlags({ banned: next === true })}
              >
                Banned
              </DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem
                checked={user.isAdmin}
                closeOnClick={false}
                disabled={busy}
                onCheckedChange={(next) => onUpdateFlags({ isAdmin: next === true })}
              >
                Admin
              </DropdownMenuCheckboxItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>

          {!isSelf ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                disabled={busy}
                onClick={onDelete}
              >
                <Trash2 />
                {deleting ? "Deleting…" : "Delete"}
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export default function UserManagementPage() {
  const { data: session } = useSession();
  const myUserId = (session?.user as { id?: string } | undefined)?.id;

  const [users, setUsers] = useState<User[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [interviewers, setInterviewers] = useState<Interviewer[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [batchDeleting, setBatchDeleting] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [addEmail, setAddEmail] = useState("");
  const [addPassword, setAddPassword] = useState("");
  const [addBanned, setAddBanned] = useState(true);
  const [addIsAdmin, setAddIsAdmin] = useState(false);
  const [addSubmitting, setAddSubmitting] = useState(false);
  const [addError, setAddError] = useState("");

  const [globalFilter, setGlobalFilter] = useState("");
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});

  const resetCreateForm = useCallback(() => {
    setAddEmail("");
    setAddPassword("");
    setAddBanned(true);
    setAddIsAdmin(false);
    setAddError("");
  }, []);

  useEffect(() => {
    Promise.all([
      loadUsers(),
      loadProfileOptions(),
      loadTemplateOptions(),
      loadInterviewerOptions(),
    ])
      .then(([u, p, t, iv]) => {
        const list = Array.isArray(u) ? u : [];
        setUsers(list.map((row: Record<string, unknown>) => normalizeUser(row)));
        setProfiles((Array.isArray(p) ? p : []) as unknown as Profile[]);
        setTemplates(Array.isArray(t) ? t : []);
        setInterviewers(
          Array.isArray(iv)
            ? iv.map((row) => ({
                _id: String(row._id),
                name: String(row.name ?? "").trim() || String(row._id),
              }))
            : [],
        );
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const profileOptions = useMemo(
    () =>
      profiles.map((p) => ({
        id: String(p._id),
        label: p.profileName || String(p._id),
        color: p.color,
      })),
    [profiles],
  );

  const templateOptions = useMemo(
    () =>
      templates.map((tm) => ({
        id: String(tm._id),
        label: tm.name?.trim() ? tm.name : String(tm._id),
      })),
    [templates],
  );

  const interviewerOptions = useMemo(
    () =>
      interviewers.map((iv) => ({
        id: String(iv._id),
        label: iv.name?.trim() ? iv.name : String(iv._id),
      })),
    [interviewers],
  );

  const profileFilterOptions = useMemo(
    () => profileOptions.map((o) => ({ label: o.label, value: o.id })),
    [profileOptions],
  );

  const templateFilterOptions = useMemo(
    () => templateOptions.map((o) => ({ label: o.label, value: o.id })),
    [templateOptions],
  );

  const interviewerFilterOptions = useMemo(
    () => interviewerOptions.map((o) => ({ label: o.label, value: o.id })),
    [interviewerOptions],
  );

  const handleUpdate = useCallback(async (userId: string, updates: Partial<User>) => {
    const touchesAccessLists =
      Object.prototype.hasOwnProperty.call(updates, "accessibleProfiles") ||
      Object.prototype.hasOwnProperty.call(updates, "accessibleTemplates") ||
      Object.prototype.hasOwnProperty.call(updates, "accessibleInterviewers");

    let snapshot: User | undefined;
    if (touchesAccessLists) {
      setUsers((prev) => {
        snapshot = prev.find((u) => u._id === userId);
        return prev.map((u) => (u._id === userId ? { ...u, ...updates } : u));
      });
    } else {
      setSaving(userId);
    }

    try {
      await updateUser({ id: userId, ...updates });
      if (!touchesAccessLists) {
        setUsers((prev) => prev.map((u) => (u._id === userId ? { ...u, ...updates } : u)));
      }
    } catch {
      if (touchesAccessLists && snapshot) {
        setUsers((prev) => prev.map((u) => (u._id === userId ? snapshot! : u)));
      }
    } finally {
      if (!touchesAccessLists) setSaving(null);
    }
  }, []);

  const toggleUserAccess = useCallback(
    (
      userId: string,
      field: "accessibleProfiles" | "accessibleTemplates" | "accessibleInterviewers",
      optionId: string,
      checked: boolean,
    ) => {
      let snapshot: User | undefined;
      let nextIds: string[] = [];
      setUsers((prev) => {
        const current = prev.find((u) => u._id === userId);
        if (!current) return prev;
        snapshot = current;
        nextIds = toggleId(current[field], optionId, checked);
        return prev.map((u) =>
          u._id === userId ? { ...u, [field]: nextIds } : u,
        );
      });
      void updateUser({ id: userId, [field]: nextIds }).catch(() => {
        if (snapshot) {
          setUsers((prev) =>
            prev.map((u) => (u._id === userId ? snapshot! : u)),
          );
        }
      });
    },
    [],
  );

  const handleAddUser = async (e: FormEvent) => {
    e.preventDefault();
    setAddError("");
    setAddSubmitting(true);
    try {
      const data = await createUser({
        email: addEmail.trim(),
        password: addPassword,
        banned: addBanned,
        isAdmin: addIsAdmin,
      });
      setUsers((prev) => [normalizeUser(data), ...prev]);
      resetCreateForm();
      setCreateOpen(false);
    } catch (err) {
      setAddError(err instanceof Error ? err.message : "Failed to create user");
    } finally {
      setAddSubmitting(false);
    }
  };

  const handleDeleteUser = useCallback(
    async (user: User) => {
      if (user._id === myUserId) return;
      if (
        !confirm(
          `Delete user "${user.email}"? This permanently removes the account and cannot be undone.`,
        )
      ) {
        return;
      }
      setDeletingId(user._id);
      try {
        await deleteUser(user._id);
        setUsers((prev) => prev.filter((u) => u._id !== user._id));
        setRowSelection((prev) => {
          const next = { ...prev };
          delete next[user._id];
          return next;
        });
      } catch (err) {
        alert(err instanceof Error ? err.message : "Failed to delete user");
      } finally {
        setDeletingId(null);
      }
    },
    [myUserId],
  );

  const handleBatchDelete = useCallback(
    async (selected: User[]) => {
      const toDelete = selected.filter((u) => u._id !== myUserId);
      if (toDelete.length === 0) {
        alert("You cannot delete your own account.");
        return;
      }
      const label =
        toDelete.length === 1
          ? `"${toDelete[0]!.email}"`
          : `${toDelete.length} users`;
      if (
        !confirm(
          `Delete ${label}? This permanently removes the account(s) and cannot be undone.`,
        )
      ) {
        return;
      }
      setBatchDeleting(true);
      try {
        const results = await Promise.allSettled(
          toDelete.map((u) => deleteUser(u._id)),
        );
        const deletedIds = toDelete
          .filter((_, i) => results[i]?.status === "fulfilled")
          .map((u) => u._id);
        if (deletedIds.length > 0) {
          setUsers((prev) => prev.filter((u) => !deletedIds.includes(u._id)));
          setRowSelection({});
        }
        const failed = results.filter((r) => r.status === "rejected").length;
        if (failed > 0) {
          alert(`Failed to delete ${failed} user(s).`);
        }
      } finally {
        setBatchDeleting(false);
      }
    },
    [myUserId],
  );

  const columns = useMemo<ColumnDef<User>[]>(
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
            disabled={row.original._id === myUserId}
            onCheckedChange={(checked) => row.toggleSelected(checked === true)}
            aria-label={`Select ${row.original.email}`}
            onClick={(e) => e.stopPropagation()}
          />
        ),
      },
      {
        accessorKey: "email",
        meta: { label: "Email", widthRatio: 1.5 },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Email" />
        ),
        cell: ({ row }) => (
          <span className="block truncate font-medium" title={row.original.email}>
            {row.original.email}
          </span>
        ),
      },
      {
        id: "accessibleProfiles",
        accessorKey: "accessibleProfiles",
        enableSorting: false,
        enableColumnFilter: true,
        filterFn: (row, _columnId, filterValue) =>
          idsMultiSelectFilter(row.original.accessibleProfiles ?? [], filterValue),
        meta: {
          label: "Profiles",
          widthRatio: 1.5,
          truncate: false,
          variant: "multiSelect",
          options: profileFilterOptions,
        },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Profiles" />
        ),
        cell: ({ row }) => (
          <ResourceAccessBadges
            selectedIds={row.original.accessibleProfiles ?? []}
            options={profileOptions}
            showAllBadge
            colored
          />
        ),
      },
      {
        id: "accessibleTemplates",
        accessorKey: "accessibleTemplates",
        enableSorting: false,
        enableColumnFilter: true,
        filterFn: (row, _columnId, filterValue) =>
          idsMultiSelectFilter(row.original.accessibleTemplates ?? [], filterValue),
        meta: {
          label: "Templates",
          widthRatio: 1.5,
          truncate: false,
          variant: "multiSelect",
          options: templateFilterOptions,
        },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Templates" />
        ),
        cell: ({ row }) => (
          <ResourceAccessBadges
            selectedIds={row.original.accessibleTemplates ?? []}
            options={templateOptions}
          />
        ),
      },
      {
        id: "accessibleInterviewers",
        accessorKey: "accessibleInterviewers",
        enableSorting: false,
        enableColumnFilter: true,
        filterFn: (row, _columnId, filterValue) =>
          idsMultiSelectFilter(
            row.original.accessibleInterviewers ?? [],
            filterValue,
          ),
        meta: {
          label: "Interviewers",
          widthRatio: 1.5,
          truncate: false,
          variant: "multiSelect",
          options: interviewerFilterOptions,
        },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Interviewers" />
        ),
        cell: ({ row }) => (
          <ResourceAccessBadges
            selectedIds={row.original.accessibleInterviewers ?? []}
            options={interviewerOptions}
          />
        ),
      },
      {
        accessorKey: "banned",
        enableSorting: false,
        enableColumnFilter: true,
        filterFn: (row, _columnId, filterValue) =>
          booleanMultiSelectFilter(row.original.banned, filterValue),
        meta: {
          label: "Banned",
          variant: "multiSelect",
          options: BOOL_FILTER_OPTIONS,
          widthRatio: 0.5,
        },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Banned" />
        ),
        cell: ({ row }) =>
          row.original.banned ? (
            <Badge variant="destructive">ban</Badge>
          ) : null,
      },
      {
        accessorKey: "isAdmin",
        enableSorting: false,
        enableColumnFilter: true,
        filterFn: (row, _columnId, filterValue) =>
          booleanMultiSelectFilter(row.original.isAdmin, filterValue),
        meta: {
          label: "Admin",
          variant: "multiSelect",
          options: BOOL_FILTER_OPTIONS,
          widthRatio: 0.5,
        },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Admin" />
        ),
        cell: ({ row }) =>
          row.original.isAdmin ? <Badge variant="secondary">admin</Badge> : null,
      },
      {
        accessorKey: "createdAt",
        enableColumnFilter: true,
        filterFn: (row, _columnId, filterValue) =>
          dateRangeFilterFn(row.original.createdAt, filterValue),
        meta: {
          label: "Created",
          widthRatio: 0.8,
          variant: "dateRange",
        },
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
        enableSorting: false,
        enableHiding: false,
        enableColumnFilter: false,
        meta: { label: "Actions", className: "px-1" },
        header: () => <span className="sr-only">Actions</span>,
        cell: ({ row }) => (
          <UserRowActionsMenu
            user={row.original}
            myUserId={myUserId}
            profileOptions={profileOptions}
            templateOptions={templateOptions}
            interviewerOptions={interviewerOptions}
            saving={saving === row.original._id}
            deleting={deletingId === row.original._id}
            onToggleAccess={(field, optionId, checked) =>
              toggleUserAccess(row.original._id, field, optionId, checked)
            }
            onUpdateFlags={(updates) =>
              void handleUpdate(row.original._id, updates)
            }
            onDelete={() => void handleDeleteUser(row.original)}
          />
        ),
      },
    ],
    [
      deletingId,
      handleDeleteUser,
      handleUpdate,
      interviewerFilterOptions,
      interviewerOptions,
      myUserId,
      profileFilterOptions,
      profileOptions,
      saving,
      templateFilterOptions,
      templateOptions,
      toggleUserAccess,
    ],
  );

  const table = useReactTable({
    data: users,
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
    enableRowSelection: (row) => row.original._id !== myUserId,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getRowId: (row) => row._id,
    globalFilterFn: (row, _columnId, filterValue) => {
      const q = String(filterValue ?? "").trim().toLowerCase();
      if (!q) return true;
      return row.original.email.toLowerCase().includes(q);
    },
  });

  return (
    <div className="mx-auto flex max-h-[calc(100dvh-3.5rem)] max-w-8xl flex-col overflow-hidden px-4 py-4">
      <div className="mb-4 flex shrink-0 flex-wrap items-center justify-end gap-3">
        <Dialog
          open={createOpen}
          onOpenChange={(open) => {
            setCreateOpen(open);
            if (!open) resetCreateForm();
          }}
        >
          <DialogTrigger render={<Button type="button" />}>
            Create user
          </DialogTrigger>
          <DialogContent className="sm:max-w-md">
            <form onSubmit={handleAddUser}>
              <DialogHeader>
                <DialogTitle>Create user</DialogTitle>
                <DialogDescription>
                  Add a new account. Banned users cannot sign in until unbanned.
                </DialogDescription>
              </DialogHeader>
              <div className="flex flex-col gap-4 py-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="add-email">Email</Label>
                  <Input
                    id="add-email"
                    type="email"
                    required
                    autoComplete="off"
                    value={addEmail}
                    onChange={(e) => setAddEmail(e.target.value)}
                    placeholder="user@example.com"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="add-password">Password (min. 8 characters)</Label>
                  <Input
                    id="add-password"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={addPassword}
                    onChange={(e) => setAddPassword(e.target.value)}
                    placeholder="••••••••"
                  />
                </div>
                <div className="flex flex-col gap-3">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="add-banned"
                      checked={addBanned}
                      onCheckedChange={(checked) => setAddBanned(checked === true)}
                    />
                    <Label htmlFor="add-banned" className="font-normal">
                      Banned (cannot sign in)
                    </Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="add-admin"
                      checked={addIsAdmin}
                      onCheckedChange={(checked) => setAddIsAdmin(checked === true)}
                    />
                    <Label htmlFor="add-admin" className="font-normal">
                      Admin
                    </Label>
                  </div>
                </div>
                {addError ? (
                  <Alert variant="destructive">
                    <AlertDescription>{addError}</AlertDescription>
                  </Alert>
                ) : null}
              </div>
              <DialogFooter>
                <DialogClose render={<Button type="button" variant="outline">Cancel</Button>} />
                <Button type="submit" disabled={addSubmitting}>
                  {addSubmitting ? "Creating…" : "Create user"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <DataTable
        table={table}
        fillHeight
        loading={loading && users.length === 0}
        emptyMessage="No users yet."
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
            placeholder="Search email…"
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
