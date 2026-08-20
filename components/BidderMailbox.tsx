"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, InboxIcon, MailIcon, MailOpenIcon, RefreshCwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

interface MailboxProfile {
  id: string;
  name: string;
  email: string;
}

interface MailboxEmail {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  snippet: string;
  textBody: string;
  htmlBody: string;
  processedAt: string;
  read: boolean;
}

const PAGE_SIZE = 50;

function senderName(from: string): string {
  const match = from.match(/^"?([^"<]+)"?\s*</);
  if (match?.[1]?.trim()) return match[1].trim();
  return from.split("@")[0]?.trim() || from || "Unknown";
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
  return new Date(iso).toLocaleDateString();
}

function buildEmailSrcDoc(htmlBody: string): string {
  const body = htmlBody.trim() || "<p style='color:#888'>No content</p>";
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><base target="_blank" rel="noopener noreferrer"><style>
    html,body{margin:0;padding:0;background:#fff;color:#111;font:14px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;}
    body{padding:16px 20px;box-sizing:border-box;}
    img{max-width:100%;height:auto;}
    a{color:#1a73e8;}
    pre{white-space:pre-wrap;word-break:break-word;}
    table{max-width:100%;}
  </style></head><body>${body}</body></html>`;
}

function EmailHtmlFrame({ html }: { html: string }) {
  const srcDoc = useMemo(() => buildEmailSrcDoc(html), [html]);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(160);

  const syncHeight = useCallback(() => {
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
      // ignore
    }
  }, []);

  return (
    <iframe
      ref={iframeRef}
      title="Email"
      sandbox="allow-popups allow-popups-to-escape-sandbox allow-same-origin"
      srcDoc={srcDoc}
      onLoad={syncHeight}
      style={{ height }}
      className="block w-full border-0 bg-white"
    />
  );
}

export function BidderMailbox() {
  const [mailboxes, setMailboxes] = useState<MailboxProfile[]>([]);
  const [selectedEmail, setSelectedEmail] = useState("");
  const [emails, setEmails] = useState<MailboxEmail[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [fetching, setFetching] = useState(false);
  const [refreshLocked, setRefreshLocked] = useState(false);
  const selectedEmailRef = useRef(selectedEmail);
  selectedEmailRef.current = selectedEmail;
  const pageRef = useRef(page);
  pageRef.current = page;
  const fetchingRef = useRef(false);
  const refreshLockedRef = useRef(false);
  const inflightRef = useRef(0);
  const requestGenRef = useRef(0);
  const cooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  fetchingRef.current = fetching;
  refreshLockedRef.current = refreshLocked;

  const selectedMailbox = mailboxes.find((row) => row.email === selectedEmail) ?? mailboxes[0];
  const selected = emails.find((row) => row.id === selectedId) ?? null;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE) || 1);
  const rangeStart = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * PAGE_SIZE, total);
  const refreshDisabled = fetching || refreshLocked;

  const loadInbox = useCallback(async (opts?: { monitor?: string; page?: number }) => {
    const gen = ++requestGenRef.current;
    inflightRef.current += 1;
    fetchingRef.current = true;
    setFetching(true);
    try {
      const params = new URLSearchParams();
      const email = (opts?.monitor ?? selectedEmailRef.current).trim();
      const nextPage = opts?.page ?? pageRef.current;
      params.set("labels", "other");
      if (email) params.set("monitors", email);
      params.set("page", String(nextPage));
      params.set("limit", String(PAGE_SIZE));
      const res = await fetch(`/api/admin/gmail/inbox?${params}`, { cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as {
        mailboxes?: MailboxProfile[];
        selected?: string;
        emails?: MailboxEmail[];
        total?: number;
        page?: number;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to load inbox");
      }
      if (gen !== requestGenRef.current) return;
      const nextBoxes = Array.isArray(data.mailboxes) ? data.mailboxes : [];
      const nextEmails = Array.isArray(data.emails) ? data.emails : [];
      const nextSelected = data.selected?.trim() || nextBoxes[0]?.email || "";
      setMailboxes(nextBoxes);
      setSelectedEmail(nextSelected);
      setEmails(nextEmails.map((row) => ({ ...row, read: row.read === true })));
      setTotal(typeof data.total === "number" ? data.total : nextEmails.length);
      setPage(typeof data.page === "number" ? data.page : nextPage);
      setSelectedId((current) =>
        current && nextEmails.some((row) => row.id === current) ? current : null
      );
      setCheckedIds((prev) => {
        const keep = new Set(nextEmails.map((row) => row.id));
        return new Set([...prev].filter((id) => keep.has(id)));
      });
      setError(data.error ?? "");
    } finally {
      inflightRef.current = Math.max(0, inflightRef.current - 1);
      if (inflightRef.current === 0) {
        fetchingRef.current = false;
        setFetching(false);
        refreshLockedRef.current = true;
        setRefreshLocked(true);
        if (cooldownTimerRef.current) clearTimeout(cooldownTimerRef.current);
        cooldownTimerRef.current = setTimeout(() => {
          refreshLockedRef.current = false;
          setRefreshLocked(false);
          cooldownTimerRef.current = null;
        }, 5000);
      }
    }
  }, []);

  const tryRefresh = useCallback(() => {
    if (fetchingRef.current || refreshLockedRef.current) return;
    void loadInbox().catch((e) => {
      setError(e instanceof Error ? e.message : "Failed to load inbox");
    });
  }, [loadInbox]);

  useEffect(() => {
    void loadInbox().catch((e) => {
      setError(e instanceof Error ? e.message : "Failed to load inbox");
    });
    return () => {
      if (cooldownTimerRef.current) clearTimeout(cooldownTimerRef.current);
    };
  }, [loadInbox]);

  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState !== "visible") return;
      tryRefresh();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [tryRefresh]);

  const handleSelectMailbox = (email: string) => {
    setSelectedEmail(email);
    setPage(1);
    setCheckedIds(new Set());
    void loadInbox({ monitor: email, page: 1 }).catch((e) => {
      setError(e instanceof Error ? e.message : "Failed to load inbox");
    });
  };

  const handleRefresh = () => {
    tryRefresh();
  };

  const handlePage = (nextPage: number) => {
    const clamped = Math.min(Math.max(nextPage, 1), pageCount);
    if (clamped === page) return;
    setPage(clamped);
    void loadInbox({ page: clamped }).catch((e) => {
      setError(e instanceof Error ? e.message : "Failed to load inbox");
    });
  };

  const handleSelectEmail = (id: string) => {
    setSelectedId(id);
    const item = emails.find((row) => row.id === id);
    if (!item || item.read) return;
    void markReadState([id], true);
  };

  const markReadState = (ids: string[], read: boolean) => {
    if (!ids.length) return;
    const idSet = new Set(ids);
    const previous = emails.filter((row) => idSet.has(row.id)).map((row) => ({ id: row.id, read: row.read }));
    setEmails((prev) => prev.map((row) => (idSet.has(row.id) ? { ...row, read } : row)));
    void fetch("/api/admin/gmail/inbox/read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messageIds: ids, read }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed to update read state");
      })
      .catch(() => {
        setEmails((prev) =>
          prev.map((row) => {
            const prior = previous.find((item) => item.id === row.id);
            return prior ? { ...row, read: prior.read } : row;
          })
        );
      });
  };

  const allChecked = emails.length > 0 && emails.every((row) => checkedIds.has(row.id));
  const someChecked = emails.some((row) => checkedIds.has(row.id));
  const checkedEmails = emails.filter((row) => checkedIds.has(row.id));
  const markAsRead = checkedEmails.some((row) => !row.read);

  const toggleChecked = (id: string, checked: boolean) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const toggleCheckAll = (checked: boolean) => {
    setCheckedIds(checked ? new Set(emails.map((row) => row.id)) : new Set());
  };

  return (
    <div className="mx-auto flex h-[calc(100svh-3.5rem)] w-full max-w-7xl flex-col px-4 py-4">
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <header className="flex h-11 shrink-0 items-center gap-2 border-b border-border px-3">
        <InboxIcon className="size-4 shrink-0 text-muted-foreground" />
        <h1 className="text-sm font-semibold">Inbox</h1>
        <DropdownMenu>
          <DropdownMenuTrigger
            disabled={mailboxes.length === 0}
            render={
              <Button variant="outline" size="sm" className="max-w-72 min-w-0 justify-between font-normal" />
            }
          >
            <span className="min-w-0 truncate">
              {selectedMailbox
                ? `${selectedMailbox.name} · ${selectedMailbox.email}`
                : "No profile email"}
            </span>
            <ChevronDownIcon className="size-3.5 opacity-60" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-56">
            {mailboxes.map((box) => (
              <DropdownMenuItem key={box.id} className="text-xs" onClick={() => handleSelectMailbox(box.email)}>
                {selectedEmail === box.email ? <CheckIcon className="size-3.5" /> : <span className="size-3.5" />}
                <span className="min-w-0 flex-1 truncate">
                  {box.name}
                  <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{box.email}</span>
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      {error ? (
        <p className="shrink-0 border-b border-border px-4 py-2 text-xs text-destructive">{error}</p>
      ) : null}
      <ResizablePanelGroup orientation="horizontal" className="min-h-0 flex-1">
        <ResizablePanel defaultSize="36%" minSize="22%" maxSize="55%">
          <div className="flex h-full min-h-0 flex-col">
            <div className="flex h-9 shrink-0 items-center gap-1 border-b border-border bg-muted/30 py-0 pr-1.5 pl-2.5">
              <Checkbox
                checked={allChecked}
                indeterminate={!allChecked && someChecked}
                disabled={emails.length === 0}
                onCheckedChange={(value) => toggleCheckAll(value === true)}
                aria-label="Select all"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                title={markAsRead ? "Mark as read" : "Mark as unread"}
                disabled={checkedEmails.length === 0}
                onClick={() => markReadState(checkedEmails.map((row) => row.id), markAsRead)}
              >
                {markAsRead ? <MailOpenIcon className="size-3.5" /> : <MailIcon className="size-3.5" />}
              </Button>
              <span className="ml-auto truncate px-1 text-[11px] tabular-nums text-muted-foreground">
                {total === 0
                  ? "0 of 0"
                  : `${rangeStart.toLocaleString()}–${rangeEnd.toLocaleString()} of ${total.toLocaleString()}`}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                title="Previous page"
                disabled={page <= 1}
                onClick={() => handlePage(page - 1)}
              >
                <ChevronLeftIcon className="size-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                title="Next page"
                disabled={page >= pageCount || total === 0}
                onClick={() => handlePage(page + 1)}
              >
                <ChevronRightIcon className="size-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                title={fetching ? "Refreshing…" : refreshLocked ? "Wait to refresh" : "Refresh inbox"}
                disabled={refreshDisabled}
                onClick={handleRefresh}
              >
                <RefreshCwIcon className={cn("size-3.5", fetching && "animate-spin")} />
              </Button>
            </div>
            <ScrollArea className="min-h-0 flex-1">
            {emails.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center">
                <InboxIcon className="size-8 text-muted-foreground/40" />
                <p className="text-sm font-medium">No other mail</p>
                <p className="text-xs text-muted-foreground">
                  Tagged “other” messages for this profile email show up here.
                </p>
              </div>
            ) : (
              <ul>
                {emails.map((item) => {
                  const active = selected?.id === item.id;
                  return (
                    <li key={item.id}>
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => handleSelectEmail(item.id)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            handleSelectEmail(item.id);
                          }
                        }}
                        className={cn(
                          "flex w-full cursor-pointer items-center gap-3 border-b border-border/70 py-1.5 pr-2 pl-2.5 text-left text-[11px] leading-tight transition-colors",
                          active
                            ? "bg-primary/15 hover:bg-primary/20"
                            : "hover:bg-muted",
                          !active && item.read && "opacity-45"
                        )}
                      >
                        <Checkbox
                          checked={checkedIds.has(item.id)}
                          onCheckedChange={(value) => {
                            toggleChecked(item.id, value === true);
                            handleSelectEmail(item.id);
                          }}
                          onClick={(event) => event.stopPropagation()}
                          onPointerDown={(event) => event.stopPropagation()}
                          aria-label={`Select ${senderName(item.from)}`}
                          className="shrink-0"
                        />
                        <span className="flex min-w-0 flex-1 items-baseline gap-1.5">
                          <span className={cn("w-1/4 shrink-0 truncate", !item.read && "font-semibold")}>
                            {senderName(item.from)}
                          </span>
                          <span className={cn("min-w-0 shrink truncate", !item.read && "font-medium")}>
                            {item.subject}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-muted-foreground">
                            — {item.snippet || "No preview"}
                          </span>
                          <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
                            {formatRelative(item.processedAt)}
                          </span>
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            </ScrollArea>
          </div>
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel defaultSize="64%" minSize="40%">
          <div className="flex h-full min-h-0 flex-col bg-background">
            {selected ? (
              <>
                <div className="shrink-0 border-b border-border px-5 py-3">
                  <h2 className="text-base font-semibold leading-snug">{selected.subject}</h2>
                  <p className="mt-1 truncate text-xs text-muted-foreground">{senderName(selected.from)}</p>
                  <p className="truncate text-[11px] text-muted-foreground">{selected.from}</p>
                  {selected.to ? (
                    <p className="truncate text-[11px] text-muted-foreground">To {selected.to}</p>
                  ) : null}
                  <p className="mt-1 text-[11px] text-muted-foreground">{selected.date}</p>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto">
                  <EmailHtmlFrame html={selected.htmlBody || selected.textBody} />
                </div>
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 text-muted-foreground">
                <MailIcon className="size-10 opacity-30" />
                <p className="text-sm">Select a message</p>
              </div>
            )}
          </div>
        </ResizablePanel>
      </ResizablePanelGroup>
      </div>
    </div>
  );
}

