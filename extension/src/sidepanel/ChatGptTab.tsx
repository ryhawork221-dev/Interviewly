import { useCallback, useEffect, useRef, useState } from "react";
import {
  gqlExtensionImportJobJson,
  gqlExtensionPendingJobJson,
  gqlRelayPromptContent,
  gqlRelayPrompts,
} from "../graphql";
import { parseAndValidateResumeFromCode } from "../parseResumeJson";
import { sendToChatGptScript } from "../tabsMessage";
import RelayListener from "./RelayListener";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default function ChatGptTab() {
  const [autoPromptId, setAutoPromptId] = useState("");
  const [autoPromptOptions, setAutoPromptOptions] = useState<{ id: string; name: string }[]>([]);
  const [autoBatchSize, setAutoBatchSize] = useState("10");
  const [autoDelayBeforePollMs, setAutoDelayBeforePollMs] = useState("2000");
  const [autoDelayAfterDoneMs, setAutoDelayAfterDoneMs] = useState("1200");
  const [autoRunning, setAutoRunning] = useState(false);
  const [autoStarting, setAutoStarting] = useState(false);
  const [autoProcessed, setAutoProcessed] = useState(0);
  const [autoRemaining, setAutoRemaining] = useState<number | null>(null);
  const [autoStatus, setAutoStatus] = useState("Idle");
  const [autoLastError, setAutoLastError] = useState("");
  const [autoLastCodePreview, setAutoLastCodePreview] = useState("");
  const [autoCurrentJsonPreview, setAutoCurrentJsonPreview] = useState("");
  const [autoChatTabId, setAutoChatTabId] = useState<number | null>(null);

  const autoRunningRef = useRef(false);
  const autoInitialPromptRef = useRef("");

  useEffect(() => {
    chrome.storage.local.get(
      ["autoPromptId", "autoBatchSize", "autoDelayBeforePollMs", "autoDelayAfterDoneMs"],
      (data) => {
        if (typeof data.autoPromptId === "string") setAutoPromptId(data.autoPromptId);
        if (typeof data.autoBatchSize === "string") setAutoBatchSize(data.autoBatchSize);
        if (typeof data.autoDelayBeforePollMs === "string") {
          setAutoDelayBeforePollMs(data.autoDelayBeforePollMs);
        }
        if (typeof data.autoDelayAfterDoneMs === "string") {
          setAutoDelayAfterDoneMs(data.autoDelayAfterDoneMs);
        }
      }
    );
  }, []);

  useEffect(() => {
    void gqlRelayPrompts()
      .then((options) => {
        setAutoPromptOptions(options);
        setAutoPromptId((current) => {
          if (current && options.some((option) => option.id === current)) return current;
          return options[0]?.id ?? "";
        });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    chrome.storage.local.set({
      autoPromptId,
      autoBatchSize,
      autoDelayBeforePollMs,
      autoDelayAfterDoneMs,
    });
  }, [autoBatchSize, autoDelayAfterDoneMs, autoDelayBeforePollMs, autoPromptId]);

  useEffect(() => {
    autoRunningRef.current = autoRunning;
  }, [autoRunning]);

  const sendMessageToTab = useCallback(async (tabId: number, message: unknown) => {
    return sendToChatGptScript<Record<string, unknown>>(tabId, message);
  }, []);

  const getChatGptTab = useCallback(async (): Promise<chrome.tabs.Tab | null> => {
    const tabs = await chrome.tabs.query({});
    return (
      tabs.find((tab) => /^https:\/\/(chatgpt\.com|chat\.openai\.com)\//i.test(tab.url ?? "")) ??
      null
    );
  }, []);

  const toggleAutoRun = useCallback(async () => {
    if (autoRunningRef.current) {
      autoRunningRef.current = false;
      setAutoRunning(false);
      setAutoStarting(false);
      setAutoStatus("Stopping...");
      return;
    }

    if (!autoPromptId) {
      setAutoStatus("Select a prompt first.");
      return;
    }

    autoRunningRef.current = true;
    setAutoRunning(true);
    setAutoStarting(true);
    setAutoLastError("");
    setAutoStatus("Starting...");

    try {
      const promptText = await gqlRelayPromptContent(autoPromptId);
      if (!promptText.trim()) throw new Error("Selected prompt is empty");
      autoInitialPromptRef.current = promptText;
      await sleep(400);
    } catch (err) {
      autoRunningRef.current = false;
      setAutoRunning(false);
      setAutoStarting(false);
      setAutoStatus(err instanceof Error ? err.message : "Failed to start");
      return;
    }

    setAutoStarting(false);

    const batchSize = Math.max(1, Number.parseInt(autoBatchSize, 10) || 10);
    const delayBeforePoll = Math.max(0, Number.parseInt(autoDelayBeforePollMs, 10) || 2000);
    const delayAfterDone = Math.max(0, Number.parseInt(autoDelayAfterDoneMs, 10) || 1200);
    const pollMs = 3000;
    let processedInCurrentChat = 0;
    let chatTabId: number | null = null;

    while (autoRunningRef.current) {
      try {
        if (chatTabId == null) {
          setAutoStatus("Finding chatgpt.com tab...");
          let tab = await getChatGptTab();
          if (!tab?.id) {
            setAutoStatus("Opening chatgpt.com...");
            tab = await chrome.tabs.create({ url: "https://chatgpt.com/" });
            await sleep(3000);
          }
          if (!tab?.id) throw new Error("Unable to open chatgpt.com tab.");

          chatTabId = tab.id;
          setAutoChatTabId(chatTabId);
          setAutoStatus("Checking content script...");
          const ping = (await sendMessageToTab(chatTabId, {
            action: "chatgptPing",
          })) as { ok: boolean; isChatGpt?: boolean; error?: string };
          if (!ping?.ok || !ping.isChatGpt) {
            throw new Error(ping?.error || "Content script is not available on chatgpt.com tab.");
          }
        }

        if (!autoRunningRef.current) break;

        setAutoStatus("Fetching next JSON...");
        const nextData = await gqlExtensionPendingJobJson();

        setAutoRemaining(nextData.remaining ?? null);
        if (!nextData.data || nextData.remaining <= 0) {
          setAutoStatus("Waiting for jobs...");
          await sleep(pollMs);
          continue;
        }

        if (processedInCurrentChat === 0 || processedInCurrentChat >= batchSize) {
          setAutoStatus("Creating new chat...");
          const newChatRes = (await sendMessageToTab(chatTabId, {
            action: "chatgptNewChat",
            initialPrompt: autoInitialPromptRef.current,
            delayMsAfterCreate: 1500,
            timeoutMs: 90000,
          })) as { ok: boolean; error?: string };
          if (!newChatRes.ok) throw new Error(newChatRes.error || "Failed to create new chat.");
          processedInCurrentChat = 0;
        }

        const jsonText = JSON.stringify(nextData.data);
        setAutoCurrentJsonPreview(jsonText.slice(0, 300));
        setAutoStatus("Sending JSON to ChatGPT...");

        const submitRes = (await sendMessageToTab(chatTabId, {
          action: "chatgptSubmitPrompt",
          prompt: jsonText,
          delayMsBeforePoll: delayBeforePoll,
          delayMsAfterDone: delayAfterDone,
          timeoutMs: 240000,
        })) as { ok: boolean; code?: string; error?: string };

        if (!submitRes.ok) throw new Error(submitRes.error || "Failed to submit prompt.");

        const codeText = (submitRes.code || "").trim();
        setAutoLastCodePreview(codeText.slice(0, 300));
        if (!codeText) {
          setAutoStatus("No resume returned, skipping import...");
          await sleep(500);
          continue;
        }

        const validated = parseAndValidateResumeFromCode(codeText);
        if ("error" in validated) {
          setAutoLastError(validated.error);
          setAutoStatus(`Invalid resume · ${validated.error}`);
          await sleep(800);
          continue;
        }

        setAutoStatus("Saving application...");
        await gqlExtensionImportJobJson({
          data: nextData.data,
          resume: validated.resume,
        });

        processedInCurrentChat += 1;
        setAutoProcessed((value) => value + 1);
        setAutoStatus(`Imported${nextData.filename ? ` · ${nextData.filename}` : ""}`);
      } catch (err) {
        if (!autoRunningRef.current) break;
        setAutoLastError(err instanceof Error ? err.message : "Auto run failed");
        setAutoStatus("Error - retrying...");
        chatTabId = null;
        await sleep(pollMs);
      }
    }

    setAutoStatus("Stopped");
    autoRunningRef.current = false;
    setAutoRunning(false);
    setAutoStarting(false);
  }, [
    autoBatchSize,
    autoDelayAfterDoneMs,
    autoDelayBeforePollMs,
    autoPromptId,
    getChatGptTab,
    sendMessageToTab,
  ]);

  return (
    <div className="panel-section-content">
      <p style={{ margin: "0 0 8px", fontSize: "11px", fontWeight: 600, color: "#3f3f46" }}>
        Auto script
      </p>
      <div style={{ marginBottom: "6px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}>
        <div>
          <label>New chat every N items</label>
          <input
            type="number"
            min={1}
            value={autoBatchSize}
            onChange={(e) => setAutoBatchSize(e.target.value)}
            disabled={autoRunning}
          />
        </div>
        <div>
          <label>Delay before poll (ms)</label>
          <input
            type="number"
            min={0}
            value={autoDelayBeforePollMs}
            onChange={(e) => setAutoDelayBeforePollMs(e.target.value)}
            disabled={autoRunning}
          />
        </div>
      </div>
      <div style={{ marginBottom: "6px" }}>
        <label>Delay after complete (ms)</label>
        <input
          type="number"
          min={0}
          value={autoDelayAfterDoneMs}
          onChange={(e) => setAutoDelayAfterDoneMs(e.target.value)}
          disabled={autoRunning}
        />
      </div>
      <div className="inline-row" style={{ marginTop: 0 }}>
        <select
          value={autoPromptId}
          onChange={(e) => setAutoPromptId(e.target.value)}
          disabled={autoRunning || autoPromptOptions.length === 0}
          title="Initial prompt for each new chat"
        >
          {autoPromptOptions.length === 0 ? (
            <option value="">No prompts</option>
          ) : (
            autoPromptOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))
          )}
        </select>
        <button
          type="button"
          className={`${autoRunning ? "btn-primary btn-listening" : "btn-secondary"}`}
          onClick={() => void toggleAutoRun()}
          disabled={autoStarting || (!autoRunning && !autoPromptId)}
          title={autoRunning ? "Click to stop" : "Start auto"}
        >
          {autoRunning ? (
            <>
              <span className="btn-spinner" aria-hidden />
              Running...
            </>
          ) : (
            "Start auto"
          )}
        </button>
      </div>
      <p style={{ margin: "6px 0 0", fontSize: "11px", color: "#3f3f46" }}>
        Status: {autoStatus}
        {autoChatTabId != null ? ` · Tab ${autoChatTabId}` : ""}
      </p>
      <p style={{ margin: "2px 0 0", fontSize: "11px", color: "#3f3f46" }}>
        Processed: {autoProcessed} · Remaining: {autoRemaining ?? "-"}
      </p>
      {autoCurrentJsonPreview && (
        <p style={{ margin: "2px 0 0", fontSize: "10px", color: "#71717a" }}>
          Current JSON: {autoCurrentJsonPreview}
        </p>
      )}
      {autoLastCodePreview && (
        <p style={{ margin: "2px 0 0", fontSize: "10px", color: "#71717a" }}>
          Last code: {autoLastCodePreview}
        </p>
      )}
      {autoLastError && <p className="error">{autoLastError}</p>}
      <RelayListener />
    </div>
  );
}
