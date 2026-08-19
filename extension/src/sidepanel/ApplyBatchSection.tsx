import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpIcon,
  BanIcon,
  CheckIcon,
  ChevronDownIcon,
  DownloadIcon,
  Loader2Icon,
  MessageCircleDashedIcon,
  MoreVerticalIcon,
  RefreshCwIcon,
  SquareIcon,
  Trash2Icon,
} from "lucide-react";
import { Badge, badgeVariants } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { WithHelp } from "./HelpTip";
import { Bubble, BubbleContent, BubbleReactions } from "@/components/ui/bubble";
import { Message, MessageContent } from "@/components/ui/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { fetchWithAuth } from "../api";
import {
  gqlApplyBatchApplications,
  gqlProfileApplicationCounts,
  gqlAddBannedCompanies,
  gqlDeleteApplication,
  gqlListeningPaths,
  gqlMarkApplicationApplied,
  gqlProfiles,
  gqlSendApplicationQuestions,
  subscribeApplicationAnswer,
  type ApplyBatchApplication,
  type ExtensionProfile,
} from "../graphql";
import {
  FRAMES_STORAGE_KEY,
  formatQaPathLabel,
  getQaPathOptions,
  type QaPathOption,
} from "../chatgpt/frames";

const APPLY_BATCH_STORAGE_KEY = "applyBatchState";
const MAX_CHAT_MESSAGES = 30;

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  pending?: boolean;
};

function newChatId(): string {
  return crypto.randomUUID();
}

function trimChat(messages: ChatMessage[]): ChatMessage[] {
  return messages.slice(-MAX_CHAT_MESSAGES);
}

function isChatMessage(value: unknown): value is ChatMessage {
  if (!value || typeof value !== "object") return false;
  const row = value as ChatMessage;
  return (
    typeof row.id === "string" &&
    (row.role === "user" || row.role === "assistant") &&
    typeof row.content === "string"
  );
}

