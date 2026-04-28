"use client";

import { useEffect, useState } from "react";

export default function AdminBannedCompaniesPage() {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    setLoading(true);
    fetch("/api/admin/banned-companies")
      .then((r) => r.json())
      .then((data: { companies?: string[]; error?: string }) => {
        if (data.error) throw new Error(data.error);
        setText((data.companies ?? []).join("\n"));
      })
      .catch(() => {
        setText("");
        setMessage({ type: "err", text: "Could not load list." });
      })
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setMessage(null);
    const companies = text
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      const res = await fetch("/api/admin/banned-companies", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companies }),
      });
      const data = (await res.json()) as { companies?: string[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Save failed");
      setText((data.companies ?? []).join("\n"));
      setMessage({ type: "ok", text: "Saved." });
    } catch (e) {
      setMessage({ type: "err", text: e instanceof Error ? e.message : "Save failed" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">Banned companies (global)</h1>
      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
        Stored in MongoDB. Duplicate checks in the extension skip these names (case-insensitive). Job link checks are
        unchanged.
      </p>
      {loading ? (
        <p className="mt-6 text-sm text-zinc-500">Loading…</p>
      ) : (
        <>
          <label htmlFor="banned-list" className="mt-6 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
            One company per line (or comma-separated)
          </label>
          <textarea
            id="banned-list"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={16}
            className="mt-2 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm text-zinc-900 shadow-sm focus:border-red-400 focus:outline-none focus:ring-1 focus:ring-red-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            placeholder={"Acme Corp\nContoso"}
            spellCheck={false}
          />
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="rounded-md bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-50 dark:bg-red-600 dark:hover:bg-red-500"
            >
              {saving ? "Saving…" : "Save"}
            </button>
            {message && (
              <span
                className={
                  message.type === "ok" ? "text-sm text-emerald-600 dark:text-emerald-400" : "text-sm text-red-600"
                }
              >
                {message.text}
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
}
