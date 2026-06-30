"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { ProfileNameLink } from "@/components/ProfileNameLink";
import { deleteProfile, loadProfilesAdmin } from "@/lib/graphql/api";

interface ProfileDetail {
  firstName?: string;
  lastName?: string;
  city?: string;
  state?: string;
  phone?: string;
  email?: string;
  link?: string | null;
  linkedin?: string | null;
}

interface Profile {
  _id: string;
  detail?: ProfileDetail | null;
  createdAt: string;
  updatedAt: string;
}

function profileDisplayName(detail?: ProfileDetail | null): string {
  const name = [detail?.firstName, detail?.lastName].filter(Boolean).join(" ").trim();
  return name || "—";
}

function profileLocation(detail?: ProfileDetail | null): string {
  const parts = [detail?.city, detail?.state].filter((p) => p?.trim());
  return parts.length ? parts.join(", ") : "—";
}

export default function ProfileManagementPage() {
  const router = useRouter();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadProfilesAdmin()
      .then((data) => {
        setProfiles(data as unknown as Profile[]);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.preventDefault();
    if (!confirm("Delete this profile?")) return;
    try {
      await deleteProfile(id);
      setProfiles((prev) => prev.filter((p) => p._id !== id));
    } catch {
      // ignore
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
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">Profile Management</h1>
        <button
          type="button"
          onClick={() => router.push("/admin/profile/new")}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          Create new profile
        </button>
      </div>
      <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <table className="w-full min-w-[800px] text-left text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800">
            <tr>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Name</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Email</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Location</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Phone</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">LinkedIn</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Created</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Updated</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Actions</th>
            </tr>
          </thead>
          <tbody>
            {profiles.map((profile) => {
              const detail = profile.detail;
              return (
                <tr
                  key={profile._id}
                  className="cursor-pointer border-b border-zinc-100 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800/50"
                  onClick={() => router.push(`/admin/profile/${profile._id}`)}
                >
                  <td className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">
                    <ProfileNameLink
                      profileId={profile._id}
                      label={profileDisplayName(detail)}
                      detailLink={detail?.link}
                      className="font-medium text-zinc-900 dark:text-zinc-100"
                      onLinkClick={(e) => e.stopPropagation()}
                    />
                  </td>
                  <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">
                    {detail?.email?.trim() || "—"}
                  </td>
                  <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">
                    {profileLocation(detail)}
                  </td>
                  <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">
                    {detail?.phone?.trim() || "—"}
                  </td>
                  <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">
                    {detail?.linkedin?.trim() ? (
                      <a
                        href={detail.linkedin}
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
                  <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400">
                    {profile.createdAt ? format(new Date(profile.createdAt), "MMM d, yyyy") : "—"}
                  </td>
                  <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400">
                    {profile.updatedAt ? format(new Date(profile.updatedAt), "MMM d, yyyy") : "—"}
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
              );
            })}
          </tbody>
        </table>
        {profiles.length === 0 && <p className="p-8 text-center text-zinc-500">No profiles.</p>}
      </div>
    </div>
  );
}
