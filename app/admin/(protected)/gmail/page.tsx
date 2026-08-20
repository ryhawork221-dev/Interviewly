"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Filter,
  Inbox,
  Link2Off,
  Mail,
  Plus,
  RefreshCw,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge, badgeVariants } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  type ClassifyFilterField,
  type ClassifyFilterGroup,
  type ClassifyFilters,
  type FieldFilterRules,
  CLASSIFY_MODEL_OPTIONS,
  DEFAULT_CLASSIFY_MODEL,
  DEFAULT_CLASSIFY_PROMPT,
  emptyClassifyFilterGroup,
  emptyClassifyFilters,
  formatClassifyFiltersCode,
  normalizeClassifyFilters,
} from "@/lib/google/classifyFilters";
import { cn } from "@/lib/utils";

const INBOX_DELTA_POLL_MS = 20_000;
const STATUS_POLL_MS = 60_000;
const INBOX_PAGE_SIZE = 40;
const EDT = "America/New_York";
const MAX_DIALOG_FILTER_GROUPS = 20;

const FIELD_META: {
  key: ClassifyFilterField;
  label: string;
  hint: string;
  placeholder: string;
}[] = [
  {
    key: "from",
    label: "From",
    hint: "Sender address / name",
    placeholder: "e.g. @greenhouse.io or noreply@",
  },
  {
    key: "to",
    label: "To",
    hint: "Recipient address",
    placeholder: "e.g. jobs@example.com",
  },
  {
    key: "subject",
    label: "Subject",
    hint: "Subject line",
    placeholder: "e.g. interview|offer",
  },
  {
    key: "content",
    label: "Content",
    hint: "Body + snippet",
    placeholder: "e.g. congratulations|assessment",
  },
];

interface RefreshTokenInfo {
  obtainedAt: string | null;
  expiresAt: string | null;
  ttlDays: number;
}

interface WatchInfo {
  historyId: string | null;
  watchExpiration: number | null;
  watchExpirationIso: string | null;
  classifyFilters: ClassifyFilters;
}

interface AccountStatus {
  email: string;
  updatedAt?: string | Date | null;
  refreshToken: RefreshTokenInfo | null;
  watch: WatchInfo;
}

interface StatusResponse {
  connected: boolean;
  accounts?: AccountStatus[];
  email?: string | null;
  refreshToken?: RefreshTokenInfo | null;
  watch?: WatchInfo | null;
}

interface InboxEmail {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  snippet: string;
  textBody: string;
  htmlBody: string;
  labelName: string;
  reason?: string;
  processedAt: string;
  read: boolean;
}

interface InboxThread {
  threadId: string;
  messages: InboxEmail[];
  latest: InboxEmail;
  unreadCount: number;
}

function normalizeInboxEmail(raw: InboxEmail): InboxEmail {
  return {
    ...raw,
    threadId: raw.threadId?.trim() || raw.id,
    read: raw.read === true,
  };
}

function groupEmailsIntoThreads(emails: InboxEmail[]): InboxThread[] {
  const map = new Map<string, InboxEmail[]>();
  for (const email of emails) {
    const key = email.threadId || email.id;
    const list = map.get(key);
    if (list) list.push(email);
    else map.set(key, [email]);
  }

  const threads: InboxThread[] = [];
  for (const [threadId, messages] of map) {
    const sorted = [...messages].sort(
      (a, b) =>
        new Date(a.processedAt).getTime() - new Date(b.processedAt).getTime()
    );
    const latest = sorted[sorted.length - 1]!;
    threads.push({
      threadId,
      messages: sorted,
      latest,
      unreadCount: sorted.filter((m) => !m.read).length,
    });
  }

  return threads.sort(
    (a, b) =>
      new Date(b.latest.processedAt).getTime() -
      new Date(a.latest.processedAt).getTime()
  );
}

function InboxListSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <ul className="pointer-events-none" aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="flex gap-3 border-b border-border/70 px-3 py-3">
          <Skeleton className="mt-0.5 size-8 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex justify-between gap-2">
              <Skeleton className="h-3.5 w-28" />
              <Skeleton className="h-3 w-10" />
            </div>
            <Skeleton className="h-3.5 w-3/4" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-4 w-16 rounded-full" />
          </div>
        </li>
      ))}
    </ul>
  );
}

function InboxPaneSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <div className="flex w-[18%] min-w-35 flex-col border-r border-border bg-muted/20">
        <div className="border-b border-border px-3 py-2.5">
          <Skeleton className="h-3.5 w-16" />
        </div>
        <div className="space-y-2 p-3">
          <Skeleton className="h-7 w-full" />
          <Skeleton className="h-7 w-full" />
          <Skeleton className="h-7 w-4/5" />
        </div>
      </div>
      <div className="flex w-[32%] min-w-0 flex-col border-r border-border">
        <div className="border-b border-border px-3 py-2.5">
          <Skeleton className="h-3.5 w-24" />
        </div>
        <InboxListSkeleton />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-3 p-5">
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-3 w-40" />
        <div className="mt-4 flex gap-3">
          <Skeleton className="size-8 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-48" />
          </div>
        </div>
        <Skeleton className="mt-2 h-48 w-full" />
      </div>
    </div>
  );
}

function stripReplyPrefix(subject: string): string {
  return subject.replace(/^(re|fw|fwd)\s*:\s*/i, "").trim() || subject;
}

interface InboxResponse {
  connected: boolean;
  email?: string | null;
  emails?: InboxEmail[];
  error?: string;
}

