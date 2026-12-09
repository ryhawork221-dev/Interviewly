import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpIcon,
  BanIcon,
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  DownloadIcon,
  Loader2Icon,
  MessageCircleDashedIcon,
  MoreVerticalIcon,
  RefreshCwIcon,
  SquareIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { Badge, badgeVariants } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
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
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { HelpTip, WithHelp } from "./HelpTip";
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
  gqlProfileDetail,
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
import {
  isFieldUpdatedRecently,
  isUrlDetailField,
  loadProfileDetailsStore,
  mergeTrackedDetail,
  parseReferences,
  PROFILE_DETAIL_FIELDS,
  PROFILE_REFERENCE_FIELDS,
  saveProfileDetailsStore,
  valuesFromDetail,
  type TrackedProfileDetail,
} from "@/lib/applyBatchProfileDetail";

const APPLY_BATCH_STORAGE_KEY = "applyBatchState";
const MAX_CHAT_MESSAGES = 30;

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  pending?: boolean;
};

function PdfHeadFrame({ pdfName }: { pdfName: string }) {
  return (
    <div title={pdfName} className="relative w-9 shrink-0 self-stretch">
      <div
        className="absolute inset-0 bg-[#e8eaed]"
        style={{ clipPath: "polygon(0 0, calc(100% - 6px) 0, 100% 6px, 100% 100%, 0 100%)" }}
      />
      <div
        className="absolute top-0 right-0 size-1.5 bg-[#b4b8be]"
        style={{ clipPath: "polygon(0 0, 100% 0, 100% 100%)" }}
      />
      <span className="absolute inset-x-0 top-0 bottom-[28%] z-10 flex items-center justify-center text-lg font-bold leading-none text-[#e5252a]">
        {pdfName.replace(/\.pdf$/i, "")}
      </span>
      <div className="absolute inset-x-0 bottom-0 z-10 flex h-[28%] min-h-4 items-center justify-center bg-[#e5252a]">
        <span className="text-[10px] font-bold leading-none tracking-wide text-white">PDF</span>
      </div>
    </div>
  );
}

function CopyableValue({ value, singleLine }: { value: string; singleLine?: boolean }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current != null) window.clearTimeout(timerRef.current);
    },
    []
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      return;
    }
    setCopied(true);
    if (timerRef.current != null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      title={copied ? "Copied" : "Copy"}
      className={cn(
        "group/copy max-w-full cursor-pointer items-center gap-0.5 text-left font-medium",
        singleLine ? "flex min-w-0" : "inline-flex"
      )}
    >
      <span className={singleLine ? "min-w-0 truncate" : "min-w-0 wrap-break-word"}>{value}</span>
      {copied ? (
        <CheckIcon className="size-2.5 shrink-0 text-emerald-600" />
      ) : (
        <CopyIcon className="size-2.5 shrink-0 opacity-0 group-hover/copy:opacity-100" />
      )}
    </button>
  );
}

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

type ApplyBatchJobAction = "applied" | "deleted" | "banned";

type ApplyBatchJob = ApplyBatchApplication & {
  pdfName: string;
  action?: ApplyBatchJobAction;
};

const APPLY_BATCH_PDF_MAX = 5;
const APPLY_BATCH_PDF_PATH_RE = /[/\\]([1-5])(?: \(\d+\))?\.pdf$/i;

function applyBatchPdfPathRegex(n?: number): string {
  const num = n != null ? String(n) : `[1-${APPLY_BATCH_PDF_MAX}]`;
  return String.raw`[/\\]${num}( \(\d+\))?\.pdf$`;
}

async function removeApplyBatchPdfsFromDownloads(n?: number): Promise<void> {
  if (!chrome.downloads?.search) return;
  let items: chrome.downloads.DownloadItem[] = [];
  try {
    items = await chrome.downloads.search({ filenameRegex: applyBatchPdfPathRegex(n) });
  } catch {
    return;
  }
  const ids = new Set<number>();
  for (const item of items) {
    const name = item.filename ?? "";
    if (ids.has(item.id) || !APPLY_BATCH_PDF_PATH_RE.test(name)) continue;
    if (n != null && !new RegExp(`[/\\\\]${n}(?: \\(\\d+\\))?\\.pdf$`, "i").test(name)) continue;
    ids.add(item.id);
    try {
      await chrome.downloads.removeFile(item.id);
    } catch {
      // Already gone from disk.
    }
    try {
      await chrome.downloads.erase({ id: item.id });
    } catch {
      // Ignore history erase failures.
    }
  }
}

