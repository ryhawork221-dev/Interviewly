"use client";

import { useEffect, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { loadBannedCompanies, setBannedCompanies } from "@/lib/graphql/api";

export default function AdminBannedCompaniesPage() {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    setLoading(true);
    loadBannedCompanies()
      .then((companies) => {
        setText((companies ?? []).join("\n"));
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
      const saved = await setBannedCompanies(companies);
      setText((saved ?? []).join("\n"));
      setMessage({ type: "ok", text: "Saved." });
    } catch (e) {
      setMessage({ type: "err", text: e instanceof Error ? e.message : "Save failed" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <p className="text-sm text-muted-foreground">
        Stored in MongoDB. Duplicate checks in the extension skip these names (case-insensitive). Job link checks are
        unchanged.
      </p>
      {loading ? (
        <p className="mt-6 text-sm text-muted-foreground">Loading…</p>
      ) : (
        <>
          <div className="mt-6 grid gap-2">
            <Label htmlFor="banned-list">One company per line (or comma-separated)</Label>
            <Textarea
              id="banned-list"
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={16}
              className="font-mono"
              placeholder={"Acme Corp\nContoso"}
              spellCheck={false}
            />
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button type="button" onClick={handleSave} disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
            {message ? (
              <Alert
                variant={message.type === "err" ? "destructive" : "default"}
                className="inline-flex w-auto py-1.5"
              >
                <AlertDescription>{message.text}</AlertDescription>
              </Alert>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
