"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const POLL_MS = 60_000;
const EDT = "America/New_York";

interface RefreshTokenInfo {
  obtainedAt: string | null;
  expiresAt: string | null;
  ttlDays: number;
}

interface StatusResponse {
  connected: boolean;
  email?: string | null;
  refreshToken?: RefreshTokenInfo | null;
}

interface MessagesResponse {
  connected: boolean;
  email?: string | null;
  messages?: Record<string, unknown>[];
  error?: string;
}

function formatEdt(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: EDT,
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short",
  }).format(date);
}

function formatRemaining(ms: number): string {
  if (ms <= 0) return "0d : 00h : 00m : 00s";
  const totalSec = Math.floor(ms / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${d}d : ${String(h).padStart(2, "0")}h : ${String(m).padStart(2, "0")}m : ${String(s).padStart(2, "0")}s`;
}

function useQueryFlash(): { connected: boolean; error: string | null } {
  const [state] = useState(() => {
    if (typeof window === "undefined") return { connected: false, error: null as string | null };
    const params = new URLSearchParams(window.location.search);
    return {
      connected: params.get("connected") === "1",
      error: params.get("error"),
    };
  });
  useEffect(() => {
    if (state.connected || state.error) {
      window.history.replaceState({}, "", "/admin/gmail");
    }
  }, [state]);
  return state;
}

function RefreshTokenClock({
  expiresAt,
  ttlDays,
}: {
  expiresAt: string | null;
  ttlDays: number;
}) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const expires = expiresAt ? new Date(expiresAt) : null;
  const remainingMs = expires ? expires.getTime() - now.getTime() : null;

  return (
    <div className="mt-4 rounded-lg border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-700 dark:bg-zinc-900/50">
      <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Refresh token</h3>
      <dl className="mt-3 space-y-2 text-sm">
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-zinc-500">Current time (EDT/EST):</dt>
          <dd className="font-mono text-zinc-800 dark:text-zinc-200">{formatEdt(now)}</dd>
        </div>
        {expires ? (
          <>
            <div className="flex flex-wrap gap-x-2">
              <dt className="text-zinc-500">Expiration (EDT/EST):</dt>
              <dd className="font-mono text-zinc-800 dark:text-zinc-200">{formatEdt(expires)}</dd>
            </div>
            <div className="flex flex-wrap gap-x-2">
              <dt className="text-zinc-500">Remaining:</dt>
              <dd
                className={`font-mono tabular-nums ${
                  remainingMs != null && remainingMs <= 0
                    ? "text-red-600 dark:text-red-400"
                    : remainingMs != null && remainingMs < 24 * 60 * 60 * 1000
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-zinc-800 dark:text-zinc-200"
                }`}
              >
                {remainingMs != null ? formatRemaining(remainingMs) : "—"}
              </dd>
            </div>
          </>
        ) : (
          <p className="text-zinc-600 dark:text-zinc-400">
            No expiration window configured (TTL {ttlDays === 0 ? "disabled" : `${ttlDays} days`}).
          </p>
        )}
      </dl>
      <p className="mt-3 text-xs text-zinc-500">
        Estimated from connect time + {ttlDays} day TTL (Google Testing apps). Reconnect before expiry.
      </p>
    </div>
  );
}

export default function AdminGmailPage() {
  const flash = useQueryFlash();
  const [connected, setConnected] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState<RefreshTokenInfo | null>(null);
  const [messages, setMessages] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(flash.error);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);
  const timerRef = useRef<number | null>(null);

  const loadStatus = useCallback(async () => {
    const res = await fetch("/api/admin/gmail/status", { cache: "no-store" });
    const data = (await res.json()) as StatusResponse;
    setConnected(Boolean(data.connected));
    setEmail(data.email ?? null);
    setRefreshToken(data.refreshToken ?? null);
    return data;
  }, []);

  const refreshMessages = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/gmail/messages", { cache: "no-store" });
      const data = (await res.json()) as MessagesResponse;
      setConnected(Boolean(data.connected));
      setEmail(data.email ?? null);
      if (data.messages) setMessages(data.messages);
      setError(data.error ?? null);
      setLastChecked(new Date());
    } catch {
      setError("Could not reach the server.");
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      await Promise.all([loadStatus(), refreshMessages()]);
    } finally {
      setLoading(false);
    }
  }, [loadStatus, refreshMessages]);

  useEffect(() => {
    void refresh();
    timerRef.current = window.setInterval(() => void refresh(), POLL_MS);
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, [refresh]);

  const disconnect = useCallback(async () => {
    setDisconnecting(true);
    try {
      await fetch("/api/admin/gmail/disconnect", { method: "POST" });
      setConnected(false);
      setEmail(null);
      setRefreshToken(null);
      setMessages([]);
    } finally {
      setDisconnecting(false);
    }
  }, []);

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">Gmail monitor</h1>
      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
        Connect a Google account to monitor its inbox. This page checks for new mail every minute and
        shows the full JSON for the latest 3 emails while it is open.
      </p>

      {flash.connected && (
        <p className="mt-4 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
          Google account connected.
        </p>
      )}
      {error && (
        <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">
          {error}
        </p>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        {loading ? (
          <span className="text-sm text-zinc-500">Loading…</span>
        ) : connected ? (
          <>
            <span className="text-sm text-zinc-700 dark:text-zinc-300">
              Connected as <strong>{email}</strong>
            </span>
            <a
              href="/api/admin/gmail/auth"
              className="rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Reconnect
            </a>
            <button
              type="button"
              onClick={() => void disconnect()}
              disabled={disconnecting}
              className="rounded-md border border-red-300 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-900/30"
            >
              {disconnecting ? "Disconnecting…" : "Disconnect"}
            </button>
          </>
        ) : (
          <a
            href="/api/admin/gmail/auth"
            className="rounded-md bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 dark:bg-red-600 dark:hover:bg-red-500"
          >
            Connect Google account
          </a>
        )}
      </div>

      {connected && refreshToken && (
        <RefreshTokenClock expiresAt={refreshToken.expiresAt} ttlDays={refreshToken.ttlDays} />
      )}

      {connected && (
        <div className="mt-8">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">Latest emails (JSON)</h2>
            <span className="text-xs text-zinc-500">
              {lastChecked ? `Checked ${lastChecked.toLocaleTimeString()}` : ""}
            </span>
          </div>

          {messages.length === 0 ? (
            <p className="mt-4 text-sm text-zinc-500">No messages found.</p>
          ) : (
            <ul className="mt-4 space-y-6">
              {messages.map((m, i) => {
                const id = typeof m.id === "string" ? m.id : `msg-${i}`;
                return (
                  <li key={id}>
                    <p className="mb-2 text-xs font-medium text-zinc-500">
                      Message {i + 1}
                      {typeof m.id === "string" ? ` · ${m.id}` : ""}
                    </p>
                    <pre className="overflow-x-auto rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-xs leading-relaxed text-zinc-800 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200">
                      {JSON.stringify(m, null, 2)}
                    </pre>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