async function removeJobPdfFromDownloads(job: ApplyBatchJob): Promise<void> {
  const n = Number.parseInt(job.pdfName.replace(/\.pdf$/i, ""), 10);
  if (n >= 1 && n <= APPLY_BATCH_PDF_MAX) {
    await removeApplyBatchPdfsFromDownloads(n);
  }
}

function withPdfNames(list: ApplyBatchApplication[]): ApplyBatchJob[] {
  return list.map((job, i) => ({ ...job, pdfName: `${i + 1}.pdf` }));
}

function isApplyBatchJobAction(value: unknown): value is ApplyBatchJobAction {
  return value === "applied" || value === "deleted" || value === "banned";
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
        ...(isApplyBatchJobAction(stored.action) ? { action: stored.action } : {}),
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

export default function ApplyBatchSection({ hideQuestions = false }: { hideQuestions?: boolean }) {
  const [profiles, setProfiles] = useState<ExtensionProfile[]>([]);
  const [profileId, setProfileId] = useState("");
  const [jobs, setJobs] = useState<ApplyBatchJob[]>([]);
  const [detailsByProfileId, setDetailsByProfileId] = useState<Record<string, TrackedProfileDetail>>({});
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
  const [openJobsOpen, setOpenJobsOpen] = useState(false);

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
    if (!hideQuestions) {
      void refreshPaths();
    }
    const onStorage = (
      changes: { [key: string]: chrome.storage.StorageChange },
      area: string
    ) => {
      if (area === "local" && changes[FRAMES_STORAGE_KEY]) void refreshPaths();
    };
    if (!hideQuestions) {
      chrome.storage.onChanged.addListener(onStorage);
    }

    const loadStored = (): Promise<ApplyBatchPersistedState | null> =>
      new Promise((resolve) => {
        chrome.storage.local.get(APPLY_BATCH_STORAGE_KEY, (data) => {
          resolve(readPersistedApplyBatchState(data[APPLY_BATCH_STORAGE_KEY]));
        });
      });

    void Promise.all([
      loadStored(),
      loadProfileDetailsStore(),
      gqlProfiles().catch(() => [] as ExtensionProfile[]),
    ])
      .then(([stored, details, list]) => {
        setDetailsByProfileId(details);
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
      if (!hideQuestions) {
        chrome.storage.onChanged.removeListener(onStorage);
      }
      answerUnsubRef.current?.();
      clearStopTimer();
    };
  }, [hideQuestions, refreshPaths, clearStopTimer, refreshRemainingCounts]);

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

  const setJobAction = useCallback((applicationId: string, action: ApplyBatchJobAction) => {
    setJobs((prev) =>
      prev.map((job) => (job.applicationId === applicationId ? { ...job, action } : job))
    );
    setSelectedId((current) => (current === applicationId ? null : current));
  }, []);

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
      const [list, detail] = await Promise.all([
        gqlApplyBatchApplications(profileId),
        gqlProfileDetail(profileId).catch(() => null),
      ]);
      if (detail) {
        setDetailsByProfileId((prev) => {
          const next = {
            ...prev,
            [profileId]: mergeTrackedDetail(prev[profileId], valuesFromDetail(detail)),
          };
          saveProfileDetailsStore(next);
          return next;
        });
      }
      const named = withPdfNames(list);
      setJobs(named);
      selectFirst(named);
      setStatus(named.length ? `Loaded ${named.length} job(s)` : "No applying jobs found for this profile");
      return named;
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
    const n = Number.parseInt(filename.replace(/\.pdf$/i, ""), 10);
    try {
      if (n >= 1 && n <= APPLY_BATCH_PDF_MAX) {
        await removeApplyBatchPdfsFromDownloads(n);
      }
      if (chrome.downloads?.download) {
        await chrome.downloads.download({
          url,
          filename,
          conflictAction: "overwrite",
          saveAs: false,
        });
        return;
      }
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    }
  }, []);

  const handleOpen = useCallback(async () => {
    const list = await loadJobs();
    void refreshRemainingCounts(profiles.map((p) => p._id));
    if (!list.length) return;

    setStatus("Opening job tabs…");
    for (const job of list) {
      const jobrightUrl = job.link.trim();
      const originalUrl = (job.originalLink || job.link).trim();
      if (jobrightUrl) await chrome.tabs.create({ url: jobrightUrl, active: false });
      if (originalUrl && originalUrl !== jobrightUrl) {
        await chrome.tabs.create({ url: originalUrl, active: false });
      }
    }

    setStatus("Removing previous 1.pdf–5.pdf…");
    await removeApplyBatchPdfsFromDownloads();

    setStatus("Downloading resumes…");
    try {
      for (let i = 0; i < list.length; i++) {
        const job = list[i]!;
        setStatus(`Downloading ${job.pdfName}…`);
        await downloadResumeAs(job.applicationId, job.pdfName);
        // Brief gap so the browser does not coalesce/block successive downloads.
        if (i < list.length - 1) await new Promise((r) => setTimeout(r, 250));
      }
      const tabCount = list.reduce((n, job) => {
        const jobrightUrl = job.link.trim();
        const originalUrl = (job.originalLink || job.link).trim();
        return n + (jobrightUrl ? 1 : 0) + (originalUrl && originalUrl !== jobrightUrl ? 1 : 0);
      }, 0);
      setStatus(
        `Opened ${tabCount} tab(s) (jobright + original) · downloaded ${list.length} resume(s) (${list[0]?.pdfName}–${list[list.length - 1]?.pdfName})`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Resume download failed");
      setStatus(`Opened job tabs · resume download failed`);
    }
  }, [loadJobs, profiles, refreshRemainingCounts, downloadResumeAs]);

  const handleMarkApplied = useCallback(
    async (job: ApplyBatchJob) => {
      setActingId(job.applicationId);
      setError("");
      try {
        await gqlMarkApplicationApplied(job.applicationId);
        await removeJobPdfFromDownloads(job);
        setJobAction(job.applicationId, "applied");
        setStatus(`Marked applied · ${job.company}`);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Mark applied failed");
      } finally {
        setActingId(null);
      }
    },
    [setJobAction]
  );

  const handleDelete = useCallback(
    async (job: ApplyBatchJob) => {
      setActingId(job.applicationId);
      setError("");
      try {
        await gqlDeleteApplication(job.applicationId);
        await removeJobPdfFromDownloads(job);
        setJobAction(job.applicationId, "deleted");
        setStatus(`Deleted · ${job.company}`);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Delete failed");
      } finally {
        setActingId(null);
      }
    },
    [setJobAction]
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
        await gqlDeleteApplication(job.applicationId);
        await removeJobPdfFromDownloads(job);
        setJobAction(job.applicationId, "banned");
        setStatus(
          added.length > 0
            ? `Banned and deleted · ${added.join(", ")}`
            : `Already banned · deleted · ${company}`
        );
      } catch (e) {
        setError(e instanceof Error ? e.message : "Ban company failed");
      } finally {
        setActingId(null);
      }
    },
    [setJobAction]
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

      setStatus(`Waiting for answer via "${path}"…`);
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
    setStatus("");
    setError("");
  };

  return (
    <div className="space-y-3">
      <div className="flex items-end gap-2">
        <Field className="min-w-0 flex-1 gap-1">
          <div className="flex items-center gap-2">
            <WithHelp help="Loads the 5 earliest applying applications for the selected profile, opens their job tabs, replaces 1.pdf–5.pdf in Downloads (same order), and use the menu on each row to download again, mark applied, or delete.">
              <FieldLabel>Profile</FieldLabel>
            </WithHelp>
            <CopyableValue value="W:Xy7B7-DaYw5xZ#" singleLine />
          </div>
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
          onClick={() => setOpenJobsOpen(true)}
          disabled={loading || !profileId}
        >
          {loading ? "Working…" : "Open 5 jobs"}
        </Button>
      </div>
      <Dialog open={openJobsOpen} onOpenChange={setOpenJobsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Replace 1.pdf–5.pdf?</DialogTitle>
            <DialogDescription>
              Existing 1.pdf through 5.pdf in your Downloads folder (including copies like 1 (1).pdf) will
              be removed so the new resumes keep those names.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-row justify-end">
            <DialogClose render={<Button variant="outline">Cancel</Button>} />
            <Button
              disabled={loading || !profileId}
              onClick={() => {
                setOpenJobsOpen(false);
                void handleOpen();
              }}
            >
              Open jobs
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {profileId && detailsByProfileId[profileId] ? (
        <div className="@container">
          <Collapsible defaultOpen className="group/details overflow-hidden rounded-lg border bg-card text-[11px]">
            <div className="flex w-full items-center gap-1 border-b px-2 py-1.5 text-left text-muted-foreground hover:bg-muted/50 hover:text-foreground">
              <CollapsibleTrigger className="min-w-0 truncate">
                Profile details ({selectedProfileName})
              </CollapsibleTrigger>
              <HelpTip>
                <div className="space-y-0.5">
                  <div>U.S Citizen</div>
                  <div>Sponsorship: NO</div>
                  <div>Veteran: NO</div>
                  <div>Disability: NO</div>
                  <div>Race: White</div>
                  <div>Hispanic/Latino: NO</div>
                </div>
              </HelpTip>
              <CollapsibleTrigger className="ml-auto flex min-h-0 flex-1 items-center justify-end self-stretch">
                <ChevronDownIcon className="size-3.5 shrink-0 transition-transform group-data-open/details:rotate-180" />
              </CollapsibleTrigger>
            </div>
            <CollapsibleContent>
              <dl className="grid grid-cols-1 gap-x-3 gap-y-1.5 p-2 @min-[280px]:grid-cols-2 @min-[460px]:grid-cols-3 @min-[640px]:grid-cols-4">
          {PROFILE_DETAIL_FIELDS.map(({ key, label }) => {
            const field = detailsByProfileId[profileId]![key];
            const value = field.value.trim();
            const updated = isFieldUpdatedRecently(field.updatedAt);
            const updatedBadge = updated ? (
              <Badge
                variant="outline"
                className="h-4 border-emerald-600 px-1 text-[10px] leading-none text-emerald-700 dark:border-emerald-400 dark:text-emerald-300"
              >
                updated
              </Badge>
            ) : null;

            if (key === "references") {
              const references = parseReferences(value);
              return (
                <div key={key} className="col-span-full min-w-0">
                  <Collapsible defaultOpen={false} className="group/refs">
                    <CollapsibleTrigger className="flex w-full items-center gap-1 text-left text-muted-foreground hover:text-foreground">
                      <ChevronDownIcon className="size-3.5 shrink-0 transition-transform group-data-open/refs:rotate-180" />
                      <dt className="flex items-center gap-1">
                        <span>{label}</span>
                        {updatedBadge}
                        {references.length ? (
                          <span className="text-[10px] font-normal">({references.length})</span>
                        ) : null}
                      </dt>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <dd className="wrap-break-word pt-1 pl-4.5 font-medium">
                        {references.length ? (
                          <ul className="divide-y">
                            {references.map((ref, index) => (
                              <li key={`${ref.name}-${index}`} className="py-1.5 first:pt-0 last:pb-0">
                                <p className="mb-0.5 text-[10px] font-normal text-muted-foreground">No. {index + 1}</p>
                                <div className="grid grid-cols-1 gap-x-2 gap-y-0.5 @min-[280px]:grid-cols-2 @min-[460px]:grid-cols-3 @min-[640px]:grid-cols-4">
                                  {PROFILE_REFERENCE_FIELDS.map((refField) => {
                                    const refValue = ref[refField.key];
                                    if (!refValue) return null;
                                    const urlRow = isUrlDetailField(refField.key);
                                    return (
                                      <div
                                        key={refField.key}
                                        className={urlRow ? "col-span-full flex min-w-0 items-baseline gap-2" : "min-w-0"}
                                      >
                                        <p className="shrink-0 text-[10px] font-normal text-muted-foreground">{refField.label}</p>
                                        <CopyableValue value={refValue} singleLine={urlRow} />
                                      </div>
                                    );
                                  })}
                                </div>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </dd>
                    </CollapsibleContent>
                  </Collapsible>
                </div>
              );
            }

            const urlRow = isUrlDetailField(key);
            return (
              <div
                key={key}
                className={urlRow ? "col-span-full flex min-w-0 items-baseline gap-2" : "min-w-0"}
              >
                <dt className="flex shrink-0 items-center gap-1 text-muted-foreground">
                  <span>{label}</span>
                  {updatedBadge}
                </dt>
                <dd className={urlRow ? "min-w-0 truncate" : "min-w-0 wrap-break-word"}>
                  {value ? <CopyableValue value={value} singleLine={urlRow} /> : <span className="text-muted-foreground">—</span>}
                </dd>
              </div>
            );
          })}
              </dl>
            </CollapsibleContent>
          </Collapsible>
        </div>
      ) : null}
      {jobs.length > 0 && (
        <ul className="space-y-1.5">
          {jobs.map((job) => {
            const isSelected = selectedId === job.applicationId;
            const isActing = actingId === job.applicationId;
            const jobUrl = (job.originalLink || job.link).trim();
            const action = job.action;
            const actionIcon =
              action === "applied" ? (
                <CheckIcon className="text-emerald-600" />
              ) : action === "deleted" ? (
                <XIcon className="text-destructive" />
              ) : action === "banned" ? (
                <BanIcon className="text-destructive" />
              ) : null;
            const actionLabel =
              action === "applied" ? "Applied" : action === "deleted" ? "Deleted" : action === "banned" ? "Banned" : null;

            const isDone = action != null;

            return (
              <li
                key={job.applicationId}
                aria-disabled={isDone || undefined}
                className={cn(
                  "flex items-stretch overflow-hidden rounded-lg border",
                  isSelected ? "border-primary bg-primary/5" : "border-border bg-card"
                )}
              >
                <button
                  type="button"
                  disabled={isDone}
                  onClick={() => setSelectedId(job.applicationId)}
                  className={cn(
                    "flex min-w-0 flex-1 p-0 text-left text-[10px] leading-tight transition-colors",
                    isDone
                      ? "cursor-default opacity-60"
                      : isSelected
                        ? "hover:bg-primary/5"
                        : "hover:bg-muted/50"
                  )}
                >
                  <PdfHeadFrame pdfName={job.pdfName} />
                  <div className="min-w-0 flex-1 space-y-px px-1.5 py-1">
                    <div className="wrap-break-word">
                      <span className="text-muted-foreground">company: </span>
                      <span className="font-medium">{job.company || "Unknown company"}</span>
                    </div>
                    <div className="wrap-break-word">
                      <span className="text-muted-foreground">title: </span>
                      {jobUrl && !isDone ? (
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
                        <span>{job.title || jobUrl || "No title"}</span>
                      )}
                    </div>
                    <div className="wrap-break-word">
                      <span className="text-muted-foreground">profile: </span>
                      <span>{job.profileName}</span>
                    </div>
                  </div>
                </button>
                {actionIcon ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled
                    title={actionLabel ?? undefined}
                    aria-label={actionLabel ?? undefined}
                    className={cn(
                      "h-auto self-stretch rounded-none border-0 border-l disabled:opacity-100",
                      isSelected ? "border-primary" : "border-border"
                    )}
                  >
                    {isActing ? <Loader2Icon className="animate-spin" /> : actionIcon}
                  </Button>
                ) : (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    disabled={isActing || loading}
                    render={
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className={cn(
                          "h-auto self-stretch rounded-none border-0 border-l",
                          isSelected ? "border-primary hover:bg-primary/10" : "border-border hover:bg-muted/50"
                        )}
                      />
                    }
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
                )}
              </li>
            );
          })}
        </ul>
      )}
      {hideQuestions ? null : (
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
      )}
      {status && <p className="wrap-break-word text-[11px] text-muted-foreground">{status}</p>}
      {error && <FieldError>{error}</FieldError>}
    </div>
  );
}
