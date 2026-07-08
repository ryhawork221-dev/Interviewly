import { useCallback, useEffect, useRef, useState } from "react";
import { fetchWithAuth } from "../api";
import {
  gqlEarliestBotApplication,
  gqlListeningPaths,
  gqlProfileDetail,
  gqlProfileApplicationCounts,
  gqlProfiles,
  gqlSendApplicationQuestions,
  gqlDeleteApplication,
  gqlMarkApplicationApplied,
  gqlMarkApplicationWithheld,
  subscribeApplicationAnswer,
  type ExtensionProfile,
} from "../graphql";
import { parseBatchAnswers, fileFieldIdsFromQuestionsPayload } from "../bot/answers";
import { resolveBotJobOpenUrl } from "../bot/jobOpenUrl";
import type { BotResumeBlob, BotStartConfig } from "../bot/types";
import { coverLetterTextToBlob } from "../coverLetterPdf";
import { injectContentScript, sendToBotScript } from "../tabsMessage";
import { usePanelSectionOpen } from "./usePanelSectionOpen";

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

    const filename = "cover letter.pdf";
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

type BotDoneMessage = {
  action?: string;
  applicationId?: string;
  reason?: string;
  error?: string;
};

export default function BotApplySection() {
  const [paths, setPaths] = useState<string[]>([]);
  const [path, setPath] = useState("");
  const [profiles, setProfiles] = useState<ExtensionProfile[]>([]);
  const [remainingCounts, setRemainingCounts] = useState<Record<string, number>>({});
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState("Idle");
  const [error, setError] = useState("");
  const qaPathRef = useRef("");
  const jobTabIdRef = useRef<number | null>(null);
  const botConfigRef = useRef<BotStartConfig | null>(null);
  const botStartedForTabRef = useRef(false);
  const runningRef = useRef(false);
  const profilesRef = useRef<ExtensionProfile[]>([]);

  const botApplySection = usePanelSectionOpen("bot-apply");

  useEffect(() => {
    profilesRef.current = profiles;
  }, [profiles]);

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

  const runNextApplication = useCallback(async () => {
    if (!runningRef.current) return;

    setError("");
    setStatus("Fetching next bot application…");

    let next = await gqlEarliestBotApplication();
    while (runningRef.current && !next) {
      setStatus("No bot applications — waiting for new ones…");
      await sleep(5000);
      if (!runningRef.current) return;
      next = await gqlEarliestBotApplication();
    }
    if (!next) return;

    void refreshRemainingCounts(profilesRef.current.map((p) => p._id));

    setStatus("Loading profile detail…");
    const profileDetail = await gqlProfileDetail(next.profileId);

    setStatus("Exporting resume to data/application/bot/resume.pdf…");
    const exportRes = await fetchWithAuth("/api/file/export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        applicationIds: [next.applicationId],
        filenames: ["resume.pdf"],
        bot: true,
      }),
    });
    const exportData = (await exportRes.json()) as { success?: boolean; error?: string };
    if (!exportRes.ok || !exportData.success) {
      throw new Error(exportData.error ?? "Resume export failed");
    }

    setStatus("Downloading resume PDF…");
    const resume = await fetchResumeBlob(next.applicationId, next.templateId);

    const jobUrl = resolveBotJobOpenUrl(next.jobDetail.originalLink || next.jobDetail.link);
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
      resume,
    };
    botConfigRef.current = config;

    setStatus("Waiting for job tab to load…");
    await waitForTabComplete(tabId);

    setStatus("Starting bot on job tab…");
    await sendBotStart(tabId, config);
    botStartedForTabRef.current = true;
    setStatus("Running — content script is driving the apply flow");
  }, [refreshRemainingCounts]);

  const retryRunAfterDelay = useCallback(async (label: string) => {
    if (!runningRef.current) return;
    setStatus(`${label} — restarting in 5s…`);
    await sleep(5000);
    if (!runningRef.current) return;
    try {
      await runNextApplication();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Bot apply failed");
      await retryRunAfterDelay("Error");
    }
  }, [runNextApplication]);

  const handleBotDoneRef = useRef<(msg: BotDoneMessage) => Promise<void>>(async () => {});

  handleBotDoneRef.current = async (msg: BotDoneMessage) => {
    const applicationId = msg.applicationId ?? "";

    try {
      if (msg.reason === "closed" && applicationId) {
        await gqlDeleteApplication(applicationId);
        setStatus("Closed — application deleted");
      } else if (msg.reason === "success" && applicationId) {
        await gqlMarkApplicationApplied(applicationId);
        setStatus("Applied");
      } else if (msg.reason === "withheld" && applicationId) {
        await gqlMarkApplicationWithheld(applicationId);
        setStatus("Withheld");
      } else if (msg.reason === "error") {
        setError(msg.error ?? "Bot apply failed");
        setStatus("Error");
      } else if (msg.reason === "stopped") {
        setStatus("Stopped");
      } else {
        setStatus("Done");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Follow-up action failed");
      await closeJobTab();
      if (!runningRef.current) return;
      await retryRunAfterDelay("Error");
      return;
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
        void fetchWithAuth(
          `/api/admin/gmail/greenhouse-code?email=${encodeURIComponent(email)}`,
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
        void fetchWithAuth(
          `/api/admin/gmail/workday-verification-link?email=${encodeURIComponent(email)}`,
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
      if (msg?.action === "botRequestAdpVerificationCode") {
        const email = (msg as { email?: string }).email ?? "";
        void fetchWithAuth(
          `/api/admin/gmail/adp-verification-code?email=${encodeURIComponent(email)}`,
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
  useEffect(() => {
    const onUpdated = (tabId: number, changeInfo: chrome.tabs.TabChangeInfo) => {
      if (!runningRef.current) return;
      if (tabId !== jobTabIdRef.current) return;
      if (changeInfo.status !== "complete") return;
      if (!botStartedForTabRef.current) return;
      void injectContentScript(tabId, "bot.js").catch(() => {
        /* tab may be gone or not injectable */
      });
    };
    chrome.tabs.onUpdated.addListener(onUpdated);
    return () => chrome.tabs.onUpdated.removeListener(onUpdated);
  }, []);

  const refreshPaths = useCallback(async () => {
    try {
      const list = await gqlListeningPaths();
      setPaths(list);
      setPath((prev) => (prev && list.includes(prev) ? prev : list[0] ?? ""));
    } catch {
      setPaths([]);
    }
  }, []);

  useEffect(() => {
    void refreshPaths();
    void gqlProfiles()
      .then((list) => {
        setProfiles(list);
        void refreshRemainingCounts(list.map((p) => p._id));
      })
      .catch(() => {
        setProfiles([]);
      });
  }, [refreshPaths, refreshRemainingCounts]);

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
    setStatus("Stopped");
  }, [stopBatch]);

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
      await retryRunAfterDelay("Error");
    }
  }, [path, retryRunAfterDelay, runNextApplication]);

  return (
    <details
      className="panel-section"
      open={botApplySection.open}
      onToggle={botApplySection.onToggle}
    >
      <summary style={{ margin: "0 0 6px", fontSize: "12px", fontWeight: 600, cursor: "pointer" }}>
        Full bot apply
      </summary>
      <p style={{ margin: "0 0 6px", fontSize: "11px", color: "#71717a" }}>
        Opens the earliest bot job, sends profile + resume to the tab, then the content script
        detects scenes and applies on its own. It messages this panel for ChatGPT answers and
        application updates.
      </p>

      <label>Q&amp;A path (ChatGPT)</label>
      <div className="inline-row" style={{ marginTop: 0 }}>
        <select
          value={path}
          onChange={(e) => setPath(e.target.value)}
          disabled={running || paths.length === 0}
        >
          {paths.length === 0 ? (
            <option value="">No listening paths available</option>
          ) : (
            paths.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))
          )}
        </select>
        <button
          type="button"
          className="btn-secondary btn-icon"
          title="Refresh listening paths"
          onClick={() => void refreshPaths()}
          disabled={running}
        >
          ↻
        </button>
      </div>

      {Object.keys(remainingCounts).length > 0 && (() => {
        const profilesWithRemaining = profiles.filter((p) => (remainingCounts[p._id] ?? 0) > 0);
        const totalRemaining = profilesWithRemaining.reduce(
          (sum, p) => sum + (remainingCounts[p._id] ?? 0),
          0
        );
        return (
          <div style={{ margin: "0 0 8px", fontSize: "11px", color: "#3f3f46" }}>
            <div style={{ fontWeight: 600, marginBottom: "2px" }}>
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

      <div className="inline-row">
        <button
          type="button"
          className="btn-primary"
          onClick={() => void start()}
          disabled={running || !path}
        >
          {running ? "Running…" : "Start bot apply"}
        </button>
        <button type="button" className="btn-secondary" onClick={() => void stop()} disabled={!running}>
          Stop
        </button>
      </div>

      <p style={{ margin: "6px 0 0", fontSize: "11px", color: "#3f3f46", wordBreak: "break-word" }}>
        {status}
      </p>
      {error && <p className="error">{error}</p>}
    </details>
  );
}
