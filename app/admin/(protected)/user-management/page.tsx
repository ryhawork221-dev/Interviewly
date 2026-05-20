"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { format } from "date-fns";
import { useSession } from "next-auth/react";
import { AdminResourceMultiSelect } from "@/components/AdminResourceMultiSelect";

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
  profile: { info: { name: string } };
}

interface Template {
  _id: string;
  name?: string;
}

interface Interviewer {
  _id: string;
  name: string;
}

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

  const [addEmail, setAddEmail] = useState("");
  const [addPassword, setAddPassword] = useState("");
  const [addBanned, setAddBanned] = useState(true);
  const [addIsAdmin, setAddIsAdmin] = useState(false);
  const [addSubmitting, setAddSubmitting] = useState(false);
  const [addError, setAddError] = useState("");

  useEffect(() => {
    Promise.all([
      fetch("/api/users").then((r) => r.json()),
      fetch("/api/profiles").then((r) => r.json()),
      fetch("/api/templates").then((r) => r.json()),
      fetch("/api/interviewers").then((r) => r.json()),
    ])
      .then(([u, p, t, iv]) => {
        const list = Array.isArray(u) ? u : [];
        setUsers(list.map((row: Record<string, unknown>) => normalizeUser(row)));
        setProfiles(Array.isArray(p) ? p : []);
        setTemplates(Array.isArray(t) ? t : []);
        setInterviewers(
          Array.isArray(iv)
            ? iv.map((row: { _id?: string; name?: string }) => ({
                _id: String(row._id),
                name: String(row.name ?? "").trim() || String(row._id),
              }))
            : []
        );
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const profileOptions = useMemo(
    () =>
      profiles.map((p) => ({
        id: String(p._id),
        label: p.profile?.info?.name ?? String(p._id),
      })),
    [profiles]
  );

  const templateOptions = useMemo(
    () =>
      templates.map((tm) => ({
        id: String(tm._id),
        label: tm.name?.trim() ? tm.name : String(tm._id),
      })),
    [templates]
  );

  const interviewerOptions = useMemo(
    () =>
      interviewers.map((iv) => ({
        id: String(iv._id),
        label: iv.name?.trim() ? iv.name : String(iv._id),
      })),
    [interviewers]
  );

  const handleUpdate = async (userId: string, updates: Partial<User>) => {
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
      const res = await fetch(`/api/users/${userId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      if (res.ok) {
        if (!touchesAccessLists) {
          setUsers((prev) =>
            prev.map((u) => (u._id === userId ? { ...u, ...updates } : u))
          );
        }
      } else if (touchesAccessLists && snapshot) {
        setUsers((prev) =>
          prev.map((u) => (u._id === userId ? snapshot! : u))
        );
      }
    } finally {
      if (!touchesAccessLists) setSaving(null);
    }
  };

  const handleAddUser = async (e: FormEvent) => {
    e.preventDefault();
    setAddError("");
    setAddSubmitting(true);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: addEmail.trim(),
          password: addPassword,
          banned: addBanned,
          isAdmin: addIsAdmin,
        }),
      });
      const data = (await res.json()) as Record<string, unknown> & { error?: string };
      if (!res.ok) {
        setAddError(typeof data.error === "string" ? data.error : "Failed to create user");
        return;
      }
      setUsers((prev) => [normalizeUser(data), ...prev]);
      setAddEmail("");
      setAddPassword("");
      setAddBanned(true);
      setAddIsAdmin(false);
    } finally {
      setAddSubmitting(false);
    }
  };

  const handleDeleteUser = async (user: User) => {
    if (user._id === myUserId) return;
    if (
      !confirm(
        `Delete user "${user.email}"? This permanently removes the account and cannot be undone.`
      )
    ) {
      return;
    }
    setDeletingId(user._id);
    try {
      const res = await fetch(`/api/users/${user._id}`, { method: "DELETE" });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        alert(typeof data.error === "string" ? data.error : "Failed to delete user");
        return;
      }
      setUsers((prev) => prev.filter((u) => u._id !== user._id));
    } finally {
      setDeletingId(null);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <p className="text-zinc-500">Loading...</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="mb-6 text-2xl font-bold text-zinc-900 dark:text-zinc-100">
        User Management
      </h1>

      <form
        onSubmit={handleAddUser}
        className="mb-6 rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
      >
        <h2 className="mb-3 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Add user
        </h2>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[12rem] flex-1">
            <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Email
            </label>
            <input
              type="email"
              required
              autoComplete="off"
              value={addEmail}
              onChange={(e) => setAddEmail(e.target.value)}
              className="w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
              placeholder="user@example.com"
            />
          </div>
          <div className="min-w-[12rem] flex-1">
            <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Password (min. 8 characters)
            </label>
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={addPassword}
              onChange={(e) => setAddPassword(e.target.value)}
              className="w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
              placeholder="••••••••"
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
            <input
              type="checkbox"
              checked={addBanned}
              onChange={(e) => setAddBanned(e.target.checked)}
              className="h-4 w-4 rounded border-zinc-300"
            />
            Banned (cannot sign in)
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
            <input
              type="checkbox"
              checked={addIsAdmin}
              onChange={(e) => setAddIsAdmin(e.target.checked)}
              className="h-4 w-4 rounded border-zinc-300"
            />
            Admin
          </label>
          <button
            type="submit"
            disabled={addSubmitting}
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {addSubmitting ? "Creating…" : "Create user"}
          </button>
        </div>
        {addError ? (
          <p className="mt-2 text-sm text-red-600 dark:text-red-400">{addError}</p>
        ) : null}
      </form>

      <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800">
            <tr>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Email</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Banned</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Admin</th>
              <th className="min-w-[14rem] px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">
                Accessible profiles
              </th>
              <th className="min-w-[14rem] px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">
                Resume templates
              </th>
              <th className="min-w-[14rem] px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">
                Accessible interviewers
              </th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Created</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Updated</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr
                key={user._id}
                className="border-b border-zinc-100 dark:border-zinc-800"
              >
                <td className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">
                  {user.email}
                </td>
                <td className="px-4 py-3">
                  <input
                    type="checkbox"
                    checked={!!user.banned}
                    onChange={(e) =>
                      handleUpdate(user._id, { banned: e.target.checked })
                    }
                    disabled={saving === user._id}
                    className="h-4 w-4 rounded border-zinc-300"
                  />
                </td>
                <td className="px-4 py-3">
                  <input
                    type="checkbox"
                    checked={!!user.isAdmin}
                    onChange={(e) =>
                      handleUpdate(user._id, { isAdmin: e.target.checked })
                    }
                    disabled={saving === user._id}
                    className="h-4 w-4 rounded border-zinc-300"
                  />
                </td>
                <td className="align-top px-4 py-3">
                  <AdminResourceMultiSelect
                    label="Profiles"
                    options={profileOptions}
                    value={user.accessibleProfiles ?? []}
                    onChange={(ids) =>
                      handleUpdate(user._id, { accessibleProfiles: ids })
                    }
                    placeholder="Choose profiles…"
                  />
                </td>
                <td className="align-top px-4 py-3">
                  <AdminResourceMultiSelect
                    label="Templates"
                    options={templateOptions}
                    value={user.accessibleTemplates ?? []}
                    onChange={(ids) =>
                      handleUpdate(user._id, { accessibleTemplates: ids })
                    }
                    placeholder="Choose templates…"
                  />
                </td>
                <td className="align-top px-4 py-3">
                  <AdminResourceMultiSelect
                    label="Interviewers"
                    options={interviewerOptions}
                    value={user.accessibleInterviewers ?? []}
                    onChange={(ids) =>
                      handleUpdate(user._id, { accessibleInterviewers: ids })
                    }
                    placeholder="Choose interviewers…"
                  />
                </td>
                <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400">
                  {user.createdAt
                    ? format(new Date(user.createdAt), "MMM d, yyyy")
                    : "—"}
                </td>
                <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400">
                  {user.updatedAt
                    ? format(new Date(user.updatedAt), "MMM d, yyyy")
                    : "—"}
                </td>
                <td className="px-4 py-3">
                  {user._id === myUserId ? (
                    <span className="text-xs text-zinc-400 dark:text-zinc-500">—</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleDeleteUser(user)}
                      disabled={deletingId === user._id || saving === user._id}
                      className="rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900/60 dark:bg-zinc-900 dark:text-red-400 dark:hover:bg-red-950/40"
                    >
                      {deletingId === user._id ? "Deleting…" : "Delete"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
