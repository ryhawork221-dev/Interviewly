import { useCallback, useEffect, useRef, useState } from "react";
import { fetchWithAuth } from "../api";
import { buildApplicationQuestionsPrompt } from "../relayPrompt";

const LISTENING_KEY = "relayListening";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sendMessageToTab(tabId: number, message: unknown): Promise<Record<string, unknown>> {
  try {
    return (await chrome.tabs.sendMessage(tabId, message)) as Record<string, unknown>;
  } catch {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
    return (await chrome.tabs.sendMessage(tabId, message)) as Record<string, unknown>;
  }
}

async function getChatGptTabId(): Promise<number | null> {
  const tabs = await chrome.tabs.query({});
  const match = tabs.find((t) => /^https:\/\/(chatgpt\.com|chat\.openai\.com)\//i.test(t.url ?? ""));
  return match?.id ?? null;
}

async function ensureChatGptTab(): Promise<number> {
  let tabId = await getChatGptTabId();
  if (tabId != null) return tabId;
  const tab = await chrome.tabs.create({ url: "https://chatgpt.com/" });
  await sleep(3000);
  if (tab.id == null) throw new Error("Could not open chatgpt.com");
  return tab.id;
}

interface RelayMessage {
  questions?: string;
  company?: string;
  title?: string;
  description?: string;
  profile?: unknown;
}

async function submitRelayMessage(message: RelayMessage): Promise<{ ok: boolean; error?: string }> {
  const questions = (message.questions ?? "").trim();
  if (!questions) return { ok: false, error: "Empty questions" };

  const fullPrompt = buildApplicationQuestionsPrompt({
    company: message.company ?? "",
    title: message.title ?? "",
    description: message.description ?? "",
    profile: message.profile ?? null,
    questions,
  });

  const tabId = await ensureChatGptTab();
  const ping = (await sendMessageToTab(tabId, { action: "chatgptPing" })) as {
    ok?: boolean;
    isChatGpt?: boolean;
  };
  if (!ping?.ok || !ping.isChatGpt) {
    return { ok: false, error: "ChatGPT tab not ready" };
  }

  const submitRes = (await sendMessageToTab(tabId, {
    action: "chatgptSubmitPrompt",
    prompt: fullPrompt,
    delayMsBeforePoll: 2000,
    delayMsAfterDone: 1200,
    timeoutMs: 240000,
  })) as { ok?: boolean; error?: string };

  return { ok: Boolean(submitRes?.ok), error: submitRes?.error };
}

export default function RelayListener() {
  const [listening, setListening] = useState(false);
  const [status, setStatus] = useState("Off — click Listen to receive application questions");
  const busyRef = useRef(false);

  useEffect(() => {
    chrome.storage.local.get([LISTENING_KEY], (data) => {
      if (data[LISTENING_KEY] === true) setListening(true);
    });
    const onStorage = (changes: { [key: string]: chrome.storage.StorageChange }, areaName: string) => {
      if (areaName !== "local" || changes[LISTENING_KEY] === undefined) return;
      setListening(changes[LISTENING_KEY].newValue === true);
    };
    chrome.storage.onChanged.addListener(onStorage);
    return () => chrome.storage.onChanged.removeListener(onStorage);
  }, []);

  const toggleListening = useCallback(async () => {
    const next = !listening;
    await chrome.storage.local.set({ [LISTENING_KEY]: next });
    setListening(next);
    setStatus(next ? "Listening…" : "Off — click Listen to receive application questions");
  }, [listening]);

  useEffect(() => {
    if (!listening) return;

    let cancelled = false;

    const tick = async () => {
      if (cancelled || busyRef.current) return;
      busyRef.current = true;
      try {
        const res = await fetchWithAuth("/api/extension/relay?consume=true");
        if (!res.ok) return;
        const data = (await res.json()) as { pending?: boolean; message?: RelayMessage };
        if (!data.pending || !data.message) return;

        const questions = (data.message.questions ?? "").trim();
        if (!questions) return;

        setStatus("Submitting to ChatGPT…");
        const submitRes = await submitRelayMessage(data.message);

        setStatus(
          submitRes.ok
            ? `Submitted for ${data.message.company || "job"} — listening…`
            : `Failed: ${submitRes.error ?? "unknown"} — listening…`
        );
      } catch (e) {
        setStatus(`${e instanceof Error ? e.message : "Relay error"} — listening…`);
      } finally {
        busyRef.current = false;
      }
    };

    setStatus("Listening…");
    const id = window.setInterval(() => void tick(), 2500);
    void tick();
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [listening]);

  return (
    <div style={{ marginTop: "8px", borderTop: "1px solid #e4e4e7", paddingTop: "8px" }}>
      <div style={{ display: "flex", gap: "6px", alignItems: "center", marginBottom: "6px" }}>
        <button
          type="button"
          className={listening ? "btn-primary" : "btn-secondary"}
          onClick={() => void toggleListening()}
          style={{ flex: 1 }}
        >
          {listening ? "Stop listening" : "Listen"}
        </button>
        <span
          style={{
            fontSize: "10px",
            fontWeight: 600,
            color: listening ? "#16a34a" : "#71717a",
            whiteSpace: "nowrap",
          }}
        >
          {listening ? "● ON" : "○ OFF"}
        </span>
      </div>
      <p style={{ margin: 0, fontSize: "11px", color: "#52525b" }}>
        Enable in your <strong>ChatGPT Chrome profile</strong>. When the apply profile sends questions, this extension
        receives company, title, description, profile, and questions, then submits them to ChatGPT.
      </p>
      <p style={{ margin: "6px 0 0", fontSize: "11px", color: listening ? "#2563eb" : "#71717a" }}>{status}</p>
    </div>
  );
}
