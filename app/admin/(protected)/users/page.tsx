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
import { signOut, useSession } from "next-auth/react";
import { KeyRound, MoreVertical, Pencil, Trash2 } from "lucide-react";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { ScheduleTableActionBar } from "@/components/ScheduleTableActionBar";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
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
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { resolveAvatarUrl } from "@/lib/avatar";
import {
  createUser,
  deleteUser,
  loadProfileOptions,
  loadTemplateOptions,
  loadUsers,
  resetUserPassword,
  updateUser,
} from "@/lib/graphql/api";
import { profileBadgeStyle, resolveProfileColor } from "@/lib/profileTimelineColor";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  USER_ROLE_LABELS,
  USER_ROLES,
  isBidderRole,
  normalizeUserRole,
  type UserRole,
} from "@/lib/userRole";

interface User {
  _id: string;
  email: string;
  name: string;
  location: string;
  linkedin: string;
  phone: string;
  avatar: string | null;
  banned: boolean;
  role: UserRole;
  accessibleProfiles: string[];
  accessibleTemplates: string[];
  accessibleInterviewees: string[];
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
    name: String(raw.name ?? ""),
    location: String(raw.location ?? ""),
    linkedin: String(raw.linkedin ?? ""),
    phone: String(raw.phone ?? ""),
    avatar: typeof raw.avatar === "string" ? raw.avatar : null,
    banned: Boolean(raw.banned),
    role: normalizeUserRole(raw.role),
    accessibleProfiles: idArr(raw.accessibleProfiles),
    accessibleTemplates: idArr(raw.accessibleTemplates),
    accessibleInterviewees: idArr(raw.accessibleInterviewees),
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

function AccessChecklist({
  label,
  options,
  selectedIds,
  onToggle,
  lockedIds,
  colored = false,
}: {
  label: string;
  options: ResourceOption[];
  selectedIds: string[];
  onToggle: (optionId: string, checked: boolean) => void;
  /** Always checked and not toggleable (e.g. user cannot remove self). */
  lockedIds?: string[];
  colored?: boolean;
}) {
  const locked = new Set(lockedIds ?? []);
  return (
    <div className="space-y-2">
      <Label className="text-sm font-medium">{label}</Label>
      {options.length === 0 ? (
        <p className="text-xs text-muted-foreground">None available</p>
      ) : (
        <ScrollArea className="h-36 rounded-md border border-border">
          <div className="space-y-1 p-2">
            {options.map((option) => {
              const isLocked = locked.has(option.id);
              const checked = isLocked || selectedIds.includes(option.id);
              return (
                <label
                  key={option.id}
                  className={`flex items-center gap-2 rounded-md px-1.5 py-1 text-sm ${
                    isLocked
                      ? "cursor-not-allowed opacity-80"
                      : "cursor-pointer hover:bg-muted/60"
                  }`}
                >
                  <Checkbox
                    checked={checked}
                    disabled={isLocked}
                    onCheckedChange={(next) => {
                      if (isLocked) return;
                      onToggle(option.id, next === true);
                    }}
                  />
                  <span
                    className="min-w-0 truncate"
                    style={
                      colored
                        ? {
                          borderLeft: `3px solid ${resolveProfileColor(option.id, option.color)}`,
                          paddingLeft: "6px",
                        }
                        : undefined
                    }
                    title={isLocked ? `${option.label} (required)` : option.label}
                  >
                    {option.label}
                    {isLocked ? (
                      <span className="ml-1 text-xs text-muted-foreground">(you)</span>
                    ) : null}
                  </span>
                </label>
              );
            })}
          </div>
        </ScrollArea>
      )}
    </div>
  );
}

function EditUserDialog({
  user,
  open,
  onOpenChange,
  profileOptions,
  templateOptions,
  intervieweeOptions,
  saving,
  onSave,
}: {
  user: User | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profileOptions: ResourceOption[];
  templateOptions: ResourceOption[];
  intervieweeOptions: ResourceOption[];
  saving: boolean;
  onSave: (userId: string, updates: Partial<User>) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [linkedin, setLinkedin] = useState("");
  const [phone, setPhone] = useState("");
  const [banned, setBanned] = useState(true);
  const [role, setRole] = useState<UserRole>("interviewee");
  const [accessibleProfiles, setAccessibleProfiles] = useState<string[]>([]);
  const [accessibleTemplates, setAccessibleTemplates] = useState<string[]>([]);
  const [accessibleInterviewees, setAccessibleInterviewees] = useState<string[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user || !open) return;
    setName(user.name);
    setLocation(user.location);
    setLinkedin(user.linkedin);
    setPhone(user.phone);
    setBanned(user.banned);
    setRole(user.role);
    setAccessibleProfiles([...user.accessibleProfiles]);
    setAccessibleTemplates([...user.accessibleTemplates]);
    if (isBidderRole(user.role)) {
      setAccessibleInterviewees([]);
    } else {
      const ivs = user.accessibleInterviewees.includes(user._id)
        ? [...user.accessibleInterviewees]
        : [user._id, ...user.accessibleInterviewees];
      setAccessibleInterviewees(ivs);
    }
    setError("");
  }, [user, open]);

