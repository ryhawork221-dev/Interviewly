import { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckIcon,
  CirclePauseIcon,
  CircleSlashIcon,
  Loader2Icon,
  RefreshCwIcon,
  XIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Field, FieldLabel } from "@/components/ui/field";
import { WithHelp } from "./HelpTip";
import { Marker, MarkerContent, MarkerIcon } from "@/components/ui/marker";
import { cn } from "@/lib/utils";
import { fetchWithAuth } from "../api";
import {
  gqlClaimNextBotApplication,
  gqlReleaseBotApplication,
  gqlBotApplicationResume,
  gqlListeningPaths,
  gqlProfileDetail,
  gqlProfileApplicationCounts,
  gqlProfiles,
  gqlSendApplicationQuestions,
  gqlDeleteApplication,
  gqlMarkApplicationApplied,
  gqlMarkApplicationWithheld,
  subscribeApplicationAnswer,
  type BotProfileDetailResult,
  type ExtensionProfile,
} from "../graphql";
import { parseBatchAnswers, fileFieldIdsFromQuestionsPayload } from "../bot/answers";
import { resolveBotJobOpenUrl } from "../bot/jobOpenUrl";
import { isBamboohrCareersListUrl } from "../bot/scenarios/bamboohr/bamboohrUrls";
import { isLeverExternalSuccessUrl } from "../bot/scenarios/lever/leverUrls";
import { isWorkdayMaintenanceUrl } from "../bot/scenarios/workday/workdayUrls";
import { detectScenarioId } from "../bot/scenarioId";
import type { BotResumeBlob, BotStartConfig } from "../bot/types";
import { coverLetterTextToBlob } from "../coverLetterPdf";
import {
  FRAMES_STORAGE_KEY,
  formatQaPathLabel,
  getQaPathOptions,
  type QaPathOption,
} from "../chatgpt/frames";
import { injectContentScript, sendToBotScript } from "../tabsMessage";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

async function fetchResumeBlob(applicationId: string, templateId?: string): Promise<BotResumeBlob> {
  const params = new URLSearchParams({ applicationId });
  if (templateId) params.set("templateId", templateId);
  const res = await fetchWithAuth(`/api/file/download?${params}`);
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error ?? "Resume download failed");
  }
  const buffer = await res.arrayBuffer();
  return { dataBase64: arrayBufferToBase64(buffer), filename: "resume.pdf" };
}

/** Same API for local and remote paths — local frames answer via server subscription. */
function askChatGpt(
  applicationId: string,
  path: string,
  questions: string
): Promise<Record<string, string | string[]>> {
  return new Promise((resolve, reject) => {
    let unsub: (() => void) | null = null;
    gqlSendApplicationQuestions({ applicationId, path, questions })
      .then((trackId) => {
        unsub = subscribeApplicationAnswer(trackId, {
          next: (answer) => {
            unsub?.();
            resolve(parseBatchAnswers(answer));
          },
          error: (e) => {
            unsub?.();
            reject(e instanceof Error ? e : new Error("Answer subscription error"));
          },
        });
      })
      .catch(reject);
  });
}

function buildCoverLetterBlobsFromAnswers(
  questions: string,
  answers: Record<string, string | string[]>
): Record<string, BotResumeBlob> | undefined {
  const fileIds = fileFieldIdsFromQuestionsPayload(questions);
  if (fileIds.length === 0) return undefined;

  const blobs: Record<string, BotResumeBlob> = {};
  for (const id of fileIds) {
    const raw = answers[id];
    const text = Array.isArray(raw) ? raw.join("\n") : raw;
    if (typeof text !== "string" || !text.trim()) continue;

    const filename =
      id === "cover_letter" || /cover[_.\s-]*letter/i.test(id)
        ? "cover letter.pdf"
        : "document.pdf";
    blobs[id] = coverLetterTextToBlob(text.trim(), filename);
  }

  return Object.keys(blobs).length > 0 ? blobs : undefined;
}

async function askChatGptWithFileBlobs(
  applicationId: string,
  path: string,
  questions: string
): Promise<{
  answers: Record<string, string | string[]>;
  coverLetterBlobs?: Record<string, BotResumeBlob>;
}> {
  const answers = await askChatGpt(applicationId, path, questions);
  const coverLetterBlobs = buildCoverLetterBlobsFromAnswers(questions, answers);
  return { answers, coverLetterBlobs };
}

