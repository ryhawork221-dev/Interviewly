"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export default function NewInterviewerPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [location, setLocation] = useState("");
  const [linkedin, setLinkedin] = useState("");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSave = async () => {
    setError("");
    if (!name.trim()) {
      setError("Name is required");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/interviewers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          location: location.trim(),
          linkedin: linkedin.trim(),
          phone: phone.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Create failed");
        setSaving(false);
        return;
      }
      router.push("/admin/interviewer-management");
      router.refresh();
    } catch {
      setError("Create failed");
      setSaving(false);
    }
  };

  const fieldClass =
    "mt-0.5 w-full rounded border border-zinc-300 px-2 py-1.5 text-sm text-zinc-900 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100";

  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <div className="mb-4 flex items-center gap-2">
        <Link
          href="/admin/interviewer-management"
          className="text-sm text-zinc-600 hover:underline dark:text-zinc-400"
        >
          ← Interviewer management
        </Link>
      </div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">New interviewer</h1>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="rounded bg-zinc-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          {saving ? "Saving…" : "Save"}
        </button>
      </div>
      {error ? <p className="mb-2 text-sm text-red-600 dark:text-red-400">{error}</p> : null}
      <div className="grid gap-3">
        <label className="text-xs text-zinc-500 dark:text-zinc-400">
          Name *
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} className={fieldClass} />
        </label>
        <label className="text-xs text-zinc-500 dark:text-zinc-400">
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={fieldClass} />
        </label>
        <label className="text-xs text-zinc-500 dark:text-zinc-400">
          Location
          <input
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className={fieldClass}
          />
        </label>
        <label className="text-xs text-zinc-500 dark:text-zinc-400">
          LinkedIn URL
          <input
            type="url"
            value={linkedin}
            onChange={(e) => setLinkedin(e.target.value)}
            className={fieldClass}
          />
        </label>
        <label className="text-xs text-zinc-500 dark:text-zinc-400">
          Phone
          <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={fieldClass} />
        </label>
      </div>
    </div>
  );
}