function QaMessageBuilder({
  messages,
  sending,
  canStop,
  questions,
  onQuestionsChange,
  targetPath,
  onTargetPathChange,
  pathOptions,
  onRefreshPaths,
  refreshingPaths,
  onSend,
  onStop,
  sendDisabled,
}: {
  messages: ChatMessage[];
  sending: boolean;
  canStop: boolean;
  questions: string;
  onQuestionsChange: (value: string) => void;
  targetPath: string;
  onTargetPathChange: (value: string) => void;
  pathOptions: QaPathOption[];
  onRefreshPaths: () => void;
  refreshingPaths: boolean;
  onSend: () => void;
  onStop: () => void;
  sendDisabled: boolean;
}) {
  const selectedPath = pathOptions.find((option) => option.path === targetPath);
  const pathLabel = selectedPath
    ? formatQaPathLabel(selectedPath)
    : pathOptions.length === 0
      ? "No path"
      : "Select path";

  return (
    <Collapsible
      defaultOpen
      className="group/collapsible flex flex-col overflow-hidden rounded-xl border bg-card data-open:h-112"
    >
      <CollapsibleTrigger className="flex w-full shrink-0 items-center justify-between gap-1 border-b px-2 py-1.5 text-left hover:bg-muted/50">
        <p className="text-xs font-medium">Application questions</p>
        <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground transition-transform group-data-open/collapsible:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <MessageScrollerProvider autoScroll defaultScrollPosition="end">
        <MessageScroller className="min-h-0 flex-1">
          <MessageScrollerViewport>
            <MessageScrollerContent className="gap-3 px-2 py-2">
              {messages.length === 0 ? (
                <MessageScrollerItem messageId="empty">
                  <div className="flex min-h-36 flex-col items-center justify-center gap-2 px-3 text-center">
                    <div className="flex size-10 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                      <MessageCircleDashedIcon className="size-5" />
                    </div>
                    <p className="text-xs font-medium">Application questions</p>
                    <p className="text-[11px] text-muted-foreground">
                      Select a listening path, paste questions, then press send.
                    </p>
                  </div>
                </MessageScrollerItem>
              ) : (
                messages.map((message) => (
                  <MessageScrollerItem
                    key={message.id}
                    messageId={message.id}
                    scrollAnchor={message.role === "user"}
                  >
                    <Message align={message.role === "user" ? "end" : "start"}>
                      <MessageContent>
                        <Bubble
                          variant={
                            message.pending
                              ? "muted"
                              : message.role === "user"
                                ? "default"
                                : "secondary"
                          }
                        >
                          <BubbleContent className="max-w-full whitespace-pre-wrap text-xs">
                            {message.pending ? (
                              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                                <Loader2Icon className="size-3 animate-spin" />
                                Waiting for answer…
                              </span>
                            ) : (
                              message.content
                            )}
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                ))
              )}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton />
        </MessageScroller>
      </MessageScrollerProvider>

      <div className="shrink-0 p-2 pt-1.5">
        <InputGroup className="h-auto min-h-0 flex-col items-stretch rounded-xl border border-border bg-muted/40 shadow-none focus-within:border-border">
          <InputGroupTextarea
            value={questions}
            onChange={(e) => onQuestionsChange(e.target.value)}
            placeholder="Paste application questions here…"
            rows={1}
            className="min-h-5! max-h-32 w-full flex-none overflow-y-auto py-1 px-2 leading-4 text-xs scrollbar-thin [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-foreground/25"
            disabled={sending && !canStop}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.shiftKey) return;
              e.preventDefault();
              if (sending && canStop) onStop();
              else if (!sendDisabled) onSend();
            }}
          />
          <InputGroupAddon align="block-end" className="gap-0.5 p-1 pt-0">
            <DropdownMenu>
              <DropdownMenuTrigger
                disabled={sending || pathOptions.length === 0}
                title="Listening path"
                className={cn(
                  badgeVariants({ variant: "outline" }),
                  "h-5 max-w-36 min-w-0 shrink cursor-pointer gap-0.5 border-border bg-background px-1.5 text-[10px] hover:bg-muted"
                )}
              >
                <span className="truncate">{pathLabel}</span>
                <ChevronDownIcon className="size-3 shrink-0 opacity-60" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" side="top" className="w-auto min-w-40">
                {pathOptions.map((option) => (
                  <DropdownMenuItem
                    key={option.path}
                    className="text-xs"
                    onClick={() => onTargetPathChange(option.path)}
                  >
                    {targetPath === option.path ? <CheckIcon className="size-3.5" /> : <span className="size-3.5" />}
                    {formatQaPathLabel(option)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <InputGroupButton
              size="icon-xs"
              variant="outline"
              className="size-5 shrink-0 rounded-full p-0.5 [&_svg:not([class*='size-'])]:size-3"
              title="Refresh listening paths"
              onClick={onRefreshPaths}
              disabled={sending || refreshingPaths}
            >
              <RefreshCwIcon className={refreshingPaths ? "animate-spin" : undefined} />
            </InputGroupButton>
            <InputGroupButton
              size="icon-xs"
              variant={sending && canStop ? "secondary" : "default"}
              className="ml-auto size-5 shrink-0 rounded-full p-0.5 [&_svg:not([class*='size-'])]:size-3"
              title={sending ? (canStop ? "Stop" : "Sending…") : "Send questions"}
              onClick={() => (sending && canStop ? onStop() : onSend())}
              disabled={sending ? !canStop : sendDisabled}
            >
              {sending && !canStop ? (
                <Loader2Icon className="animate-spin" />
              ) : sending && canStop ? (
                <SquareIcon />
              ) : (
                <ArrowUpIcon />
              )}
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

interface ApplyBatchPersistedState {
  profileId: string;
  jobs: ApplyBatchJob[];
  selectedId: string | null;
  questions: string;
  targetPath: string;
  messages: ChatMessage[];
}

type ApplyBatchJob = ApplyBatchApplication & { pdfName: string };

function withPdfNames(list: ApplyBatchApplication[]): ApplyBatchJob[] {
  return list.map((job, i) => ({ ...job, pdfName: `${i + 1}.pdf` }));
}

function isApplyBatchApplication(value: unknown): value is ApplyBatchApplication {
  if (!value || typeof value !== "object") return false;
  const row = value as ApplyBatchApplication;
  return typeof row.applicationId === "string";
}

function readPersistedApplyBatchState(raw: unknown): ApplyBatchPersistedState | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Partial<ApplyBatchPersistedState> & { answer?: unknown };
  const jobs = Array.isArray(data.jobs)
    ? data.jobs.filter(isApplyBatchApplication).map((job, i) => {
      const stored = job as ApplyBatchJob;
      return {
        ...job,
        pdfName: typeof stored.pdfName === "string" && stored.pdfName ? stored.pdfName : `${i + 1}.pdf`,
      };
    })
    : [];
  let messages: ChatMessage[] = Array.isArray(data.messages)
    ? data.messages.filter(isChatMessage).map((row) => ({
        id: row.id,
        role: row.role,
        content: row.content,
        ...(row.pending === true ? { pending: true } : {}),
      }))
    : [];
  const questions = typeof data.questions === "string" ? data.questions : "";
  const answer = typeof data.answer === "string" ? data.answer : "";
  if (messages.length === 0 && (questions || answer)) {
    if (answer) {
      messages.push(
        { id: "legacy-questions", role: "user", content: questions },
        { id: "legacy-answer", role: "assistant", content: answer }
      );
    }
  }
  return {
    profileId: typeof data.profileId === "string" ? data.profileId : "",
    jobs,
    selectedId: typeof data.selectedId === "string" ? data.selectedId : null,
    questions: answer ? "" : questions,
    targetPath: typeof data.targetPath === "string" ? data.targetPath : "",
    messages: trimChat(messages.filter((row) => !row.pending)),
  };
}

export default function ApplyBatchSection() {
  const [profiles, setProfiles] = useState<ExtensionProfile[]>([]);
  const [profileId, setProfileId] = useState("");
  const [jobs, setJobs] = useState<ApplyBatchJob[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [questions, setQuestions] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [canStop, setCanStop] = useState(false);
  const [actingId, setActingId] = useState<string | null>(null);
  const [remainingCounts, setRemainingCounts] = useState<Record<string, number>>({});

  const [pathOptions, setPathOptions] = useState<QaPathOption[]>([]);
  const [targetPath, setTargetPath] = useState("");
  const [refreshingPaths, setRefreshingPaths] = useState(false);
  const answerUnsubRef = useRef<null | (() => void)>(null);
  const pendingIdRef = useRef<string | null>(null);
  const stopTimerRef = useRef<number | null>(null);
  const hydratedRef = useRef(false);

  const clearStopTimer = useCallback(() => {
    if (stopTimerRef.current != null) {
      clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
  }, []);

  const resetSendState = useCallback(() => {
    clearStopTimer();
    setSending(false);
    setCanStop(false);
  }, [clearStopTimer]);

  const handleStopSend = useCallback(() => {
    answerUnsubRef.current?.();
    answerUnsubRef.current = null;
    const pendingId = pendingIdRef.current;
    pendingIdRef.current = null;
    if (pendingId) {
      setMessages((prev) => prev.filter((message) => message.id !== pendingId));
    }
    resetSendState();
    setStatus("Cancelled");
  }, [resetSendState]);

  const refreshPaths = useCallback(async () => {
    try {
      const list = await gqlListeningPaths();
      const options = await getQaPathOptions(list);
      setPathOptions(options);
      setTargetPath((prev) => {
        if (prev && options.some((o) => o.path === prev)) return prev;
        return options[0]?.path ?? "";
      });
    } catch {
      const options = await getQaPathOptions([]).catch(() => [] as QaPathOption[]);
      setPathOptions(options);
      setTargetPath((prev) => {
        if (prev && options.some((o) => o.path === prev)) return prev;
        return options[0]?.path ?? "";
      });
    }
  }, []);

  const handleRefreshPaths = useCallback(async () => {
    setRefreshingPaths(true);
    try {
      await refreshPaths();
    } finally {
      setRefreshingPaths(false);
    }
  }, [refreshPaths]);

  const refreshRemainingCounts = useCallback(async (profileIds: string[]) => {
    const ids = profileIds.filter(Boolean);
    if (!ids.length) {
      setRemainingCounts({});
      return;
    }
    try {
      const rows = await gqlProfileApplicationCounts(ids, {
        bot: "human",
        statuses: ["applying"],
      });
      const next: Record<string, number> = {};
      for (const row of rows) {
        const remaining = row.human?.applying ?? 0;
        if (remaining > 0) next[row.profileId] = remaining;
      }
      setRemainingCounts(next);
    } catch {
      // ignore count refresh failures
    }
  }, []);

  useEffect(() => {
    void refreshPaths();
    const onStorage = (
      changes: { [key: string]: chrome.storage.StorageChange },
      area: string
    ) => {
      if (area === "local" && changes[FRAMES_STORAGE_KEY]) void refreshPaths();
    };
    chrome.storage.onChanged.addListener(onStorage);

    const loadStored = (): Promise<ApplyBatchPersistedState | null> =>
      new Promise((resolve) => {
        chrome.storage.local.get(APPLY_BATCH_STORAGE_KEY, (data) => {
          resolve(readPersistedApplyBatchState(data[APPLY_BATCH_STORAGE_KEY]));
        });
      });

    void Promise.all([loadStored(), gqlProfiles().catch(() => [] as ExtensionProfile[])])
      .then(([stored, list]) => {
        setProfiles(list);
        void refreshRemainingCounts(list.map((p) => p._id));
        if (stored) {
          if (stored.profileId) setProfileId(stored.profileId);
          else if (list.length) setProfileId(list[0]!._id);
          setJobs(stored.jobs);
          setSelectedId(
            stored.selectedId && stored.jobs.some((j) => j.applicationId === stored.selectedId)
              ? stored.selectedId
              : stored.jobs[0]?.applicationId ?? null
          );
          setQuestions(stored.questions);
          if (stored.targetPath) setTargetPath(stored.targetPath);
          setMessages(stored.messages);
        } else if (list.length) {
          setProfileId(list[0]!._id);
        }
        hydratedRef.current = true;
      })
      .catch(() => {
        hydratedRef.current = true;
      });

    return () => {
      chrome.storage.onChanged.removeListener(onStorage);
      answerUnsubRef.current?.();
      clearStopTimer();
    };
  }, [refreshPaths, clearStopTimer, refreshRemainingCounts]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    const state: ApplyBatchPersistedState = {
      profileId,
      jobs,
      selectedId,
      questions,
      targetPath,
      messages: messages.filter((message) => !message.pending),
    };
    void chrome.storage.local.set({ [APPLY_BATCH_STORAGE_KEY]: state });
  }, [profileId, jobs, selectedId, questions, targetPath, messages]);

  const selectFirst = useCallback((list: ApplyBatchJob[]) => {
    setSelectedId(list[0]?.applicationId ?? null);
  }, []);

  const removeJob = useCallback(
    (applicationId: string) => {
      setJobs((prev) => {
        const next = prev.filter((j) => j.applicationId !== applicationId);
        if (selectedId === applicationId) {
          setSelectedId(next[0]?.applicationId ?? null);
        }
        return next;
      });
    },
    [selectedId]
  );

  const loadJobs = useCallback(async () => {
    if (!profileId) {
      setError("Select a profile first.");
      setStatus("");
      return [];
    }
    setError("");
    setLoading(true);
    setStatus("Loading applications…");
    try {
      const list = withPdfNames(await gqlApplyBatchApplications(profileId));
      setJobs(list);
      selectFirst(list);
      setStatus(list.length ? `Loaded ${list.length} job(s)` : "No applying jobs found for this profile");
      return list;
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to load";
      setError(msg);
      setStatus("");
      setJobs([]);
      setSelectedId(null);
      return [];
    } finally {
      setLoading(false);
    }
  }, [selectFirst, profileId]);

  const downloadResumeAs = useCallback(async (applicationId: string, filename: string) => {
    const params = new URLSearchParams({ applicationId });
    const res = await fetchWithAuth(`/api/file/download?${params}`);
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error ?? "Download failed");
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const handleOpen = useCallback(async () => {
    const list = await loadJobs();
    void refreshRemainingCounts(profiles.map((p) => p._id));
    if (!list.length) return;

    setStatus("Opening job tabs…");
    for (const job of list) {
      const url = job.originalLink || job.link;
      if (url) await chrome.tabs.create({ url, active: false });
    }

    setStatus("Downloading resumes…");
    try {
      for (let i = 0; i < list.length; i++) {
        const job = list[i]!;
        setStatus(`Downloading ${job.pdfName}…`);
        await downloadResumeAs(job.applicationId, job.pdfName);
        // Brief gap so the browser does not coalesce/block successive downloads.
        if (i < list.length - 1) await new Promise((r) => setTimeout(r, 250));
      }
      setStatus(
        `Opened ${list.length} tab(s) · downloaded ${list.length} resume(s) (${list[0]?.pdfName}–${list[list.length - 1]?.pdfName})`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Resume download failed");
      setStatus(`Opened ${list.length} tab(s) · resume download failed`);
    }
  }, [loadJobs, profiles, refreshRemainingCounts, downloadResumeAs]);

  const handleMarkApplied = useCallback(
    async (job: ApplyBatchJob) => {
      setActingId(job.applicationId);
      setError("");
      try {
        await gqlMarkApplicationApplied(job.applicationId);
        removeJob(job.applicationId);
        setStatus(`Marked applied · ${job.company}`);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Mark applied failed");
      } finally {
        setActingId(null);
      }
    },
    [removeJob]
  );

  const handleDelete = useCallback(
    async (job: ApplyBatchJob) => {
      setActingId(job.applicationId);
      setError("");
      try {
        await gqlDeleteApplication(job.applicationId);
        removeJob(job.applicationId);
        setStatus(`Deleted · ${job.company}`);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Delete failed");
      } finally {
        setActingId(null);
      }
    },
    [removeJob]
  );

  const handleBanCompany = useCallback(
    async (job: ApplyBatchJob) => {
      const company = job.company.trim();
      if (!company) {
        setError("No company name to ban.");
        return;
      }
      setActingId(job.applicationId);
      setError("");
      try {
        const added = await gqlAddBannedCompanies([company]);
        setStatus(
          added.length > 0 ? `Banned · ${added.join(", ")}` : `Already banned · ${company}`
        );
      } catch (e) {
        setError(e instanceof Error ? e.message : "Ban company failed");
      } finally {
        setActingId(null);
      }
    },
    []
  );

  const handleDownloadResume = useCallback(
    async (job: ApplyBatchJob) => {
      setActingId(job.applicationId);
      setError("");
      try {
        await downloadResumeAs(job.applicationId, job.pdfName);
        setStatus(`Downloaded ${job.pdfName} · ${job.company || "job"}`);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Download failed");
      } finally {
        setActingId(null);
      }
    },
    [downloadResumeAs]
  );

  const handleSendQuestions = useCallback(async () => {
    const text = questions.trim();
    if (!text) {
      setError("Enter questions first.");
      return;
    }
    const selected = jobs.find((j) => j.applicationId === selectedId);
    if (!selected) {
      setError("Select a job first.");
      return;
    }
    const path = targetPath.trim();
    if (!path) {
      setError("Select a target listening path.");
      return;
    }

    answerUnsubRef.current?.();
    answerUnsubRef.current = null;
    clearStopTimer();
    setSending(true);
    setCanStop(false);
    setError("");

    const userMessage: ChatMessage = { id: newChatId(), role: "user", content: text };
    const pendingMessage: ChatMessage = {
      id: newChatId(),
      role: "assistant",
      content: "",
      pending: true,
    };
    pendingIdRef.current = pendingMessage.id;
    setMessages((prev) => trimChat([...prev, userMessage, pendingMessage]));
    setQuestions("");
    stopTimerRef.current = window.setTimeout(() => setCanStop(true), 3000);

    try {
      const local = pathOptions.find((o) => o.path === path)?.local === true;
      setStatus(`Sending to "${path}"${local ? " (local)" : ""}…`);
      const trackId = await gqlSendApplicationQuestions({
        applicationId: selected.applicationId,
        path,
        questions: text,
      });

      setStatus(`Waiting for answer from "${path}"${local ? " (local)" : ""}…`);
      answerUnsubRef.current = subscribeApplicationAnswer(trackId, {
        next: (received) => {
          const pendingId = pendingIdRef.current;
          pendingIdRef.current = null;
          setMessages((prev) =>
            prev.map((message) =>
              message.id === pendingId
                ? { ...message, content: received, pending: false }
                : message
            )
          );
          setStatus(
            `Answer received for ${selected.company || "job"}${local ? " (local)" : ""}`
          );
          resetSendState();
          answerUnsubRef.current?.();
          answerUnsubRef.current = null;
        },
        error: (e) => {
          const pendingId = pendingIdRef.current;
          pendingIdRef.current = null;
          if (pendingId) {
            setMessages((prev) => prev.filter((message) => message.id !== pendingId));
          }
          setError(e instanceof Error ? e.message : "Subscription error");
          setStatus("");
          resetSendState();
          answerUnsubRef.current?.();
          answerUnsubRef.current = null;
        },
      });
    } catch (e) {
      const pendingId = pendingIdRef.current;
      pendingIdRef.current = null;
      if (pendingId) {
        setMessages((prev) => prev.filter((message) => message.id !== pendingId));
      }
      setError(e instanceof Error ? e.message : "Send failed");
      setStatus("");
      resetSendState();
    }
  }, [questions, jobs, selectedId, targetPath, pathOptions, clearStopTimer, resetSendState]);

  const selectedProfileName =
    profiles.find((p) => p._id === profileId)?.profile?.info?.name?.trim() ||
    (profileId ? profileId : "Select profile");
  const selectedRemaining = profileId ? remainingCounts[profileId] ?? 0 : 0;
  const totalRemaining = Object.values(remainingCounts).reduce((sum, count) => sum + count, 0);

  const selectProfile = (nextProfileId: string) => {
    setProfileId(nextProfileId);
    setJobs([]);
    setSelectedId(null);
    setStatus("");
    setError("");
  };

  return (
    <div className="space-y-3">
      <div className="flex items-end gap-2">
        <Field className="min-w-0 flex-1 gap-1">
          <WithHelp help="Loads the 5 earliest applying (non-bot) applications for the selected profile, opens their job tabs, downloads resumes as 1.pdf–5.pdf (same order), and use the menu on each row to download again, mark applied, or delete.">
            <FieldLabel>Profile</FieldLabel>
          </WithHelp>
          <DropdownMenu>
            <DropdownMenuTrigger
              disabled={loading || profiles.length === 0}
              render={
                <Button
                  variant="outline"
                  size="sm"
                  className="relative w-full justify-between px-2.5 font-normal"
                />
              }
            >
              <span className="min-w-0 flex-1 truncate text-left">{selectedProfileName}</span>
              <span className="flex shrink-0 items-center gap-1">
                {selectedRemaining > 0 ? (
                  <Badge
                    variant="destructive"
                    className="h-4 min-w-4 bg-destructive px-1 text-[10px] leading-none text-white"
                  >
                    {selectedRemaining}
                  </Badge>
                ) : null}
                <ChevronDownIcon className="size-3.5 opacity-60" />
              </span>
              {totalRemaining > 0 ? (
                <BubbleReactions
                  side="top"
                  align="end"
                  className="pointer-events-none right-1.5 left-auto h-4 min-w-4 px-1 text-[10px] font-bold leading-none bg-destructive text-white ring ring-background"
                  aria-label={`${totalRemaining} remaining applications`}
                >
                  {totalRemaining}
                </BubbleReactions>
              ) : null}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="min-w-40">
              <DropdownMenuItem className="text-xs" onClick={() => selectProfile("")}>
                {profileId === "" ? <CheckIcon className="size-3.5" /> : <span className="size-3.5" />}
                <span className="min-w-0 flex-1 truncate">Select profile</span>
              </DropdownMenuItem>
              {profiles.map((p) => {
                const name = p.profile?.info?.name?.trim() || p._id;
                const remaining = remainingCounts[p._id] ?? 0;
                return (
                  <DropdownMenuItem
                    key={p._id}
                    className="text-xs"
                    onClick={() => selectProfile(p._id)}
                  >
                    {profileId === p._id ? <CheckIcon className="size-3.5" /> : <span className="size-3.5" />}
                    <span className="min-w-0 flex-1 truncate">{name}</span>
                    {remaining > 0 ? (
                      <Badge
                        variant="destructive"
                        className="ml-auto h-4 min-w-4 bg-destructive px-1 text-[10px] leading-none text-white"
                      >
                        {remaining}
                      </Badge>
                    ) : null}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        </Field>
        <Button
          type="button"
          size="sm"
          className="shrink-0"
          onClick={() => void handleOpen()}
          disabled={loading || !profileId}
        >
          {loading ? "Working…" : "Open 5 jobs"}
        </Button>
      </div>
      {jobs.length > 0 && (
        <ul className="space-y-1.5">
          {jobs.map((job) => {
            const isSelected = selectedId === job.applicationId;
            const isActing = actingId === job.applicationId;
            const jobUrl = job.originalLink || job.link;

            return (
              <li key={job.applicationId} className="flex items-stretch gap-1">
                <button
                  type="button"
                  onClick={() => setSelectedId(job.applicationId)}
                  className={cn(
                    "min-w-0 flex-1 rounded-lg border p-2 text-left text-[11px] transition-colors",
                    isSelected
                      ? "border-primary bg-primary/5"
                      : "border-border bg-card hover:bg-muted/50"
                  )}
                >
                  <div className="font-semibold">
                    {job.company || "Unknown company"} — {job.profileName}
                  </div>
                  <div className="wrap-break-word">
                    {jobUrl ? (
                      <a
                        href={jobUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="text-primary underline underline-offset-2"
                      >
                        {job.title || jobUrl}
                      </a>
                    ) : (
                      <span>{job.title || "No title"}</span>
                    )}
                    {" · "}
                    <span className="font-medium text-muted-foreground">{job.pdfName}</span>
                  </div>
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    disabled={isActing || loading}
                    render={<Button variant="outline" size="icon-sm" className="h-auto self-stretch" />}
                  >
                    {isActing ? <Loader2Icon className="animate-spin" /> : <MoreVerticalIcon />}
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="min-w-40">
                    <DropdownMenuItem onClick={() => void handleDownloadResume(job)}>
                      <DownloadIcon />
                      Download resume
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => void handleMarkApplied(job)}>
                      <CheckIcon />
                      Mark applied
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onClick={() => void handleBanCompany(job)}>
                      <BanIcon />
                      Ban company
                    </DropdownMenuItem>
                    <DropdownMenuItem variant="destructive" onClick={() => void handleDelete(job)}>
                      <Trash2Icon />
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            );
          })}
        </ul>
      )}
      <QaMessageBuilder
        messages={messages}
        sending={sending}
        canStop={canStop}
        questions={questions}
        onQuestionsChange={setQuestions}
        targetPath={targetPath}
        onTargetPathChange={setTargetPath}
        pathOptions={pathOptions}
        refreshingPaths={refreshingPaths}
        onRefreshPaths={() => void handleRefreshPaths()}
        onSend={() => void handleSendQuestions()}
        onStop={handleStopSend}
        sendDisabled={!questions.trim() || jobs.length === 0 || !targetPath}
      />
      {status && <p className="wrap-break-word text-[11px] text-muted-foreground">{status}</p>}
      {error && <FieldError>{error}</FieldError>}
    </div>
  );
}