async function waitForTabComplete(tabId: number, timeoutMs = 60_000): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      chrome.tabs.onUpdated.removeListener(listener);
      fn();
    };

    const timeout = setTimeout(() => {
      finish(() => reject(new Error("Job tab load timeout")));
    }, timeoutMs);

    const listener = (id: number, info: chrome.tabs.TabChangeInfo) => {
      if (id !== tabId || info.status !== "complete") return;
      finish(resolve);
    };

    chrome.tabs.onUpdated.addListener(listener);
    void chrome.tabs.get(tabId).then((tab) => {
      if (tab.status === "complete") finish(resolve);
    }).catch((e) => finish(() => reject(e instanceof Error ? e : new Error(String(e)))));
  });
}

async function openTabUntilLoadedAndClose(url: string, settleMs = 0): Promise<void> {
  const tab = await chrome.tabs.create({ url, active: false });
  if (tab.id == null) throw new Error("Failed to open verification tab");
  try {
    await waitForTabComplete(tab.id);
    if (settleMs > 0) await sleep(settleMs);
  } finally {
    try {
      await chrome.tabs.remove(tab.id);
    } catch {
      /* tab may already be closed */
    }
  }
}

async function sendBotStart(tabId: number, config: BotStartConfig): Promise<void> {
  for (let i = 0; i < 8; i++) {
    try {
      await sendToBotScript(tabId, { action: "botStart", config });
      return;
    } catch {
      await sleep(1000);
    }
  }
  throw new Error("Could not start bot on job tab");
}

type EmailPollKind =
  | "workdayVerification"
  | "workdayPasswordReset"
  | "paycomPasswordReset"
  | "greenhouseCode"
  | "adpVerification";

function emailPollAfterKey(applicationId: string, kind: EmailPollKind): string {
  return `${applicationId}:${kind}`;
}

/** Stable UTC epoch seconds for Gmail `after:` — captured once per apply poll kind. */
function ensureEmailPollAfterSeconds(
  store: Record<string, number>,
  applicationId: string,
  kind: EmailPollKind
): number {
  const key = emailPollAfterKey(applicationId, kind);
  const existing = store[key];
  if (existing != null) return existing;
  // Small skew buffer so mail already in flight still matches.
  const afterSeconds = Math.floor((Date.now() - 5_000) / 1000);
  store[key] = afterSeconds;
  return afterSeconds;
}

function clearEmailPollAfterSeconds(store: Record<string, number>, applicationId: string): void {
  const prefix = `${applicationId}:`;
  for (const key of Object.keys(store)) {
    if (key.startsWith(prefix)) delete store[key];
  }
}

type BotDoneMessage = {
  action?: string;
  applicationId?: string;
  reason?: string;
  error?: string;
  questions?: {
    question: string;
    answer: string | string[];
    type: string;
    required: boolean;
  }[];
  coverLetter?: string;
};

type BotApplyLogStatus = "running" | "success" | "failure" | "withheld" | "stopped";

const BOT_APPLY_LOG_STORAGE_KEY = "botApplyLog";

interface BotApplyLogPersisted {
  currentLog: BotApplyLogEntry | null;
  recentLogs: BotApplyLogEntry[];
}

function isBotApplyLogEntry(value: unknown): value is BotApplyLogEntry {
  if (!value || typeof value !== "object") return false;
  const row = value as BotApplyLogEntry;
  return typeof row.applicationId === "string" && typeof row.startedAt === "number";
}

function readPersistedBotApplyLogs(raw: unknown): BotApplyLogPersisted {
  if (!raw || typeof raw !== "object") {
    return { currentLog: null, recentLogs: [] };
  }
  const data = raw as Partial<BotApplyLogPersisted>;
  const recentLogs = Array.isArray(data.recentLogs)
    ? data.recentLogs.filter(isBotApplyLogEntry)
    : [];
  const currentLog = isBotApplyLogEntry(data.currentLog) ? data.currentLog : null;

  if (currentLog?.status === "running") {
    const stopped: BotApplyLogEntry = {
      ...currentLog,
      status: "stopped",
      finishedAt: Date.now(),
    };
    return {
      currentLog: null,
      recentLogs: [stopped, ...recentLogs].slice(0, 10),
    };
  }

  return { currentLog, recentLogs };
}

interface BotApplyLogEntry {
  applicationId: string;
  company: string;
  jobTitle: string;
  profileName: string;
  status: BotApplyLogStatus;
  startedAt: number;
  finishedAt?: number;
  scenarioId?: string;
}

