"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";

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
    <Card className="mt-4">
      <CardHeader>
        <CardTitle>Refresh token</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="space-y-2 text-sm">
          <div className="flex flex-wrap gap-x-2">
            <dt className="text-muted-foreground">Current time (EDT/EST):</dt>
            <dd className="font-mono">{formatEdt(now)}</dd>
          </div>
          {expires ? (
            <>
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-muted-foreground">Expiration (EDT/EST):</dt>
                <dd className="font-mono">{formatEdt(expires)}</dd>
              </div>
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-muted-foreground">Remaining:</dt>
                <dd
                  className={`font-mono tabular-nums ${
                    remainingMs != null && remainingMs <= 0
                      ? "text-destructive"
                      : remainingMs != null && remainingMs < 24 * 60 * 60 * 1000
                        ? "text-amber-600 dark:text-amber-400"
                        : ""
                  }`}
                >
                  {remainingMs != null ? formatRemaining(remainingMs) : "—"}
                </dd>
              </div>
            </>
          ) : (
            <p className="text-muted-foreground">
              No expiration window configured (TTL {ttlDays === 0 ? "disabled" : `${ttlDays} days`}).
            </p>
          )}
        </dl>
        <p className="mt-3 text-xs text-muted-foreground">
          Estimated from connect time + {ttlDays} day TTL (Google Testing apps). Reconnect before expiry.
        </p>
      </CardContent>
    </Card>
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
      <p className="text-sm text-muted-foreground">
        Connect a Google account to monitor its inbox. This page checks for new mail every minute and
        shows the full JSON for the latest 3 emails while it is open.
      </p>

      {flash.connected && (
        <Alert className="mt-4">
          <AlertDescription>Google account connected.</AlertDescription>
        </Alert>
      )}
      {error && (
        <Alert variant="destructive" className="mt-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        {loading ? (
          <span className="text-sm text-muted-foreground">Loading…</span>
        ) : connected ? (
          <>
            <span className="text-sm">
              Connected as <strong>{email}</strong>
            </span>
            <Badge variant="secondary">Connected</Badge>
            <Button variant="outline" size="sm" render={<a href="/api/admin/gmail/auth" />}>
              Reconnect
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => void disconnect()}
              disabled={disconnecting}
            >
              {disconnecting ? "Disconnecting…" : "Disconnect"}
            </Button>
          </>
        ) : (
          <Button render={<a href="/api/admin/gmail/auth" />}>Connect Google account</Button>
        )}
      </div>

      {connected && refreshToken && (
        <RefreshTokenClock expiresAt={refreshToken.expiresAt} ttlDays={refreshToken.ttlDays} />
      )}

      {connected && (
        <div className="mt-8">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Latest emails (JSON)</h2>
            <span className="text-xs text-muted-foreground">
              {lastChecked ? `Checked ${lastChecked.toLocaleTimeString()}` : ""}
            </span>
          </div>

          <Separator className="my-4" />

          {messages.length === 0 ? (
            <p className="text-sm text-muted-foreground">No messages found.</p>
          ) : (
            <ul className="space-y-6">
              {messages.map((m, i) => {
                const id = typeof m.id === "string" ? m.id : `msg-${i}`;
                return (
                  <li key={id}>
                    <p className="mb-2 text-xs font-medium text-muted-foreground">
                      Message {i + 1}
                      {typeof m.id === "string" ? ` · ${m.id}` : ""}
                    </p>
                    <pre className="overflow-x-auto rounded-lg border border-border bg-muted p-4 text-xs leading-relaxed">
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
