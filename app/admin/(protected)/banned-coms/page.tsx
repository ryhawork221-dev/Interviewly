"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { loadBannedCompanies, setBannedCompanies } from "@/lib/graphql/api";

function normalizeKey(name: string): string {
  return name.trim().toLowerCase();
}

function parseCompaniesInput(raw: string): string[] {
  return raw
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export default function AdminBannedCompaniesPage() {
  const [companies, setCompanies] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const savingRef = useRef(false);

  useEffect(() => {
    setLoading(true);
    loadBannedCompanies()
      .then((list) => setCompanies(list ?? []))
      .catch(() => {
        setCompanies([]);
        setMessage({ type: "err", text: "Could not load list." });
      })
      .finally(() => setLoading(false));
  }, []);

  const persist = useCallback(async (next: string[]) => {
    if (savingRef.current) return;
    savingRef.current = true;
    setMessage(null);
    try {
      const saved = await setBannedCompanies(next);
      setCompanies(saved ?? next);
    } catch (e) {
      setMessage({ type: "err", text: e instanceof Error ? e.message : "Save failed" });
    } finally {
      savingRef.current = false;
    }
  }, []);

  const addCompanies = useCallback(
    (names: string[]) => {
      if (names.length === 0) return;
      setCompanies((prev) => {
        const seen = new Set(prev.map(normalizeKey));
        const next = [...prev];
        let added = false;
        for (const name of names) {
          const trimmed = name.trim();
          if (!trimmed) continue;
          const key = normalizeKey(trimmed);
          if (seen.has(key)) continue;
          seen.add(key);
          next.push(trimmed);
          added = true;
        }
        if (added) void persist(next);
        return added ? next : prev;
      });
    },
    [persist]
  );

  const removeCompany = useCallback(
    (name: string) => {
      const key = normalizeKey(name);
      setCompanies((prev) => {
        const next = prev.filter((c) => normalizeKey(c) !== key);
        if (next.length === prev.length) return prev;
        void persist(next);
        return next;
      });
    },
    [persist]
  );

  const handleAdd = () => {
    const names = parseCompaniesInput(draft);
    if (names.length === 0) return;
    addCompanies(names);
    setDraft("");
  };

  return (
    <div className="mx-auto flex max-h-full min-h-0 w-full max-w-2xl flex-col overflow-hidden px-4 py-6">
      <p className="shrink-0 text-sm text-muted-foreground">
        Extension duplicate checks skip these names (case-insensitive).
      </p>

      {loading ? (
        <p className="mt-3 shrink-0 text-sm text-muted-foreground">Loading…</p>
      ) : (
        <div className="mt-4 flex min-h-0 flex-1 flex-col gap-3">
          <div className="flex shrink-0 gap-2">
            <Input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAdd();
                }
              }}
              placeholder="Add company"
              spellCheck={false}
              aria-label="Add banned company"
              className="min-w-0 flex-1"
            />
            <Button type="button" variant="default" onClick={handleAdd} disabled={!draft.trim()}>
              Add
            </Button>
          </div>

          {companies.length === 0 ? (
            <p className="text-sm text-muted-foreground">No banned companies yet.</p>
          ) : (
            <div className="flex min-h-0 flex-1 flex-wrap content-start gap-1.5 overflow-y-auto">
              {[...companies].reverse().map((name) => (
                <span
                  key={normalizeKey(name)}
                  className="inline-flex h-6 max-w-full items-center gap-1 rounded-md bg-muted px-1.5 font-mono text-xs text-foreground"
                >
                  <span className="min-w-0 truncate">{name}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    className="size-4 shrink-0 p-0 text-muted-foreground hover:bg-transparent hover:text-foreground"
                    aria-label={`Remove ${name}`}
                    onClick={() => removeCompany(name)}
                  >
                    <X className="size-3" />
                  </Button>
                </span>
              ))}
            </div>
          )}

          {message ? (
            <Alert
              variant={message.type === "err" ? "destructive" : "default"}
              className="shrink-0 py-1.5"
            >
              <AlertDescription>{message.text}</AlertDescription>
            </Alert>
          ) : null}
        </div>
      )}
    </div>
  );
}