function profileDisplayName(
  profileId: string,
  detail: BotProfileDetailResult,
  profiles: ExtensionProfile[]
): string {
  const fromDetail = [detail.firstName, detail.lastName].filter(Boolean).join(" ").trim();
  if (fromDetail) return fromDetail;
  const profile = profiles.find((p) => p._id === profileId);
  return profile?.profile?.info?.name?.trim() || profileId;
}

function reasonToLogStatus(reason?: string): BotApplyLogStatus {
  if (reason === "success") return "success";
  if (reason === "withheld") return "withheld";
  if (reason === "stopped") return "stopped";
  return "failure";
}

function elapsedSeconds(entry: BotApplyLogEntry, now: number): number {
  const end = entry.finishedAt ?? now;
  return Math.max(0, Math.round((end - entry.startedAt) / 1000));
}

function formatScenarioHeadline(entry: BotApplyLogEntry, now: number): string {
  const id = entry.scenarioId || "—";
  return `${id} - ${elapsedSeconds(entry, now)}s`;
}

function BotApplyLogRow({ entry, now }: { entry: BotApplyLogEntry; now: number }) {
  const headline = formatScenarioHeadline(entry, now);
  const company = entry.company.trim() || "Unknown company";
  const title = entry.jobTitle.trim() || "Unknown title";
  const profile = entry.profileName.trim() || "Unknown profile";
  let icon = <Loader2Icon className="animate-spin" />;
  let colorClass = "text-muted-foreground";

  switch (entry.status) {
    case "success":
      icon = <CheckIcon />;
      colorClass = "text-success";
      break;
    case "failure":
      icon = <XIcon />;
      colorClass = "text-destructive";
      break;
    case "withheld":
      icon = <CirclePauseIcon />;
      colorClass = "text-warning";
      break;
    case "stopped":
      icon = <CircleSlashIcon />;
      colorClass = "text-foreground";
      break;
  }

  return (
    <Marker
      className="items-start text-[11px] leading-snug text-muted-foreground"
      role={entry.status === "running" ? "status" : undefined}
    >
      <MarkerIcon className={cn("mt-0.5 size-3.5 [&_svg:not([class*='size-'])]:size-3.5", colorClass)}>
        {icon}
      </MarkerIcon>
      <MarkerContent className={cn("min-w-0 flex-1", colorClass)}>
        <span className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate font-semibold">{headline}</span>
          <span className="max-w-[50%] shrink-0 truncate italic text-right" title={profile}>
            {profile}
          </span>
        </span>
        <span className="block truncate" title={`${company} · ${title}`}>
          {company} · <span className="italic">{title}</span>
        </span>
      </MarkerContent>
    </Marker>
  );
}

function BotApplyActivityLog({
  current,
  recent,
  now,
  status,
  error,
}: {
  current: BotApplyLogEntry | null;
  recent: BotApplyLogEntry[];
  now: number;
  status: string;
  error: string;
}) {
  return (
    <div className="space-y-1.5">
      <Marker role="status" className="items-start text-[11px] leading-snug">
        <MarkerContent className="shimmer wrap-break-word">{status}</MarkerContent>
      </Marker>
      {error ? (
        <Marker className="items-start text-[11px] leading-snug">
          <MarkerContent className="shimmer wrap-break-word text-destructive">{error}</MarkerContent>
        </Marker>
      ) : null}
      {current && <BotApplyLogRow entry={current} now={now} />}
      {recent.map((entry) => (
        <BotApplyLogRow
          key={`${entry.applicationId}-${entry.finishedAt ?? 0}`}
          entry={entry}
          now={now}
        />
      ))}
    </div>
  );
}