  const intervieweeChecklistOptions = useMemo(() => {
    if (!user) return intervieweeOptions;
    const selfLabel = user.name.trim() || user.email || user._id;
    if (intervieweeOptions.some((o) => o.id === user._id)) return intervieweeOptions;
    return [{ id: user._id, label: selfLabel }, ...intervieweeOptions];
  }, [user, intervieweeOptions]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError("");
    const interviewees = isBidderRole(role)
      ? []
      : accessibleInterviewees.includes(user._id)
        ? accessibleInterviewees
        : [user._id, ...accessibleInterviewees];
    try {
      await onSave(user._id, {
        name: name.trim(),
        location: location.trim(),
        linkedin: linkedin.trim(),
        phone: phone.trim(),
        banned,
        role,
        accessibleProfiles,
        accessibleTemplates,
        accessibleInterviewees: interviewees,
      });
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg">
        <form onSubmit={(e) => void handleSubmit(e)} className="flex min-h-0 flex-1 flex-col">
          <DialogHeader className="shrink-0 border-b border-border px-6 py-4">
            <DialogTitle>Edit user</DialogTitle>
            <DialogDescription>
              {user?.email ?? "Update account details, access, and roles."}
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
            <div className="flex flex-col gap-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="edit-name">Name</Label>
                  <Input
                    id="edit-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Display name"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-location">Location</Label>
                  <Input
                    id="edit-location"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-phone">Phone</Label>
                  <Input
                    id="edit-phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="edit-linkedin">LinkedIn</Label>
                  <Input
                    id="edit-linkedin"
                    value={linkedin}
                    onChange={(e) => setLinkedin(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="edit-banned"
                    checked={banned}
                    onCheckedChange={(checked) => setBanned(checked === true)}
                  />
                  <Label htmlFor="edit-banned" className="font-normal">
                    Banned (signs them out and blocks sign-in)
                  </Label>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-role">Role</Label>
                  <NativeSelect
                    id="edit-role"
                    value={role}
                    onChange={(e) => {
                      const next = normalizeUserRole(e.target.value);
                      setRole(next);
                      if (isBidderRole(next)) {
                        setAccessibleInterviewees([]);
                      } else if (user && accessibleInterviewees.length === 0) {
                        setAccessibleInterviewees([user._id]);
                      }
                    }}
                    className="w-full"
                  >
                    {USER_ROLES.map((value) => (
                      <NativeSelectOption key={value} value={value}>
                        {USER_ROLE_LABELS[value]}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
              </div>

              <AccessChecklist
                label="Profiles"
                options={profileOptions}
                selectedIds={accessibleProfiles}
                colored
                onToggle={(id, checked) =>
                  setAccessibleProfiles((prev) => toggleId(prev, id, checked))
                }
              />
              <AccessChecklist
                label="Templates"
                options={templateOptions}
                selectedIds={accessibleTemplates}
                onToggle={(id, checked) =>
                  setAccessibleTemplates((prev) => toggleId(prev, id, checked))
                }
              />
              {isBidderRole(role) ? null : (
                <AccessChecklist
                  label="Interviewees"
                  options={intervieweeChecklistOptions}
                  selectedIds={accessibleInterviewees}
                  lockedIds={user ? [user._id] : []}
                  onToggle={(id, checked) =>
                    setAccessibleInterviewees((prev) => toggleId(prev, id, checked))
                  }
                />
              )}

              {error ? (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              ) : null}
            </div>
          </div>

          <DialogFooter className="mx-0 mb-0 shrink-0 px-6 py-4">
            <DialogClose render={<Button type="button" variant="outline">Cancel</Button>} />
            <Button type="submit" disabled={saving || !user}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ResetPasswordDialog({
  user,
  open,
  onOpenChange,
  isSelf,
  onSubmit,
}: {
  user: User | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isSelf: boolean;
  onSubmit: (userId: string, password: string) => Promise<void>;
}) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPassword("");
    setConfirmPassword("");
    setError("");
    setSaving(false);
  }, [open, user?._id]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError("");
    if (password.length < 8) {
      setError("Password must be at least 8 characters");
      return;
    }
    if (password !== confirmPassword) {
      setError("Password and confirmation do not match");
      return;
    }
    setSaving(true);
    try {
      await onSubmit(user._id, password);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reset password");
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={(e) => void handleSubmit(e)}>
          <DialogHeader>
            <DialogTitle>Reset password</DialogTitle>
            <DialogDescription>
              {user
                ? `Set a new password for ${user.email}. Current sessions for this account will be signed out.`
                : "Set a new password. Current sessions for this account will be signed out."}
              {isSelf ? " You will need to sign in again." : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4 py-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="reset-password">New password (min. 8 characters)</Label>
              <Input
                id="reset-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="reset-password-confirm">Confirm password</Label>
              <Input
                id="reset-password-confirm"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>
            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
          </div>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline">Cancel</Button>} />
            <Button type="submit" disabled={saving || !user}>
              {saving ? "Resetting…" : "Reset password"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function UserRowActionsMenu({
  user,
  myUserId,
  saving,
  deleting,
  onEdit,
  onResetPassword,
  onDelete,
}: {
  user: User;
  myUserId?: string;
  saving: boolean;
  deleting: boolean;
  onEdit: () => void;
  onResetPassword: () => void;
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
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem disabled={busy} onClick={onEdit}>
            <Pencil />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem disabled={busy} onClick={onResetPassword}>
            <KeyRound />
            Reset password
          </DropdownMenuItem>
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
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [batchDeleting, setBatchDeleting] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [resetPasswordUser, setResetPasswordUser] = useState<User | null>(null);
  const [addEmail, setAddEmail] = useState("");
  const [addPassword, setAddPassword] = useState("");
  const [addBanned, setAddBanned] = useState(true);
  const [addRole, setAddRole] = useState<UserRole>("interviewee");
  const [addName, setAddName] = useState("");
  const [addSubmitting, setAddSubmitting] = useState(false);
  const [addError, setAddError] = useState("");

  const [globalFilter, setGlobalFilter] = useState("");
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});

  const resetCreateForm = useCallback(() => {
    setAddEmail("");
    setAddPassword("");
    setAddName("");
    setAddBanned(true);
    setAddRole("interviewee");
    setAddError("");
  }, []);

  useEffect(() => {
    Promise.all([
      loadUsers(),
      loadProfileOptions(),
      loadTemplateOptions(),
    ])
      .then(([u, p, t]) => {
        const list = Array.isArray(u) ? u : [];
        setUsers(list.map((row: Record<string, unknown>) => normalizeUser(row)));
        setProfiles((Array.isArray(p) ? p : []) as unknown as Profile[]);
        setTemplates(Array.isArray(t) ? t : []);
      })
      .catch(() => { })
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

  const intervieweeOptions = useMemo(
    () =>
      users
        .filter((u) => !isBidderRole(u.role))
        .map((u) => ({
          id: u._id,
          label: u.name.trim() || u.email || u._id,
        })),
    [users],
  );

  const profileFilterOptions = useMemo(
    () => profileOptions.map((o) => ({ label: o.label, value: o.id })),
    [profileOptions],
  );

  const templateFilterOptions = useMemo(
    () => templateOptions.map((o) => ({ label: o.label, value: o.id })),
    [templateOptions],
  );

  const intervieweeFilterOptions = useMemo(
    () => intervieweeOptions.map((o) => ({ label: o.label, value: o.id })),
    [intervieweeOptions],
  );

  const handleUpdate = useCallback(async (userId: string, updates: Partial<User>) => {
    setSaving(userId);
    try {
      await updateUser({ id: userId, ...updates });
      setUsers((prev) => prev.map((u) => (u._id === userId ? { ...u, ...updates } : u)));
    } catch (err) {
      throw err instanceof Error ? err : new Error("Save failed");
    } finally {
      setSaving(null);
    }
  }, []);

  const handleResetPassword = useCallback(
    async (userId: string, password: string) => {
      try {
        await resetUserPassword(userId, password);
      } catch (err) {
        throw err instanceof Error ? err : new Error("Failed to reset password");
      }
      if (userId === myUserId) {
        await signOut({ callbackUrl: "/admin/auth" });
      }
    },
    [myUserId],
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
        role: addRole,
        name: addName.trim(),
      });
      const created = normalizeUser(data);
      setUsers((prev) => [created, ...prev]);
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
        id: "avatar",
        accessorKey: "avatar",
        size: 48,
        minSize: 48,
        maxSize: 48,
        enableResizing: false,
        enableSorting: false,
        enableHiding: false,
        enableColumnFilter: false,
        meta: { label: "Avatar", className: "px-2" },
        header: () => <span className="sr-only">Avatar</span>,
        cell: ({ row }) => {
          const u = row.original;
          const label = u.name.trim() || u.email;
          const parts = label.split(/[\s.@_\-]+/).filter(Boolean);
          const initials =
            parts.length >= 2
              ? (parts[0]![0]! + parts[1]![0]!).toUpperCase()
              : label.slice(0, 2).toUpperCase() || "?";
          return (
            <Avatar size="sm" className="size-8 data-[size=sm]:size-8">
              <AvatarImage src={resolveAvatarUrl(u.avatar)} alt="" />
              <AvatarFallback className="text-[10px]">{initials}</AvatarFallback>
            </Avatar>
          );
        },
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
        accessorKey: "name",
        meta: { label: "Name", widthRatio: 1 },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Name" />
        ),
        cell: ({ row }) => (
          <span className="block truncate" title={row.original.name}>
            {row.original.name || "—"}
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
        id: "accessibleInterviewees",
        accessorKey: "accessibleInterviewees",
        enableSorting: false,
        enableColumnFilter: true,
        filterFn: (row, _columnId, filterValue) =>
          idsMultiSelectFilter(
            row.original.accessibleInterviewees ?? [],
            filterValue,
          ),
        meta: {
          label: "Interviewees",
          widthRatio: 1.5,
          truncate: false,
          variant: "multiSelect",
          options: intervieweeFilterOptions,
        },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Interviewees" />
        ),
        cell: ({ row }) =>
          isBidderRole(row.original.role) ? (
            <span className="text-muted-foreground">—</span>
          ) : (
            <ResourceAccessBadges
              selectedIds={row.original.accessibleInterviewees ?? []}
              options={intervieweeOptions}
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
        accessorKey: "role",
        enableSorting: false,
        enableColumnFilter: true,
        filterFn: (row, _columnId, filterValue) => {
          if (!Array.isArray(filterValue) || filterValue.length === 0) return true;
          return filterValue.map(String).includes(row.original.role);
        },
        meta: {
          label: "Role",
          variant: "multiSelect",
          options: USER_ROLES.map((value) => ({
            label: USER_ROLE_LABELS[value],
            value,
          })),
          widthRatio: 0.6,
        },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} label="Role" />
        ),
        cell: ({ row }) => (
          <Badge variant={row.original.role === "admin" ? "secondary" : "outline"}>
            {USER_ROLE_LABELS[row.original.role]}
          </Badge>
        ),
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
            saving={saving === row.original._id}
            deleting={deletingId === row.original._id}
            onEdit={() => setEditingUser(row.original)}
            onResetPassword={() => setResetPasswordUser(row.original)}
            onDelete={() => void handleDeleteUser(row.original)}
          />
        ),
      },
    ],
    [
      deletingId,
      handleDeleteUser,
      intervieweeFilterOptions,
      intervieweeOptions,
      myUserId,
      profileFilterOptions,
      profileOptions,
      saving,
      templateFilterOptions,
      templateOptions,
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
      const u = row.original;
      return (
        u.email.toLowerCase().includes(q) ||
        u.name.toLowerCase().includes(q)
      );
    },
  });

  return (
    <div className="mx-auto flex max-h-full min-h-0 w-full max-w-8xl flex-col overflow-hidden px-4 py-4">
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
                  <Label htmlFor="add-name">Name</Label>
                  <Input
                    id="add-name"
                    type="text"
                    autoComplete="off"
                    value={addName}
                    onChange={(e) => setAddName(e.target.value)}
                    placeholder="Display name (for interviewees)"
                  />
                </div>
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
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="add-role">Role</Label>
                    <NativeSelect
                      id="add-role"
                      value={addRole}
                      onChange={(e) => setAddRole(normalizeUserRole(e.target.value))}
                      className="w-full"
                    >
                      {USER_ROLES.map((value) => (
                        <NativeSelectOption key={value} value={value}>
                          {USER_ROLE_LABELS[value]}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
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

      <EditUserDialog
        user={editingUser}
        open={editingUser != null}
        onOpenChange={(open) => {
          if (!open) setEditingUser(null);
        }}
        profileOptions={profileOptions}
        templateOptions={templateOptions}
        intervieweeOptions={intervieweeOptions}
        saving={editingUser != null && saving === editingUser._id}
        onSave={handleUpdate}
      />

      <ResetPasswordDialog
        user={resetPasswordUser}
        open={resetPasswordUser != null}
        isSelf={resetPasswordUser?._id === myUserId}
        onOpenChange={(open) => {
          if (!open) setResetPasswordUser(null);
        }}
        onSubmit={handleResetPassword}
      />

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
