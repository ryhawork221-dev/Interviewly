"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { JsonEditor } from "@/components/JsonEditor";

const DEFAULT_PROFILE = {
  profile: {
    info: {
      name: "",
      title: "",
      location: "",
      email: "",
      phone: "",
      linkedin: "",
    },
    summary: "",
    skills: [],
    education: [],
    experience: [],
    certifications: [],
  },
};

export default function NewProfilePage() {
  const router = useRouter();
  const [editedJson, setEditedJson] = useState(
    () => JSON.stringify(DEFAULT_PROFILE, null, 2)
  );
  const [detailLink, setDetailLink] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSave = async () => {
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
      const res = await fetch("/api/profiles/new", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...parsed, detailLink: detailLink.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Create failed");
        setSaving(false);
        return;
      }
      router.push("/admin/profile-management");
      router.refresh();
    } catch {
      setError("Create failed");
      setSaving(false);
    }
  };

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
          New Profile
        </h1>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="rounded bg-zinc-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          {saving ? "Creating..." : "Save"}
        </button>
      </div>
      {error && <p className="mb-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
      <div className="mb-4 rounded-lg border border-zinc-200 bg-zinc-50/80 p-4 dark:border-zinc-700 dark:bg-zinc-800/50">
        <label className="mb-1 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
          Detail link (optional)
        </label>
        <input
          type="url"
          value={detailLink}
          onChange={(e) => setDetailLink(e.target.value)}
          placeholder="https://…"
          className="w-full max-w-xl rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
        />
      </div>
      <JsonEditor
        value={editedJson}
        onChange={setEditedJson}
        readOnly={false}
        height="70vh"
      />
    </div>
  );
}
