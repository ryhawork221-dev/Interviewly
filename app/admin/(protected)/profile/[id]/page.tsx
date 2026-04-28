"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { JsonEditor } from "@/components/JsonEditor";

interface ProfileDoc {
  _id: string;
  profile: Record<string, unknown>;
  detailLink?: string;
  createdAt: string;
  updatedAt: string;
}

export default function EditProfilePage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;
  const [profile, setProfile] = useState<ProfileDoc | null>(null);
  const [editedJson, setEditedJson] = useState("");
  const [originalJson, setOriginalJson] = useState("");
  const [locked, setLocked] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [detailLink, setDetailLink] = useState("");
  const [savingLink, setSavingLink] = useState(false);

  useEffect(() => {
    if (!id) return;
    fetch(`/api/profiles/${id}`)
      .then((r) => r.json())
      .then((data) => {
        setProfile(data);
        const str = JSON.stringify({ profile: data.profile }, null, 2);
        setEditedJson(str);
        setOriginalJson(str);
        setDetailLink(typeof data.detailLink === "string" ? data.detailLink : "");
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [id]);

  const hasChanges = editedJson !== originalJson;

  const saveDetailLinkOnly = async () => {
    if (!id || !profile) return;
    setError("");
    setSavingLink(true);
    try {
      const res = await fetch(`/api/profiles/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile: profile.profile, detailLink: detailLink.trim() }),
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error ?? "Save failed");
        return;
      }
      setProfile((p) => (p ? { ...p, detailLink: detailLink.trim() } : p));
    } catch {
      setError("Save failed");
    } finally {
      setSavingLink(false);
    }
  };

  const handleSave = async () => {
    if (!id || locked) return;
    setError("");
    let parsed: { profile?: unknown };
    try {
      parsed = JSON.parse(editedJson);
    } catch (e) {
      setError("Invalid JSON");
      return;
    }
    if (!parsed.profile) {
      setError("JSON must have a 'profile' key");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/profiles/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile: parsed.profile, detailLink: detailLink.trim() }),
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error ?? "Save failed");
        setSaving(false);
        return;
      }
      setOriginalJson(editedJson);
      setProfile((p) =>
        p ? { ...p, profile: parsed.profile as Record<string, unknown>, detailLink: detailLink.trim() } : p
      );
      setSaving(false);
    } catch {
      setError("Save failed");
      setSaving(false);
    }
  };

  if (loading || !profile) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8">
        <p className="text-zinc-500">{loading ? "Loading..." : "Profile not found."}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-4 flex items-center gap-2">
        <Link
          href="/admin/profile-management"
          className="text-sm text-zinc-600 hover:underline dark:text-zinc-400"
        >
          ← Profile Management
        </Link>
      </div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">
          Edit Profile
        </h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLocked(!locked)}
            className="rounded border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-600 dark:hover:bg-zinc-800"
            title={locked ? "Unlock to edit" : "Lock"}
          >
            {locked ? "🔒 Locked" : "🔓 Unlocked"}
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={locked || !hasChanges || saving}
            className="rounded bg-zinc-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {saving ? "Saving..." : "Save"}
          </button>
        </div>
      </div>
      {error && <p className="mb-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
      <div className="mb-4 rounded-lg border border-zinc-200 bg-zinc-50/80 p-4 dark:border-zinc-700 dark:bg-zinc-800/50">
        <label className="mb-1 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
          Detail link
        </label>
        <p className="mb-2 text-xs text-zinc-500 dark:text-zinc-400">
          URL opened when the profile name is shown as a link in application and interview tables (optional).
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="url"
            value={detailLink}
            onChange={(e) => setDetailLink(e.target.value)}
            placeholder="https://…"
            className="min-w-[16rem] flex-1 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
          />
          <button
            type="button"
            disabled={
              savingLink ||
              detailLink.trim() === (typeof profile.detailLink === "string" ? profile.detailLink : "").trim()
            }
            onClick={() => void saveDetailLinkOnly()}
            className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-900 dark:hover:bg-zinc-800"
          >
            {savingLink ? "Saving…" : "Save link"}
          </button>
        </div>
      </div>
      <JsonEditor
        value={editedJson}
        onChange={setEditedJson}
        readOnly={locked}
        height="70vh"
      />
    </div>
  );
}