export default function BotApplySection() {
  const [pathOptions, setPathOptions] = useState<QaPathOption[]>([]);
  const [path, setPath] = useState("");
  const [profiles, setProfiles] = useState<ExtensionProfile[]>([]);
  const [remainingCounts, setRemainingCounts] = useState<Record<string, number>>({});
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState("Idle");
  const [error, setError] = useState("");
  const [currentLog, setCurrentLog] = useState<BotApplyLogEntry | null>(null);
  const [recentLogs, setRecentLogs] = useState<BotApplyLogEntry[]>([]);
  const [logClock, setLogClock] = useState(() => Date.now());
  const qaPathRef = useRef("");
  const jobTabIdRef = useRef<number | null>(null);
  const botConfigRef = useRef<BotStartConfig | null>(null);
  const botStartedForTabRef = useRef(false);
  const runningRef = useRef(false);
  const claimedApplicationIdRef = useRef<string | null>(null);
  const profilesRef = useRef<ExtensionProfile[]>([]);
  const currentLogRef = useRef<BotApplyLogEntry | null>(null);
  const emailPollAfterRef = useRef<Record<string, number>>({});
  const logsHydratedRef = useRef(false);

  useEffect(() => {
    chrome.storage.local.get(BOT_APPLY_LOG_STORAGE_KEY, (data) => {
      const persisted = readPersistedBotApplyLogs(data[BOT_APPLY_LOG_STORAGE_KEY]);
      setCurrentLog(persisted.currentLog);
      setRecentLogs(persisted.recentLogs);
      currentLogRef.current = persisted.currentLog;
      logsHydratedRef.current = true;
    });
  }, []);

  useEffect(() => {
    if (!logsHydratedRef.current) return;
    const state: BotApplyLogPersisted = { currentLog, recentLogs };
    void chrome.storage.local.set({ [BOT_APPLY_LOG_STORAGE_KEY]: state });
  }, [currentLog, recentLogs]);

  useEffect(() => {
    profilesRef.current = profiles;
  }, [profiles]);

  useEffect(() => {
    currentLogRef.current = currentLog;
  }, [currentLog]);

  useEffect(() => {
    if (!currentLog || currentLog.status !== "running") return;
    const id = window.setInterval(() => setLogClock(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [currentLog]);

  const finalizeCurrentLog = useCallback((status: BotApplyLogStatus) => {
    const current = currentLogRef.current;
    if (!current) return;
    const completed: BotApplyLogEntry = { ...current, status, finishedAt: Date.now() };
    setRecentLogs((prev) => [completed, ...prev].slice(0, 10));
    setCurrentLog(null);
    currentLogRef.current = null;
  }, []);

  const refreshRemainingCounts = useCallback(async (profileIds: string[]) => {
    const ids = profileIds.filter(Boolean);
    if (!ids.length) {
      setRemainingCounts({});
      return;
    }
    try {
      const rows = await gqlProfileApplicationCounts(ids, {
        bot: "bot",
        statuses: ["applying"],
      });
      const next: Record<string, number> = {};
      for (const row of rows) {
        const remaining = row.bot?.applying ?? 0;
        if (remaining > 0) next[row.profileId] = remaining;
      }
      setRemainingCounts(next);
    } catch {
      // ignore count refresh failures
    }
  }, []);

  const closeJobTab = useCallback(async () => {
    const tabId = jobTabIdRef.current;
    jobTabIdRef.current = null;
    if (tabId == null) return;
    try {
      await chrome.tabs.remove(tabId);
    } catch {
      /* tab may already be closed */
    }
  }, []);

  const stopBatch = useCallback(() => {
    runningRef.current = false;
    setRunning(false);
  }, []);

  const releaseClaimedApplication = useCallback(async () => {
    const id = claimedApplicationIdRef.current;
    claimedApplicationIdRef.current = null;
    if (!id) return;
    try {
      await gqlReleaseBotApplication(id);
    } catch {
      /* already applied / withheld / deleted */
    }
  }, []);

  const runNextApplication = useCallback(async () => {
    if (!runningRef.current) return;

    setError("");
    setStatus("Fetching next bot application…");

    let next = await gqlClaimNextBotApplication();
    while (runningRef.current && !next) {
      setStatus("No bot applications — waiting for new ones…");
      await sleep(5000);
      if (!runningRef.current) return;
      next = await gqlClaimNextBotApplication();
    }
    if (!next) return;

    claimedApplicationIdRef.current = next.applicationId;
    void refreshRemainingCounts(profilesRef.current.map((p) => p._id));

    try {
      setStatus("Loading profile detail…");
      const profileDetail = await gqlProfileDetail(next.profileId);
      const applicationResume = await gqlBotApplicationResume(next.applicationId);
      const profileName = profileDisplayName(next.profileId, profileDetail, profilesRef.current);
      const jobUrl = resolveBotJobOpenUrl(next.jobDetail.originalLink || next.jobDetail.link);
      setCurrentLog({
        applicationId: next.applicationId,
        company: next.jobDetail.company,
        jobTitle: next.jobDetail.title,
        profileName,
        status: "running",
        startedAt: Date.now(),
        scenarioId: detectScenarioId(jobUrl) ?? undefined,
      });

      setStatus("Downloading resume PDF…");
      const resume = await fetchResumeBlob(next.applicationId, next.templateId);

      setStatus(`Opening ${jobUrl}…`);
      const tab = await chrome.tabs.create({
        url: jobUrl,
        active: true,
      });
      const tabId = tab.id ?? null;
      if (tabId == null) throw new Error("Could not open job tab");
      jobTabIdRef.current = tabId;
      botStartedForTabRef.current = false;

      const config: BotStartConfig = {
        applicationId: next.applicationId,
        qaPath: qaPathRef.current,
        profileDetail,
        applicationResume,
        resume,
      };
      botConfigRef.current = config;

      setStatus("Waiting for job tab to load…");
      await waitForTabComplete(tabId);

      setStatus("Starting bot on job tab…");
      await sendBotStart(tabId, config);
      botStartedForTabRef.current = true;
      setStatus("Running — content script is driving the apply flow");
    } catch (e) {
      await releaseClaimedApplication();
      throw e;
    }
  }, [refreshRemainingCounts, releaseClaimedApplication]);

  const retryRunAfterDelay = useCallback(async (label: string) => {
    if (!runningRef.current) return;
    setStatus(`${label} — restarting in 5s…`);
    await sleep(5000);
    if (!runningRef.current) return;
    try {
      await runNextApplication();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Bot apply failed");
      if (currentLogRef.current) {
        finalizeCurrentLog("failure");
      }
      await retryRunAfterDelay("Error");
    }
  }, [finalizeCurrentLog, runNextApplication]);

  const handleBotDoneRef = useRef<(msg: BotDoneMessage) => Promise<void>>(async () => {});

  handleBotDoneRef.current = async (msg: BotDoneMessage) => {
    const applicationId = msg.applicationId ?? "";
    const logStatus = reasonToLogStatus(msg.reason);

    if (applicationId) {
      clearEmailPollAfterSeconds(emailPollAfterRef.current, applicationId);
    }

    try {
      if (msg.reason === "closed" && applicationId) {
        await gqlDeleteApplication(applicationId);
        claimedApplicationIdRef.current = null;
        setStatus("Closed — application deleted");
      } else if (msg.reason === "success" && applicationId) {
        await gqlMarkApplicationApplied(applicationId, {
          questions: msg.questions,
          coverLetter: msg.coverLetter,
        });
        claimedApplicationIdRef.current = null;
        setStatus("Applied");
      } else if (msg.reason === "withheld" && applicationId) {
        await gqlMarkApplicationWithheld(applicationId);
        claimedApplicationIdRef.current = null;
        setStatus("Withheld");
      } else if (msg.reason === "error") {
        await releaseClaimedApplication();
        setError(msg.error ?? "Bot apply failed");
        setStatus("Error");
      } else if (msg.reason === "stopped") {
        await releaseClaimedApplication();
        setStatus("Stopped");
      } else {
        await releaseClaimedApplication();
        setStatus("Done");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Follow-up action failed");
      finalizeCurrentLog("failure");
      await closeJobTab();
      if (!runningRef.current) return;
      await retryRunAfterDelay("Error");
      return;
    }

    if (
      currentLogRef.current &&
      (!applicationId || currentLogRef.current.applicationId === applicationId)
    ) {
      finalizeCurrentLog(logStatus);
    }

    await closeJobTab();

    if (!runningRef.current) return;
    if (msg.reason === "error" || msg.reason === "stopped") {
      await retryRunAfterDelay(msg.reason === "error" ? "Error" : "Stopped");
      return;
    }

    try {
      await runNextApplication();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Bot apply failed");
      if (currentLogRef.current) {
        finalizeCurrentLog("failure");
      }
      await retryRunAfterDelay("Error");
    }
  };

  // Content script -> side panel gateway (GraphQL / ChatGPT relay).
  useEffect(() => {
    const listener = (
      msg: BotDoneMessage & { questions?: string },
      _sender: chrome.runtime.MessageSender,
      sendResponse: (response: unknown) => void
    ): boolean | undefined => {
      if (msg?.action === "botRequestAnswers") {
        const applicationId = msg.applicationId ?? "";
        const questions = msg.questions ?? "";
        void askChatGptWithFileBlobs(applicationId, qaPathRef.current, questions)
          .then(({ answers, coverLetterBlobs }) =>
            sendResponse({ ok: true, answers, coverLetterBlobs })
          )
          .catch((e) =>
            sendResponse({
              ok: false,
              error: e instanceof Error ? e.message : "ChatGPT request failed",
            })
          );
        return true;
      }
      if (msg?.action === "botRequestGreenhouseCode") {
        const email = (msg as { email?: string }).email ?? "";
        const applicationId = (msg as { applicationId?: string }).applicationId ?? "";
        const afterSeconds = ensureEmailPollAfterSeconds(
          emailPollAfterRef.current,
          applicationId,
          "greenhouseCode"
        );
        void fetchWithAuth(
          `/api/admin/gmail/greenhouse-code?email=${encodeURIComponent(email)}&after=${encodeURIComponent(String(afterSeconds))}`,
          { cache: "no-store" }
        )
          .then(async (res) => {
            const data = (await res.json()) as { ok?: boolean; code?: string | null; error?: string };
            if (!res.ok || !data.ok) {
              sendResponse({ ok: false, error: data.error ?? "Gmail code lookup failed" });
              return;
            }
            sendResponse({ ok: true, code: data.code ?? null });
          })
          .catch((e) =>
            sendResponse({
              ok: false,
              error: e instanceof Error ? e.message : "Gmail code lookup failed",
            })
          );
        return true;
      }
      if (msg?.action === "botRequestWorkdayVerificationLink") {
        const email = (msg as { email?: string }).email ?? "";
        const applicationId = (msg as { applicationId?: string }).applicationId ?? "";
        const afterSeconds = ensureEmailPollAfterSeconds(
          emailPollAfterRef.current,
          applicationId,
          "workdayVerification"
        );
        void fetchWithAuth(
          `/api/admin/gmail/workday-verification-link?email=${encodeURIComponent(email)}&after=${encodeURIComponent(String(afterSeconds))}`,
          { cache: "no-store" }
        )
          .then(async (res) => {
            const data = (await res.json()) as { ok?: boolean; link?: string | null; error?: string };
            if (!res.ok || !data.ok) {
              sendResponse({ ok: false, error: data.error ?? "Gmail verification lookup failed" });
              return;
            }
            sendResponse({ ok: true, link: data.link ?? null });
          })
          .catch((e) =>
            sendResponse({
              ok: false,
              error: e instanceof Error ? e.message : "Gmail verification lookup failed",
            })
          );
        return true;
      }
      if (msg?.action === "botRequestWorkdayPasswordResetLink") {
        const email = (msg as { email?: string }).email ?? "";
        const applicationId = (msg as { applicationId?: string }).applicationId ?? "";
        const afterSeconds = ensureEmailPollAfterSeconds(
          emailPollAfterRef.current,
          applicationId,
          "workdayPasswordReset"
        );
        void fetchWithAuth(
          `/api/admin/gmail/workday-password-reset-link?email=${encodeURIComponent(email)}&after=${encodeURIComponent(String(afterSeconds))}`,
          { cache: "no-store" }
        )
          .then(async (res) => {
            const data = (await res.json()) as { ok?: boolean; link?: string | null; error?: string };
            if (!res.ok || !data.ok) {
              sendResponse({ ok: false, error: data.error ?? "Gmail password reset lookup failed" });
              return;
            }
            sendResponse({ ok: true, link: data.link ?? null });
          })
          .catch((e) =>
            sendResponse({
              ok: false,
              error: e instanceof Error ? e.message : "Gmail password reset lookup failed",
            })
          );
        return true;
      }
      if (msg?.action === "botRequestPaycomPasswordResetLink") {
        const email = (msg as { email?: string }).email ?? "";
        const applicationId = (msg as { applicationId?: string }).applicationId ?? "";
        const afterSeconds = ensureEmailPollAfterSeconds(
          emailPollAfterRef.current,
          applicationId,
          "paycomPasswordReset"
        );
        void fetchWithAuth(
          `/api/admin/gmail/paycom-password-reset-link?email=${encodeURIComponent(email)}&after=${encodeURIComponent(String(afterSeconds))}`,
          { cache: "no-store" }
        )
          .then(async (res) => {
            const data = (await res.json()) as { ok?: boolean; link?: string | null; error?: string };
            if (!res.ok || !data.ok) {
              sendResponse({
                ok: false,
                error: data.error ?? "Gmail Paycom password reset lookup failed",
              });
              return;
            }
            sendResponse({ ok: true, link: data.link ?? null });
          })
          .catch((e) =>
            sendResponse({
              ok: false,
              error: e instanceof Error ? e.message : "Gmail Paycom password reset lookup failed",
            })
          );
        return true;
      }
      if (msg?.action === "botRequestAdpVerificationCode") {
        const email = (msg as { email?: string }).email ?? "";
        const applicationId = (msg as { applicationId?: string }).applicationId ?? "";
        const afterSeconds = ensureEmailPollAfterSeconds(
          emailPollAfterRef.current,
          applicationId,
          "adpVerification"
        );
        void fetchWithAuth(
          `/api/admin/gmail/adp-verification-code?email=${encodeURIComponent(email)}&after=${encodeURIComponent(String(afterSeconds))}`,
          { cache: "no-store" }
        )
          .then(async (res) => {
            const data = (await res.json()) as { ok?: boolean; code?: string | null; error?: string };
            if (!res.ok || !data.ok) {
              sendResponse({ ok: false, error: data.error ?? "Gmail ADP code lookup failed" });
              return;
            }
            sendResponse({ ok: true, code: data.code ?? null });
          })
          .catch((e) =>
            sendResponse({
              ok: false,
              error: e instanceof Error ? e.message : "Gmail ADP code lookup failed",
            })
          );
        return true;
      }
      if (msg?.action === "botOpenTabUntilLoadedAndClose") {
        const url = (msg as { url?: string }).url ?? "";
        const settleMs = (msg as { settleMs?: number }).settleMs ?? 0;
        if (!url) {
          sendResponse({ ok: false, error: "url is required" });
          return true;
        }
        void openTabUntilLoadedAndClose(url, settleMs)
          .then(() => sendResponse({ ok: true }))
          .catch((e) =>
            sendResponse({
              ok: false,
              error: e instanceof Error ? e.message : "Failed to open verification tab",
            })
          );
        return true;
      }
      if (msg?.action === "botDone") {
        void handleBotDoneRef.current(msg);
        return false;
      }
      return undefined;
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, []);

  // Re-inject bot.js after navigations/reloads; content script resumes via sessionStorage.
  // Also detect Lever company-site thank-you redirects (?LeverAppId=) — sessionStorage
  // does not survive the cross-origin navigation, so the content runner cannot resume.
  // Workday planned-maintenance redirects to community.workday.com/maintenance-page —
  // same cross-origin loss; treat as job closed.
  // BambooHR closed jobs redirect to the org /careers listing (Current Openings).
  // UltiPro hops recruiting[2].ultipro.com ↔ signin[-us].ultipro.com — re-seed botStart there.
  useEffect(() => {
    const onUpdated = (tabId: number, changeInfo: chrome.tabs.TabChangeInfo) => {
      if (!runningRef.current) return;
      if (tabId !== jobTabIdRef.current) return;
      if (!botStartedForTabRef.current) return;

      const maybeUrl = changeInfo.url;
      if (maybeUrl && isLeverExternalSuccessUrl(maybeUrl)) {
        const log = currentLogRef.current;
        if (log?.status === "running") {
          void handleBotDoneRef.current({
            action: "botDone",
            applicationId: log.applicationId,
            reason: "success",
          });
        }
        return;
      }
      if (maybeUrl && isWorkdayMaintenanceUrl(maybeUrl)) {
        const log = currentLogRef.current;
        if (log?.status === "running") {
          void handleBotDoneRef.current({
            action: "botDone",
            applicationId: log.applicationId,
            reason: "closed",
          });
        }
        return;
      }
      if (maybeUrl && isBamboohrCareersListUrl(maybeUrl)) {
        const log = currentLogRef.current;
        if (log?.status === "running") {
          void handleBotDoneRef.current({
            action: "botDone",
            applicationId: log.applicationId,
            reason: "closed",
          });
        }
        return;
      }

      if (changeInfo.status !== "complete") return;

      void chrome.tabs.get(tabId).then((tab) => {
        const url = tab.url ?? "";
        if (isLeverExternalSuccessUrl(url)) {
          const log = currentLogRef.current;
          if (log?.status === "running") {
            void handleBotDoneRef.current({
              action: "botDone",
              applicationId: log.applicationId,
              reason: "success",
            });
          }
          return;
        }
        if (isWorkdayMaintenanceUrl(url) || isBamboohrCareersListUrl(url)) {
          const log = currentLogRef.current;
          if (log?.status === "running") {
            void handleBotDoneRef.current({
              action: "botDone",
              applicationId: log.applicationId,
              reason: "closed",
            });
          }
          return;
        }
        void (async () => {
          try {
            await injectContentScript(tabId, "bot.js");
            const config = botConfigRef.current;
            // Cross-origin UltiPro auth loses sessionStorage — re-send botStart.
            if (config && /(?:^|\.)ultipro\.com$/i.test(new URL(url).hostname)) {
              await sendBotStart(tabId, config);
            }
          } catch {
            /* tab may be gone or not injectable */
          }
        })();
      }).catch(() => {
        /* tab may be gone */
      });
    };
    chrome.tabs.onUpdated.addListener(onUpdated);
    return () => chrome.tabs.onUpdated.removeListener(onUpdated);
  }, []);

  const refreshPaths = useCallback(async () => {
    try {
      const list = await gqlListeningPaths();
      const options = await getQaPathOptions(list);
      setPathOptions(options);
      setPath((prev) => {
        if (prev && options.some((o) => o.path === prev)) return prev;
        return options[0]?.path ?? "";
      });
    } catch {
      const options = await getQaPathOptions([]).catch(() => [] as QaPathOption[]);
      setPathOptions(options);
      setPath((prev) => {
        if (prev && options.some((o) => o.path === prev)) return prev;
        return options[0]?.path ?? "";
      });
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
    return () => chrome.storage.onChanged.removeListener(onStorage);
  }, [refreshPaths]);

  useEffect(() => {
    void gqlProfiles()
      .then((list) => {
        setProfiles(list);
        void refreshRemainingCounts(list.map((p) => p._id));
      })
      .catch(() => {
        setProfiles([]);
      });
  }, [refreshRemainingCounts]);

  const stop = useCallback(async () => {
    stopBatch();
    const tabId = jobTabIdRef.current;
    if (tabId != null) {
      try {
        await sendToBotScript(tabId, { action: "botStop" });
      } catch {
        /* tab may already be closed */
      }
    }
    await releaseClaimedApplication();
    if (currentLogRef.current) {
      finalizeCurrentLog("stopped");
    }
    setStatus("Stopped");
  }, [finalizeCurrentLog, releaseClaimedApplication, stopBatch]);

  const start = useCallback(async () => {
    if (!path) {
      setError("Select a Q&A path for ChatGPT");
      return;
    }

    qaPathRef.current = path;
    runningRef.current = true;
    setRunning(true);
    setError("");

    try {
      await runNextApplication();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Bot apply failed");
      if (currentLogRef.current) {
        finalizeCurrentLog("failure");
      }
      await retryRunAfterDelay("Error");
    }
  }, [finalizeCurrentLog, path, retryRunAfterDelay, runNextApplication]);

  return (
    <div className="space-y-3">
      <Field className="gap-1">
        <WithHelp help="Opens the earliest bot job, sends profile + resume to the tab, then the content script detects scenes and applies on its own. It messages this panel for ChatGPT answers and application updates.">
          <FieldLabel>Q&amp;A path (ChatGPT)</FieldLabel>
        </WithHelp>
        <div className="flex items-center gap-2">
          <NativeSelect
            size="sm"
            className="min-w-0 flex-1"
            value={path}
            onChange={(e) => setPath(e.target.value)}
            disabled={running || pathOptions.length === 0}
          >
            {pathOptions.length === 0 ? (
              <NativeSelectOption value="">No listening paths available</NativeSelectOption>
            ) : (
              pathOptions.map((o) => (
                <NativeSelectOption key={o.path} value={o.path}>
                  {formatQaPathLabel(o)}
                </NativeSelectOption>
              ))
            )}
          </NativeSelect>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            title="Refresh listening paths"
            onClick={() => void refreshPaths()}
            disabled={running}
          >
            <RefreshCwIcon />
          </Button>
        </div>
      </Field>

      {Object.keys(remainingCounts).length > 0 && (() => {
        const profilesWithRemaining = profiles.filter((p) => (remainingCounts[p._id] ?? 0) > 0);
        const totalRemaining = profilesWithRemaining.reduce(
          (sum, p) => sum + (remainingCounts[p._id] ?? 0),
          0
        );
        return (
          <div className="text-[11px] text-muted-foreground">
            <div className="mb-0.5 font-semibold text-foreground">
              Remaining bot applications ({totalRemaining})
            </div>
            {profilesWithRemaining.map((p) => (
              <div key={p._id}>
                {(p.profile?.info?.name || p._id)}: {remainingCounts[p._id]}
              </div>
            ))}
          </div>
        );
      })()}

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          onClick={() => void start()}
          disabled={running || !path}
        >
          {running ? (
            <>
              <Loader2Icon className="animate-spin" />
              Running…
            </>
          ) : (
            "Start bot apply"
          )}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => void stop()} disabled={!running}>
          Stop
        </Button>
      </div>

      <BotApplyActivityLog
        current={currentLog}
        recent={recentLogs}
        now={logClock}
        status={status}
        error={error}
      />
    </div>
  );
}