function formatEdt(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: EDT,
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function formatRemaining(ms: number): string {
  if (ms <= 0) return "expired";
  const totalSec = Math.floor(ms / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (d > 0) return `${d}d ${h}h ${m}m ${s}s`;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

/** Under 1h (or already expired) → emphasize with a reddish countdown. */
const TIMEOUT_SOON_MS = 60 * 60 * 1000;

function timeoutClass(ms: number | null): string | undefined {
  if (ms == null) return undefined;
  if (ms <= 0) return "text-destructive";
  if (ms <= TIMEOUT_SOON_MS) return "text-red-600 dark:text-red-400";
  return undefined;
}

function formatRelative(iso: string): string {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const delta = Date.now() - t;
  const min = Math.floor(delta / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day}d ago`;
  return formatEdt(new Date(iso));
}

function displayLabel(name: string): string {
  const cleaned = name.replace(/^AI\//i, "").trim();
  const slash = cleaned.lastIndexOf("/");
  if (slash >= 0) return cleaned.slice(slash + 1).trim() || cleaned;
  return cleaned;
}

function senderName(from: string): string {
  const m = from.match(/^"?([^"<]+)"?\s*</);
  if (m?.[1]?.trim()) return m[1].trim();
  return from.split("@")[0]?.trim() || from || "Unknown";
}

function senderInitials(from: string): string {
  const name = senderName(from);
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || "?";
}

/** datetime-local value from ISO (local timezone). */
function isoToDatetimeLocal(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function datetimeLocalToIso(local: string): string | null {
  if (!local.trim()) return null;
  const t = new Date(local).getTime();
  if (!Number.isFinite(t)) return null;
  return new Date(t).toISOString();
}

function buildEmailSrcDoc(htmlBody: string, opts?: { autoHeight?: boolean }): string {
  const body = htmlBody.trim() || "<p style='color:#888'>No content</p>";
  const rootHeight = opts?.autoHeight ? "auto" : "100%";
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><base target="_blank" rel="noopener noreferrer"><style>
    html,body{margin:0;padding:0;background:#fff;color:#111;font:14px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;height:${rootHeight};}
    body{padding:16px 20px;box-sizing:border-box;}
    img{max-width:100%;height:auto;}
    a{color:#1a73e8;}
    pre{white-space:pre-wrap;word-break:break-word;}
    table{max-width:100%;}
  </style></head><body>${body}</body></html>`;
}

function EmailHtmlFrame({
  html,
  autoHeight = false,
}: {
  html: string;
  autoHeight?: boolean;
}) {
  const srcDoc = useMemo(
    () => buildEmailSrcDoc(html, { autoHeight }),
    [html, autoHeight]
  );
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(160);

  const syncHeight = useCallback(() => {
    if (!autoHeight) return;
    const iframe = iframeRef.current;
    if (!iframe) return;
    try {
      const doc = iframe.contentDocument;
      const next = Math.max(
        doc?.body?.scrollHeight ?? 0,
        doc?.documentElement?.scrollHeight ?? 0,
        80
      );
      setHeight(next);
    } catch {
      // sandbox / cross-origin — keep previous height
    }
  }, [autoHeight]);

  useEffect(() => {
    if (!autoHeight) return;
    const iframe = iframeRef.current;
    if (!iframe) return;
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => syncHeight())
        : null;
    const onLoad = () => {
      syncHeight();
      try {
        const body = iframe.contentDocument?.body;
        if (body && ro) ro.observe(body);
      } catch {
        // ignore
      }
    };
    iframe.addEventListener("load", onLoad);
    syncHeight();
    return () => {
      iframe.removeEventListener("load", onLoad);
      ro?.disconnect();
    };
  }, [autoHeight, srcDoc, syncHeight]);

  return (
    <iframe
      ref={iframeRef}
      title="Email content"
      sandbox="allow-popups allow-popups-to-escape-sandbox allow-same-origin"
      srcDoc={srcDoc}
      style={autoHeight ? { height } : undefined}
      className={cn(
        "w-full border-0 bg-white",
        autoHeight ? "block" : "h-full min-h-0 flex-1"
      )}
    />
  );
}

function CompactChipInput({
  patterns,
  tone,
  placeholder,
  disabled,
  onAdd,
  onRemove,
}: {
  patterns: string[];
  tone: "include" | "exclude";
  placeholder: string;
  disabled?: boolean;
  onAdd: (value: string) => void;
  onRemove: (value: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const next = draft.trim();
    if (!next) return;
    onAdd(next);
    setDraft("");
  };

  return (
    <div className="min-w-0 flex-1 space-y-1">
      <div className="flex min-h-7 flex-wrap items-center gap-1">
        {patterns.map((pat) => (
          <Badge
            key={`${tone}-${pat}`}
            variant="secondary"
            className={cn(
              "h-5 gap-0.5 pr-0.5 font-mono text-[10px]",
              tone === "exclude" && "bg-rose-500/10 text-rose-700 dark:text-rose-400"
            )}
          >
            {tone === "exclude" ? "≠" : ""}
            {pat}
            <button
              type="button"
              className="rounded-sm p-0.5 hover:bg-muted"
              onClick={() => onRemove(pat)}
              disabled={disabled}
              aria-label={`Remove ${pat}`}
            >
              <X className="size-2.5" />
            </button>
          </Badge>
        ))}
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          onBlur={() => {
            if (draft.trim()) add();
          }}
          placeholder={placeholder}
          disabled={disabled}
          className="h-6 min-w-24 flex-1 border-0 bg-transparent px-1 text-[11px] shadow-none focus-visible:ring-0"
        />
      </div>
    </div>
  );
}

function CompactFieldRow({
  label,
  rules,
  placeholder,
  disabled,
  onChange,
}: {
  label: string;
  rules: FieldFilterRules;
  placeholder: string;
  disabled?: boolean;
  onChange: (next: FieldFilterRules) => void;
}) {
  const add = (list: "include" | "exclude", value: string) => {
    const trimmed = value.trim();
    if (!trimmed || rules[list].includes(trimmed)) return;
    onChange({ ...rules, [list]: [...rules[list], trimmed] });
  };
  const remove = (list: "include" | "exclude", value: string) => {
    onChange({ ...rules, [list]: rules[list].filter((p) => p !== value) });
  };

  return (
    <div className="grid grid-cols-[52px_1fr_1fr] items-start gap-1.5 border-b border-border/60 py-1.5 last:border-b-0">
      <span className="pt-1 text-[11px] font-medium text-muted-foreground">{label}</span>
      <CompactChipInput
        patterns={rules.include}
        tone="include"
        placeholder={`+ ${placeholder}`}
        disabled={disabled}
        onAdd={(v) => add("include", v)}
        onRemove={(v) => remove("include", v)}
      />
      <CompactChipInput
        patterns={rules.exclude}
        tone="exclude"
        placeholder={`≠ ${placeholder}`}
        disabled={disabled}
        onAdd={(v) => add("exclude", v)}
        onRemove={(v) => remove("exclude", v)}
      />
    </div>
  );
}

function FilterGroupCard({
  index,
  group,
  canRemove,
  disabled,
  onChange,
  onRemove,
}: {
  index: number;
  group: ClassifyFilterGroup;
  canRemove: boolean;
  disabled?: boolean;
  onChange: (next: ClassifyFilterGroup) => void;
  onRemove: () => void;
}) {
  const setField = (field: ClassifyFilterField, rules: FieldFilterRules) => {
    onChange({ ...group, [field]: rules });
  };

  return (
    <section className="rounded-lg border border-border bg-background">
      <div className="flex items-center justify-between gap-2 border-b border-border px-2.5 py-1.5">
        <div className="flex items-center gap-2">
          <span className="flex size-5 items-center justify-center rounded-full bg-muted text-[10px] font-semibold">
            {index + 1}
          </span>
          <span className="text-xs font-medium">Filter {index + 1}</span>
          <span className="text-[10px] text-muted-foreground">AND</span>
        </div>
        {canRemove && (
          <button
            type="button"
            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive"
            disabled={disabled}
            onClick={onRemove}
            aria-label={`Remove filter ${index + 1}`}
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>

      <div className="px-2.5 py-1">
        <div className="grid grid-cols-[52px_1fr_1fr] gap-1.5 pb-1 text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
          <span />
          <span>Include</span>
          <span>Exclude</span>
        </div>
        {FIELD_META.map((meta) => (
          <CompactFieldRow
            key={meta.key}
            label={meta.label}
            rules={group[meta.key]}
            placeholder={meta.key}
            disabled={disabled}
            onChange={(rules) => setField(meta.key, rules)}
          />
        ))}
        <div className="grid grid-cols-[52px_1fr] items-center gap-1.5 py-1.5">
          <span className="text-[11px] font-medium text-muted-foreground">After</span>
          <div className="flex items-center gap-1">
            <Input
              id={`watch-time-after-${index}`}
              type="datetime-local"
              value={isoToDatetimeLocal(group.timeAfter)}
              onChange={(e) =>
                onChange({
                  ...group,
                  timeAfter: datetimeLocalToIso(e.target.value),
                })
              }
              disabled={disabled}
              className="h-7 text-[11px]"
            />
            {group.timeAfter && (
              <button
                type="button"
                className="rounded p-1 text-muted-foreground hover:bg-muted"
                disabled={disabled}
                onClick={() => onChange({ ...group, timeAfter: null })}
                aria-label="Clear after"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function FilterCodePreview({ filters }: { filters: ClassifyFilters }) {
  const code = useMemo(() => formatClassifyFiltersCode(filters), [filters]);
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-border bg-zinc-950 text-zinc-100">
      <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-2">
        <span className="text-[11px] font-medium tracking-wide text-zinc-400 uppercase">
          Logic
        </span>
        <span className="text-[10px] text-zinc-500">live preview</span>
      </div>
      <pre className="min-h-0 flex-1 overflow-auto p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-zinc-200">
        {code}
      </pre>
    </div>
  );
}

function filtersForDialog(raw: unknown): ClassifyFilters {
  const normalized = normalizeClassifyFilters(raw);
  return {
    ...normalized,
    groups:
      normalized.groups.length > 0
        ? normalized.groups
        : [emptyClassifyFilterGroup()],
  };
}

function useQueryFlash(): { connected: boolean; email: string | null; error: string | null } {
  const [state] = useState(() => {
    if (typeof window === "undefined") {
      return { connected: false, email: null as string | null, error: null as string | null };
    }
    const params = new URLSearchParams(window.location.search);
    return {
      connected: params.get("connected") === "1",
      email: params.get("email"),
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

export default function AdminGmailPage() {
  const flash = useQueryFlash();
  const [accounts, setAccounts] = useState<AccountStatus[]>([]);
  const [selectedEmail, setSelectedEmail] = useState<string | null>(null);
  const [emails, setEmails] = useState<InboxEmail[]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [expandedMessageIds, setExpandedMessageIds] = useState<Set<string>>(
    () => new Set()
  );
  const [loading, setLoading] = useState(true);
  const [inboxLoading, setInboxLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(flash.error);
  const [connectedNotice, setConnectedNotice] = useState<{
    email: string | null;
  } | null>(flash.connected ? { email: flash.email } : null);
  const [oauthConnecting, setOauthConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [startingWatch, setStartingWatch] = useState(false);
  const [stoppingWatch, setStoppingWatch] = useState(false);
  const [now, setNow] = useState(() => new Date());

  const [watchDialogOpen, setWatchDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState<"watch" | "filters">("watch");
  const [dialogAccountEmail, setDialogAccountEmail] = useState<string | null>(null);
  const [dialogFilters, setDialogFilters] = useState<ClassifyFilters>(() =>
    filtersForDialog(null)
  );
  const [filterDialogTab, setFilterDialogTab] = useState<"openai" | "fields">("fields");
  const [savingFilters, setSavingFilters] = useState(false);

  const selectedAccount = useMemo(() => {
    if (selectedEmail) {
      const found = accounts.find((a) => a.email === selectedEmail);
      if (found) return found;
    }
    return accounts[0] ?? null;
  }, [accounts, selectedEmail]);

  const connected = accounts.length > 0;
  const email = selectedAccount?.email ?? null;
  const watch = selectedAccount?.watch ?? null;

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const watchExpires = watch?.watchExpirationIso ? new Date(watch.watchExpirationIso) : null;
  const watchRemainingMs = watchExpires ? watchExpires.getTime() - now.getTime() : null;
  const watchActive = watchRemainingMs != null && watchRemainingMs > 0;

  const threads = useMemo(() => groupEmailsIntoThreads(emails), [emails]);

  const selectedThread = useMemo(() => {
    if (selectedThreadId) {
      const found = threads.find((t) => t.threadId === selectedThreadId);
      if (found) return found;
    }
    return threads[0] ?? null;
  }, [threads, selectedThreadId]);

  // Multi-message threads: expand latest by default when switching threads.
  useEffect(() => {
    if (!selectedThread) {
      setExpandedMessageIds(new Set());
      return;
    }
    setExpandedMessageIds(new Set([selectedThread.latest.id]));
  }, [selectedThread?.threadId]);

  const toggleMessageExpanded = useCallback((messageId: string) => {
    setExpandedMessageIds((prev) => {
      const next = new Set(prev);
      if (next.has(messageId)) next.delete(messageId);
      else next.add(messageId);
      return next;
    });
  }, []);

  const newestProcessedAt = emails[0]?.processedAt;

  const openWatchDialog = useCallback(
    (accountEmail?: string | null) => {
      const target =
        accountEmail?.trim() ||
        selectedEmail ||
        accounts[0]?.email ||
        null;
      if (target) setSelectedEmail(target);
      setDialogAccountEmail(target);
      const acct = accounts.find((a) => a.email === target) ?? selectedAccount;
      setDialogMode("watch");
      setFilterDialogTab("fields");
      setDialogFilters(filtersForDialog(acct?.watch.classifyFilters));
      setWatchDialogOpen(true);
    },
    [accounts, selectedAccount, selectedEmail]
  );

  const openFiltersDialog = useCallback(
    (accountEmail?: string | null) => {
      const target =
        accountEmail?.trim() ||
        selectedEmail ||
        accounts[0]?.email ||
        null;
      if (target) setSelectedEmail(target);
      setDialogAccountEmail(target);
      const acct = accounts.find((a) => a.email === target) ?? selectedAccount;
      setDialogMode("filters");
      setFilterDialogTab("fields");
      setDialogFilters(filtersForDialog(acct?.watch.classifyFilters));
      setWatchDialogOpen(true);
    },
    [accounts, selectedAccount, selectedEmail]
  );

  const updateDialogGroup = useCallback((index: number, next: ClassifyFilterGroup) => {
    setDialogFilters((prev) => ({
      ...prev,
      groups: prev.groups.map((g, i) => (i === index ? next : g)),
    }));
  }, []);

  const removeDialogGroup = useCallback((index: number) => {
    setDialogFilters((prev) => {
      const groups = prev.groups.filter((_, i) => i !== index);
      return {
        ...prev,
        groups: groups.length > 0 ? groups : [emptyClassifyFilterGroup()],
      };
    });
  }, []);

  const addDialogGroup = useCallback(() => {
    setDialogFilters((prev) =>
      prev.groups.length >= MAX_DIALOG_FILTER_GROUPS
        ? prev
        : { ...prev, groups: [...prev.groups, emptyClassifyFilterGroup()] }
    );
  }, []);

  const setMessagesRead = useCallback(async (messageIds: string[], read: boolean) => {
    const ids = [...new Set(messageIds.filter(Boolean))];
    if (ids.length === 0) return;
    setEmails((prev) =>
      prev.map((e) => (ids.includes(e.id) ? { ...e, read } : e))
    );
    try {
      await fetch("/api/admin/gmail/inbox/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageIds: ids, read }),
      });
    } catch {
      // Keep optimistic UI; next refresh will reconcile.
    }
  }, []);

  const selectThread = useCallback(
    (thread: InboxThread, messageId?: string) => {
      const targetId = messageId ?? thread.latest.id;
      setSelectedThreadId(thread.threadId);
      setSelectedId(targetId);
      const unreadIds = thread.messages.filter((m) => !m.read).map((m) => m.id);
      if (unreadIds.length > 0) void setMessagesRead(unreadIds, true);
    },
    [setMessagesRead]
  );

  const loadStatus = useCallback(async () => {
    const res = await fetch("/api/admin/gmail/status", { cache: "no-store" });
    const data = (await res.json()) as StatusResponse;
    const nextAccounts: AccountStatus[] = (data.accounts ?? []).map((a) => ({
      email: a.email,
      updatedAt: a.updatedAt ?? null,
      refreshToken: a.refreshToken ?? null,
      watch: {
        ...a.watch,
        classifyFilters: normalizeClassifyFilters(a.watch?.classifyFilters),
      },
    }));
    // Legacy single-account response fallback.
    if (nextAccounts.length === 0 && data.email) {
      nextAccounts.push({
        email: data.email,
        updatedAt: null,
        refreshToken: data.refreshToken ?? null,
        watch: data.watch
          ? {
              ...data.watch,
              classifyFilters: normalizeClassifyFilters(data.watch.classifyFilters),
            }
          : {
              historyId: null,
              watchExpiration: null,
              watchExpirationIso: null,
              classifyFilters: emptyClassifyFilters(),
            },
      });
    }
    setAccounts(nextAccounts);
    setSelectedEmail((prev) => {
      if (prev && nextAccounts.some((a) => a.email === prev)) return prev;
      return nextAccounts[0]?.email ?? null;
    });
    return data;
  }, []);

  const loadInbox = useCallback(
    async (opts?: { silent?: boolean; since?: string; monitor?: string | null }) => {
      if (!opts?.silent) setInboxLoading(true);
      try {
        const params = new URLSearchParams();
        params.set("limit", String(INBOX_PAGE_SIZE));
        if (opts?.since) params.set("since", opts.since);
        const monitor = opts?.monitor ?? selectedEmail;
        if (monitor) params.set("monitors", monitor);
        const res = await fetch(`/api/admin/gmail/inbox?${params}`, { cache: "no-store" });
        const data = (await res.json()) as InboxResponse;
        if (data.error) setError(data.error);

        const next = (data.emails ?? []).map(normalizeInboxEmail);
        if (opts?.since) {
          if (next.length === 0) return;
          setEmails((prev) => {
            const seen = new Set(prev.map((e) => e.id));
            const merged = [...next.filter((e) => !seen.has(e.id)), ...prev];
            return merged.slice(0, 200);
          });
          setSelectedThreadId((prev) => prev ?? next[0]?.threadId ?? null);
          setSelectedId((prev) => prev ?? next[0]?.id ?? null);
        } else {
          setEmails(next);
          setSelectedThreadId((prev) => {
            if (prev && next.some((e) => e.threadId === prev)) return prev;
            return next[0]?.threadId ?? null;
          });
          setSelectedId((prev) => {
            if (prev && next.some((e) => e.id === prev)) return prev;
            return next[0]?.id ?? null;
          });
        }
      } catch {
        setError("Could not load webhook inbox.");
      } finally {
        setInboxLoading(false);
      }
    },
    [selectedEmail]
  );

  const connectGoogleAccount = useCallback(() => {
    if (oauthConnecting) return;
    const width = 520;
    const height = 720;
    const left = Math.round(window.screenX + Math.max(0, (window.outerWidth - width) / 2));
    const top = Math.round(window.screenY + Math.max(0, (window.outerHeight - height) / 2));
    const popup = window.open(
      "/api/admin/gmail/auth?popup=1",
      "gmail-oauth",
      `popup=yes,width=${width},height=${height},left=${left},top=${top}`
    );
    if (!popup) {
      window.location.href = "/api/admin/gmail/auth";
      return;
    }

    setOauthConnecting(true);
    setError(null);

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearInterval(closedTimer);
      window.removeEventListener("message", onMessage);
      setOauthConnecting(false);
      try {
        popup.close();
      } catch {
        // ignore
      }
    };

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as {
        type?: string;
        connected?: boolean;
        email?: string;
        error?: string;
      } | null;
      if (!data || data.type !== "gmail-oauth") return;
      finish();
      if (data.error) {
        setConnectedNotice(null);
        setError(data.error);
        return;
      }
      if (data.connected) {
        const connectedEmail = data.email?.trim() || null;
        setConnectedNotice({ email: connectedEmail });
        void (async () => {
          await loadStatus();
          if (connectedEmail) {
            setSelectedEmail(connectedEmail);
            await loadInbox({ monitor: connectedEmail });
          }
        })();
      }
    };

    window.addEventListener("message", onMessage);
    const closedTimer = window.setInterval(() => {
      if (popup.closed) finish();
    }, 400);
  }, [oauthConnecting, loadStatus, loadInbox]);

  const deleteMessages = useCallback(
    async (messageIds: string[], label: string) => {
      const ids = [...new Set(messageIds.filter(Boolean))];
      if (ids.length === 0) return;
      const noun = ids.length === 1 ? "this email" : `these ${ids.length} emails`;
      if (!confirm(`Delete ${noun} from the webhook inbox?${label ? `\n\n${label}` : ""}`)) {
        return;
      }
      setDeleting(true);
      const idSet = new Set(ids);
      setEmails((prev) => prev.filter((e) => !idSet.has(e.id)));
      setSelectedId((prev) => (prev && idSet.has(prev) ? null : prev));
      try {
        const res = await fetch("/api/admin/gmail/inbox/delete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messageIds: ids }),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok || data.error) {
          setError(data.error || "Failed to delete email.");
          await loadInbox({ silent: true });
        }
      } catch {
        setError("Failed to delete email.");
        await loadInbox({ silent: true });
      } finally {
        setDeleting(false);
      }
    },
    [loadInbox]
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const status = await loadStatus();
        if (cancelled) return;
        if (status.connected) await loadInbox({ silent: true });
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadStatus, loadInbox]);

  useEffect(() => {
    if (!connected || !watchActive) return;
    const id = window.setInterval(() => {
      void loadInbox({ silent: true, since: newestProcessedAt });
    }, INBOX_DELTA_POLL_MS);
    return () => window.clearInterval(id);
  }, [connected, watchActive, newestProcessedAt, loadInbox]);

  useEffect(() => {
    if (!connected) return;
    const id = window.setInterval(() => void loadStatus(), STATUS_POLL_MS);
    return () => window.clearInterval(id);
  }, [connected, loadStatus]);

  // Reload inbox when switching monitor accounts.
  useEffect(() => {
    if (!selectedEmail || loading) return;
    void loadInbox({ monitor: selectedEmail });
  }, [selectedEmail]); // eslint-disable-line react-hooks/exhaustive-deps -- intentional: switch only

  const disconnect = useCallback(
    async (accountEmail?: string | null) => {
      const target = accountEmail?.trim() || email;
      if (!target) return;
      if (!confirm(`Disconnect ${target}? Watch will stop for this mailbox.`)) return;
      setDisconnecting(true);
      try {
        await fetch("/api/admin/gmail/disconnect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: target }),
        });
        setAccounts((prev) => prev.filter((a) => a.email !== target));
        setSelectedEmail((prev) => (prev === target ? null : prev));
        if (selectedEmail === target || !selectedEmail) {
          setEmails([]);
          setSelectedThreadId(null);
          setSelectedId(null);
        }
        await loadStatus();
      } finally {
        setDisconnecting(false);
      }
    },
    [email, loadStatus, selectedEmail]
  );

  const confirmStartWatch = useCallback(async () => {
    const target = dialogAccountEmail || email;
    if (!target) return;
    setStartingWatch(true);
    setError(null);
    try {
      const payload = normalizeClassifyFilters(dialogFilters);
      const res = await fetch("/api/admin/gmail/watch/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: target, classifyFilters: payload }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || data.ok === false) {
        setError(data.error ?? "Failed to start watch");
        return;
      }
      setWatchDialogOpen(false);
      await loadStatus();
    } catch {
      setError("Could not start Gmail watch.");
    } finally {
      setStartingWatch(false);
    }
  }, [dialogAccountEmail, dialogFilters, email, loadStatus]);

  const confirmSaveFilters = useCallback(async () => {
    const target = dialogAccountEmail || email;
    if (!target) return;
    setSavingFilters(true);
    setError(null);
    try {
      const payload = normalizeClassifyFilters(dialogFilters);
      const res = await fetch("/api/admin/gmail/filters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: target, classifyFilters: payload }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || data.ok === false) {
        setError(data.error ?? "Failed to save filters");
        return;
      }
      setWatchDialogOpen(false);
      await loadStatus();
    } catch {
      setError("Could not save filters.");
    } finally {
      setSavingFilters(false);
    }
  }, [dialogAccountEmail, dialogFilters, email, loadStatus]);

  const confirmDialog = useCallback(async () => {
    if (dialogMode === "filters") {
      await confirmSaveFilters();
      return;
    }
    await confirmStartWatch();
  }, [dialogMode, confirmSaveFilters, confirmStartWatch]);

  const stopWatch = useCallback(
    async (accountEmail?: string | null) => {
      const target = accountEmail?.trim() || email;
      if (!target) return;
      if (target !== email) setSelectedEmail(target);
      setStoppingWatch(true);
      setError(null);
      try {
        const res = await fetch("/api/admin/gmail/watch/stop", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: target }),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok || data.ok === false) setError(data.error ?? "Failed to stop watch");
        await loadStatus();
      } catch {
        setError("Could not stop Gmail watch.");
      } finally {
        setStoppingWatch(false);
      }
    },
    [email, loadStatus]
  );

  const watchBusy = startingWatch || stoppingWatch || savingFilters;
  const dialogBusy = startingWatch || savingFilters;

  return (
    <div
      className={cn(
        "mx-auto flex max-h-full min-h-0 w-full max-w-400 flex-col px-3 py-4 sm:px-4 lg:px-6",
        !loading && "h-full overflow-hidden",
      )}
    >
      {(connectedNotice || error) && (
        <div className="mb-3 space-y-2">
          {connectedNotice && (
            <Alert>
              <AlertDescription>
                {connectedNotice.email
                  ? `Connected ${connectedNotice.email}. Start watch on that mailbox so new mail is labeled.`
                  : "Google connected. Start watch so new mail is labeled."}
              </AlertDescription>
            </Alert>
          )}
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </div>
      )}

      {loading ? (
        <InboxPaneSkeleton />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-sm">
          <ResizablePanelGroup orientation="horizontal" className="min-h-0 flex-1">
            <ResizablePanel defaultSize="26%" minSize="18%" maxSize="40%">
              <div className="flex h-full min-h-0 flex-col border-r border-border">
                <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Mail className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate text-xs font-medium">Accounts</span>
                    <span className="text-[10px] tabular-nums text-muted-foreground">
                      {accounts.length}
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2"
                    onClick={() => void loadInbox()}
                    disabled={inboxLoading || !email}
                    title="Refresh inbox"
                  >
                    <RefreshCw
                      className={cn("size-3.5", inboxLoading && "animate-spin")}
                    />
                  </Button>
                </div>
                <ScrollArea className="min-h-0 flex-1">
                  {accounts.length === 0 ? (
                    <div className="px-3 py-6 text-center">
                      <p className="text-xs text-muted-foreground">No accounts connected</p>
                    </div>
                  ) : (
                  <ul>
                    {accounts.map((account) => {
                      const active = account.email === email;
                      const acctWatchMs = account.watch.watchExpirationIso
                        ? new Date(account.watch.watchExpirationIso).getTime() -
                          now.getTime()
                        : null;
                      const acctWatchOn = acctWatchMs != null && acctWatchMs > 0;
                      const acctTokenExpires = account.refreshToken?.expiresAt
                        ? new Date(account.refreshToken.expiresAt)
                        : null;
                      const acctTokenMs = acctTokenExpires
                        ? acctTokenExpires.getTime() - now.getTime()
                        : null;
                      const acctFilters = normalizeClassifyFilters(
                        account.watch.classifyFilters
                      );
                      const acctFilterCount = acctFilters.groups.length;
                      const acctBusy =
                        active && (startingWatch || stoppingWatch || disconnecting);
                      return (
                        <li
                          key={account.email}
                          className={cn(
                            "border-b border-border/70 px-3 py-2.5",
                            active && "bg-muted/50"
                          )}
                        >
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedEmail(account.email)}
                              className="min-w-0 flex-1 truncate text-left text-xs font-medium leading-none"
                              title={account.email}
                            >
                              {account.email}
                            </button>
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                disabled={oauthConnecting}
                                className={cn(
                                  badgeVariants({ variant: "secondary" }),
                                  "h-5 cursor-pointer px-2 text-[10px] disabled:pointer-events-none disabled:opacity-50"
                                )}
                                onClick={() => connectGoogleAccount()}
                              >
                                <RefreshCw className="size-2.5" />
                                {oauthConnecting ? "…" : "Reconnect"}
                              </button>
                              <button
                                type="button"
                                disabled={acctBusy}
                                className={cn(
                                  badgeVariants({ variant: "outline" }),
                                  "h-5 cursor-pointer px-2 text-[10px] disabled:pointer-events-none disabled:opacity-50"
                                )}
                                onClick={() => void disconnect(account.email)}
                              >
                                <Link2Off className="size-2.5" />
                                {active && disconnecting ? "…" : "Disconnect"}
                              </button>
                            </div>
                          </div>
                          <div className="mt-2 flex items-end gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedEmail(account.email)}
                              className="min-w-0 flex-1 text-left"
                            >
                              <div className="grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-[10px] leading-snug">
                                <span className="text-muted-foreground">OAuth</span>
                                <span
                                  className={cn(
                                    "min-w-0 tabular-nums",
                                    timeoutClass(acctTokenMs)
                                  )}
                                >
                                  {acctTokenMs != null
                                    ? formatRemaining(acctTokenMs)
                                    : "unknown"}
                                </span>
                                <span className="text-muted-foreground">Watch</span>
                                <span
                                  className={cn(
                                    "min-w-0 tabular-nums",
                                    acctWatchOn
                                      ? timeoutClass(acctWatchMs)
                                      : "text-muted-foreground"
                                  )}
                                >
                                  {acctWatchOn && acctWatchMs != null
                                    ? formatRemaining(acctWatchMs)
                                    : "off"}
                                </span>
                                {acctWatchOn ? (
                                  <>
                                    <span className="text-muted-foreground">Filters</span>
                                    <span className="min-w-0 truncate">
                                      {acctFilterCount === 0
                                        ? `all · ${acctFilters.model}`
                                        : `${acctFilterCount} · ${acctFilters.model}`}
                                    </span>
                                  </>
                                ) : null}
                              </div>
                            </button>
                            <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={watchBusy}
                                className={cn(
                                  badgeVariants({
                                    variant: acctWatchOn ? "outline" : "default",
                                  }),
                                  "h-5 cursor-pointer px-2 text-[10px] disabled:pointer-events-none disabled:opacity-50"
                                )}
                                onClick={() => {
                                  if (acctWatchOn) void stopWatch(account.email);
                                  else openWatchDialog(account.email);
                                }}
                              >
                                {acctWatchOn ? (
                                  <>
                                    <Square className="size-2.5" />
                                    {active && stoppingWatch ? "…" : "Stop"}
                                  </>
                                ) : active && startingWatch ? (
                                  "…"
                                ) : (
                                  "Start"
                                )}
                              </button>
                              {acctWatchOn ? (
                                <button
                                  type="button"
                                  disabled={watchBusy}
                                  className={cn(
                                    badgeVariants({ variant: "secondary" }),
                                    "h-5 cursor-pointer px-2 text-[10px] disabled:pointer-events-none disabled:opacity-50"
                                  )}
                                  onClick={() => openFiltersDialog(account.email)}
                                >
                                  <Filter className="size-2.5" />
                                  Filters
                                  {acctFilterCount > 0 ? ` · ${acctFilterCount}` : ""}
                                </button>
                              ) : null}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  )}
                  <div className="flex flex-col items-center gap-1.5 px-3 py-3 text-center">
                    <p className="text-[10px] leading-snug text-muted-foreground">
                      {accounts.length === 0
                        ? "Authorize a mailbox to watch and label inbound mail"
                        : "Authorize another mailbox to watch and label"}
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      disabled={oauthConnecting}
                      onClick={() => connectGoogleAccount()}
                    >
                      <Plus className="size-3.5" />
                      {oauthConnecting
                        ? "Connecting…"
                        : accounts.length === 0
                          ? "Connect Google account"
                          : "Add account"}
                    </Button>
                  </div>
                </ScrollArea>
              </div>
            </ResizablePanel>

            <ResizableHandle withHandle />

            <ResizablePanel defaultSize="28%" minSize="18%">
              <div className="flex h-full min-h-0 flex-col">
                <ScrollArea className="min-h-0 flex-1">
                  {inboxLoading && emails.length === 0 ? (
                    <InboxListSkeleton />
                  ) : threads.length === 0 ? (
                    <div className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center">
                      <Inbox className="size-8 text-muted-foreground/40" />
                      <p className="text-sm font-medium">No webhook mail yet</p>
                      <p className="text-xs text-muted-foreground">
                        New Inbox messages show up here after Pub/Sub hits the webhook and OpenAI
                        classifies them.
                      </p>
                    </div>
                  ) : (
                    <ul>
                      {threads.map((thread) => {
                        const item = thread.latest;
                        const active = selectedThread?.threadId === thread.threadId;
                        const count = thread.messages.length;
                        const unread = thread.unreadCount > 0;
                        return (
                          <li key={thread.threadId}>
                            <button
                              type="button"
                              onClick={() => selectThread(thread)}
                              className={cn(
                                "flex w-full gap-3 border-b border-border/70 px-3 py-3 text-left transition-colors",
                                active ? "bg-muted" : "hover:bg-muted/50",
                                !unread && "opacity-70"
                              )}
                            >
                              <div className="relative mt-0.5">
                                <Avatar size="sm">
                                  <AvatarFallback className="text-[10px]">
                                    {senderInitials(item.from)}
                                  </AvatarFallback>
                                </Avatar>
                                {unread && (
                                  <span className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-blue-500" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-baseline justify-between gap-2">
                                  <span
                                    className={cn(
                                      "truncate text-sm",
                                      unread ? "font-semibold" : "font-normal text-muted-foreground"
                                    )}
                                  >
                                    {senderName(item.from)}
                                    {count > 1 ? (
                                      <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">
                                        · {count}
                                      </span>
                                    ) : null}
                                  </span>
                                  <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                                    {formatRelative(item.processedAt)}
                                  </span>
                                </div>
                                <p
                                  className={cn(
                                    "truncate text-sm",
                                    unread ? "font-medium" : "text-muted-foreground"
                                  )}
                                >
                                  {stripReplyPrefix(item.subject)}
                                </p>
                                <p
                                  className={cn(
                                    "mt-0.5 line-clamp-1 text-xs",
                                    unread ? "text-muted-foreground" : "text-muted-foreground/70"
                                  )}
                                >
                                  {item.snippet || "No preview"}
                                </p>
                                <div className="mt-1.5 flex flex-wrap gap-1">
                                  <Badge variant="secondary" className="text-[10px]">
                                    {displayLabel(item.labelName)}
                                  </Badge>
                                  {count > 1 && (
                                    <Badge variant="outline" className="text-[10px]">
                                      Thread
                                    </Badge>
                                  )}
                                  {unread && (
                                    <Badge variant="outline" className="text-[10px]">
                                      {thread.unreadCount} unread
                                    </Badge>
                                  )}
                                </div>
                              </div>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </ScrollArea>
              </div>
            </ResizablePanel>

            <ResizableHandle withHandle />

            <ResizablePanel defaultSize="48%" minSize="28%">
              <div className="flex h-full min-h-0 flex-col bg-background">
                {selectedThread ? (
                  <>
                    <div className="shrink-0 border-b border-border px-5 pt-4 pb-3">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <h2 className="text-lg font-semibold leading-snug">
                            {stripReplyPrefix(selectedThread.latest.subject)}
                          </h2>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {selectedThread.messages.length} message
                            {selectedThread.messages.length === 1 ? "" : "s"} in thread
                            {selectedThread.unreadCount > 0
                              ? ` · ${selectedThread.unreadCount} unread`
                              : ""}
                            {selectedThread.latest.labelName
                              ? ` · ${displayLabel(selectedThread.latest.labelName)}`
                              : ""}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          {selectedThread.unreadCount > 0 ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                void setMessagesRead(
                                  selectedThread.messages.map((m) => m.id),
                                  true
                                )
                              }
                            >
                              <Eye className="size-3.5" />
                              Mark read
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                void setMessagesRead(
                                  selectedThread.messages.map((m) => m.id),
                                  false
                                )
                              }
                            >
                              <EyeOff className="size-3.5" />
                              Mark unread
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={deleting}
                            onClick={() =>
                              void deleteMessages(
                                selectedThread.messages.map((m) => m.id),
                                stripReplyPrefix(selectedThread.latest.subject)
                              )
                            }
                          >
                            <Trash2 className="size-3.5" />
                            Delete
                          </Button>
                        </div>
                      </div>
                    </div>

                    <div className="min-h-0 flex-1 overflow-y-auto">
                      {selectedThread.messages.map((msg) => {
                        const isRead = msg.read;
                        const only = selectedThread.messages.length === 1;
                        const expanded = only || expandedMessageIds.has(msg.id);
                        return (
                          <article
                            key={msg.id}
                            id={`msg-${msg.id}`}
                            className={cn(
                              "border-b border-border last:border-b-0",
                              isRead && !expanded && "opacity-70"
                            )}
                          >
                            <div className="flex w-full items-start gap-2 px-4 py-3 sm:px-5">
                              {!only && (
                                <button
                                  type="button"
                                  className="mt-1 shrink-0 rounded-md p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                                  aria-expanded={expanded}
                                  aria-label={expanded ? "Collapse message" : "Expand message"}
                                  onClick={() => toggleMessageExpanded(msg.id)}
                                >
                                  {expanded ? (
                                    <ChevronDown className="size-4" />
                                  ) : (
                                    <ChevronRight className="size-4" />
                                  )}
                                </button>
                              )}
                              <button
                                type="button"
                                className="mt-0.5 shrink-0"
                                onClick={() =>
                                  only ? undefined : toggleMessageExpanded(msg.id)
                                }
                              >
                                <Avatar size="sm">
                                  <AvatarFallback className="text-[10px]">
                                    {senderInitials(msg.from)}
                                  </AvatarFallback>
                                </Avatar>
                              </button>
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-baseline justify-between gap-2">
                                  <button
                                    type="button"
                                    className="min-w-0 text-left"
                                    onClick={() =>
                                      only ? undefined : toggleMessageExpanded(msg.id)
                                    }
                                  >
                                    <p
                                      className={cn(
                                        "truncate text-sm",
                                        isRead ? "font-medium" : "font-semibold"
                                      )}
                                    >
                                      {senderName(msg.from)}
                                      {!isRead && (
                                        <span className="ml-2 inline-block size-1.5 rounded-full bg-blue-500 align-middle" />
                                      )}
                                    </p>
                                    <p className="truncate text-xs text-muted-foreground">
                                      {msg.from}
                                    </p>
                                    {msg.to ? (
                                      <p className="truncate text-[11px] text-muted-foreground">
                                        To {msg.to}
                                      </p>
                                    ) : null}
                                  </button>
                                  <div className="flex shrink-0 items-center gap-1">
                                    <time className="text-[11px] tabular-nums text-muted-foreground">
                                      {msg.date || formatEdt(new Date(msg.processedAt))}
                                    </time>
                                    {!only && (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        className="size-7 p-0 text-muted-foreground hover:text-destructive"
                                        disabled={deleting}
                                        title="Delete message"
                                        onClick={() =>
                                          void deleteMessages(
                                            [msg.id],
                                            stripReplyPrefix(msg.subject)
                                          )
                                        }
                                      >
                                        <Trash2 className="size-3.5" />
                                      </Button>
                                    )}
                                  </div>
                                </div>
                                {!expanded && (
                                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                                    {msg.snippet || "No preview"}
                                  </p>
                                )}
                                {expanded && msg.reason && (
                                  <p className="mt-2 text-xs text-muted-foreground">
                                    <span className="font-medium text-foreground">Why: </span>
                                    {msg.reason}
                                  </p>
                                )}
                              </div>
                            </div>
                            {expanded && (
                              <div className="border-t border-border/70 bg-white">
                                <EmailHtmlFrame
                                  html={msg.htmlBody || msg.textBody}
                                  autoHeight
                                />
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <div className="flex flex-1 flex-col items-center justify-center gap-2 text-muted-foreground">
                    <Mail className="size-10 opacity-30" />
                    <p className="text-sm">Select a conversation</p>
                  </div>
                )}
              </div>
            </ResizablePanel>
          </ResizablePanelGroup>
        </div>
      )}

      <Dialog
        open={watchDialogOpen}
        onOpenChange={(open) => {
          if (dialogBusy) return;
          setWatchDialogOpen(open);
        }}
      >
        <DialogContent
          className="flex max-h-[min(90vh,820px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl"
          showCloseButton={!dialogBusy}
        >
          <div className="border-b border-border px-4 pt-4 pb-3">
            <DialogHeader>
              <DialogTitle>
                {dialogMode === "filters"
                  ? "Classify filters"
                  : watchActive
                    ? "Renew Gmail watch"
                    : "Start Gmail watch"}
              </DialogTitle>
              <DialogDescription>
                Field filters gate which mail reaches OpenAI. Model and prompt control how matched
                mail is labeled. Empty field filters = classify all.
                {dialogMode === "filters"
                  ? " Saves without renewing watch."
                  : ""}
              </DialogDescription>
            </DialogHeader>
          </div>

          <div className="grid min-h-0 flex-1 gap-0 overflow-hidden md:grid-cols-[minmax(0,1.15fr)_minmax(280px,0.85fr)]">
            <div className="min-h-0 overflow-hidden border-b border-border md:border-r md:border-b-0">
              <Tabs
                value={filterDialogTab}
                onValueChange={(value) => {
                  if (value === "openai" || value === "fields") setFilterDialogTab(value);
                }}
                className="flex h-full min-h-0 flex-col gap-0"
              >
                <div className="border-b border-border px-4 pt-3 pb-2">
                  <TabsList variant="line" className="w-full justify-start">
                    <TabsTrigger value="fields">Field filters</TabsTrigger>
                    <TabsTrigger value="openai">OpenAI</TabsTrigger>
                  </TabsList>
                </div>

                <TabsContent
                  value="fields"
                  className="min-h-0 flex-1 overflow-y-auto px-4 py-3 data-hidden:hidden"
                >
                  <div className="space-y-2">
                    {dialogFilters.groups.map((group, index) => (
                      <div key={index} className="space-y-2">
                        {index > 0 && (
                          <div className="flex items-center gap-2 py-0.5">
                            <div className="h-px flex-1 bg-border" />
                            <span className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                              OR
                            </span>
                            <div className="h-px flex-1 bg-border" />
                          </div>
                        )}
                        <FilterGroupCard
                          index={index}
                          group={group}
                          canRemove={dialogFilters.groups.length > 1}
                          disabled={dialogBusy}
                          onChange={(next) => updateDialogGroup(index, next)}
                          onRemove={() => removeDialogGroup(index)}
                        />
                      </div>
                    ))}

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full border-dashed"
                      disabled={
                        dialogBusy || dialogFilters.groups.length >= MAX_DIALOG_FILTER_GROUPS
                      }
                      onClick={addDialogGroup}
                    >
                      <Plus className="size-3.5" />
                      Add filter
                    </Button>
                  </div>
                </TabsContent>

                <TabsContent
                  value="openai"
                  className="min-h-0 flex-1 overflow-y-auto px-4 py-3 data-hidden:hidden"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-muted-foreground">
                        Used when labeling mail that matches field filters.
                      </p>
                      <button
                        type="button"
                        className="shrink-0 text-[10px] text-muted-foreground underline-offset-2 hover:underline"
                        disabled={dialogBusy}
                        onClick={() =>
                          setDialogFilters((prev) => ({
                            ...prev,
                            model: DEFAULT_CLASSIFY_MODEL,
                            prompt: DEFAULT_CLASSIFY_PROMPT,
                          }))
                        }
                      >
                        Reset defaults
                      </button>
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="classify-model" className="text-[11px] text-muted-foreground">
                        Model
                      </label>
                      <Input
                        id="classify-model"
                        list="classify-model-options"
                        value={dialogFilters.model}
                        onChange={(e) =>
                          setDialogFilters((prev) => ({ ...prev, model: e.target.value }))
                        }
                        disabled={dialogBusy}
                        placeholder={DEFAULT_CLASSIFY_MODEL}
                        className="h-8 font-mono text-xs"
                      />
                      <datalist id="classify-model-options">
                        {CLASSIFY_MODEL_OPTIONS.map((m) => (
                          <option key={m} value={m} />
                        ))}
                      </datalist>
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="classify-prompt" className="text-[11px] text-muted-foreground">
                        System prompt
                      </label>
                      <Textarea
                        id="classify-prompt"
                        value={dialogFilters.prompt}
                        onChange={(e) =>
                          setDialogFilters((prev) => ({ ...prev, prompt: e.target.value }))
                        }
                        disabled={dialogBusy}
                        rows={14}
                        className="max-h-64 min-h-48 resize-y overflow-y-auto font-mono text-[11px] leading-relaxed"
                      />
                    </div>
                  </div>
                </TabsContent>
              </Tabs>
            </div>

            <div className="min-h-48 overflow-hidden p-3 md:min-h-0">
              <FilterCodePreview filters={dialogFilters} />
            </div>
          </div>

          <DialogFooter className="mx-0 mb-0 rounded-none border-t">
            <Button
              type="button"
              variant="ghost"
              disabled={dialogBusy}
              onClick={() =>
                setDialogFilters({
                  ...emptyClassifyFilters(),
                  groups: [emptyClassifyFilterGroup()],
                })
              }
            >
              Clear all
            </Button>
            <div className="flex flex-1 justify-end gap-2">
              <DialogClose
                render={
                  <Button type="button" variant="outline" disabled={dialogBusy}>
                    Cancel
                  </Button>
                }
              />
              <Button type="button" onClick={() => void confirmDialog()} disabled={dialogBusy}>
                {dialogBusy
                  ? dialogMode === "filters"
                    ? "Saving…"
                    : "Starting…"
                  : dialogMode === "filters"
                    ? "Save filters"
                    : watchActive
                      ? "Renew with these filters"
                      : "Start watch"}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
