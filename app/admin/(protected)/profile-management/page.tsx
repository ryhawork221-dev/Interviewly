"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { ProfileNameLink } from "@/components/ProfileNameLink";

interface Profile {
  _id: string;
  detailLink?: string;
  profile: {
    info: {
      name: string;
      email: string;
      location: string;
      phone: string;
      linkedin: string;
    };
  };
  createdAt: string;
  updatedAt: string;
}

export default function ProfileManagementPage() {
  const router = useRouter();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [linkDrafts, setLinkDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/profiles")
      .then((r) => r.json())
      .then((data) => {
        setProfiles(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const profilesSyncKey = useMemo(
    () => JSON.stringify(profiles.map((p) => [p._id, p.detailLink ?? ""])),
    [profiles]
  );

  useEffect(() => {
    setLinkDrafts((prev) => {
      const next: Record<string, string> = {};
      for (const p of profiles) {
        next[p._id] = prev[p._id] ?? p.detailLink ?? "";
      }
      return next;
    });
  }, [profilesSyncKey]);

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.preventDefault();
    if (!confirm("Delete this profile?")) return;
    const res = await fetch(`/api/profiles/${id}`, { method: "DELETE" });
    if (res.ok) setProfiles((prev) => prev.filter((p) => p._id !== id));
  };

  const saveDetailLink = useCallback(
    async (profile: Profile, e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const draft = (linkDrafts[profile._id] ?? "").trim();
      const prevServer = (profile.detailLink ?? "").trim();
      if (draft === prevServer) return;
      setSavingId(profile._id);
      try {
        const res = await fetch(`/api/profiles/${profile._id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ profile: profile.profile, detailLink: draft }),
        });
        if (res.ok) {
          setProfiles((prev) =>
            prev.map((p) => (p._id === profile._id ? { ...p, detailLink: draft } : p))
          );
        }
      } finally {
        setSavingId(null);
      }
    },
    [linkDrafts]
  );

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <p className="text-zinc-500">Loading...</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">
          Profile Management
        </h1>
        <button
          type="button"
          onClick={() => router.push("/admin/profile/new")}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          Create new profile
        </button>
      </div>
      <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800">
            <tr>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Name</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Email</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Location</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Phone</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">LinkedIn</th>
              <th className="min-w-[12rem] px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">
                Detail link
              </th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Created</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Updated</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Actions</th>
            </tr>
          </thead>
          <tbody>
            {profiles.map((profile) => (
              <tr
                key={profile._id}
                className="cursor-pointer border-b border-zinc-100 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800/50"
                onClick={() => router.push(`/admin/profile/${profile._id}`)}
              >
                <td className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">
                  <ProfileNameLink
                    profileId={profile._id}
                    label={profile.profile?.info?.name ?? "—"}
                    detailLink={profile.detailLink}
                    className="font-medium text-zinc-900 dark:text-zinc-100"
                    onLinkClick={(e) => e.stopPropagation()}
                  />
                </td>
                <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">
                  {profile.profile?.info?.email ?? "—"}
                </td>
                <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">
                  {profile.profile?.info?.location ?? "—"}
                </td>
                <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">
                  {profile.profile?.info?.phone ?? "—"}
                </td>
                <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">
                  {profile.profile?.info?.linkedin ? (
                    <a
                      href={profile.profile.info.linkedin}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 hover:underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      Link
                    </a>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                  <div className="flex max-w-xs flex-col gap-1">
                    <input
                      type="url"
                      placeholder="https://…"
                      value={linkDrafts[profile._id] ?? ""}
                      onChange={(e) =>
                        setLinkDrafts((prev) => ({ ...prev, [profile._id]: e.target.value }))
                      }
                      className="w-full rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
                    />
                    <button
                      type="button"
                      disabled={
                        savingId === profile._id ||
                        (linkDrafts[profile._id] ?? "").trim() === (profile.detailLink ?? "").trim()
                      }
                      onClick={(e) => void saveDetailLink(profile, e)}
                      className="self-start rounded border border-zinc-300 px-2 py-0.5 text-xs font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-600 dark:hover:bg-zinc-800"
                    >
                      {savingId === profile._id ? "Saving…" : "Save link"}
                    </button>
                  </div>
                </td>
                <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400">
                  {profile.createdAt
                    ? format(new Date(profile.createdAt), "MMM d, yyyy")
                    : "—"}
                </td>
                <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400">
                  {profile.updatedAt
                    ? format(new Date(profile.updatedAt), "MMM d, yyyy")
                    : "—"}
                </td>
                <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={(e) => handleDelete(profile._id, e)}
                    className="rounded bg-red-100 px-2 py-1 text-sm text-red-700 hover:bg-red-200 dark:bg-red-900/30 dark:text-red-400 dark:hover:bg-red-900/50"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {profiles.length === 0 && (
          <p className="p-8 text-center text-zinc-500">No profiles.</p>
        )}
      </div>
    </div>
  );
}
