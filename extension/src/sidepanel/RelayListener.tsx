import { useCallback, useEffect, useRef, useState } from "react";
import {
  gqlRelayPromptContent,
  gqlRelayPrompts,
  gqlSubmitApplicationAnswer,
  subscribeJobPrompts,
  type RelayJobPrompt,
} from "../graphql";
import { sendToChatGptScript } from "../tabsMessage";

const LISTENING_KEY = "relayListening";
const PATH_KEY = "relayListeningPath";
const PROMPT_KEY = "relayListeningPromptId";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sendMessageToTab(tabId: number, message: unknown): Promise<Record<string, unknown>> {
  return sendToChatGptScript<Record<string, unknown>>(tabId, message);
}

async function getChatGptTabId(): Promise<number | null> {
  const tabs = await chrome.tabs.query({});
  const match = tabs.find((t) => /^https:\/\/(chatgpt\.com|chat\.openai\.com)\//i.test(t.url ?? ""));
  return match?.id ?? null;
}

async function ensureChatGptTab(): Promise<number> {
  const tabId = await getChatGptTabId();
  if (tabId != null) return tabId;
  const tab = await chrome.tabs.create({ url: "https://chatgpt.com/" });
  await sleep(3000);
  if (tab.id == null) throw new Error("Could not open chatgpt.com");
  return tab.id;
}

/** Start a fresh chat seeded with the selected relay prompt. */
async function newChatWithMaster(tabId: number, master: string): Promise<void> {
  const res = (await sendMessageToTab(tabId, {
    action: "chatgptNewChat",
    initialPrompt: master,
    delayMsAfterCreate: 1500,
    timeoutMs: 120000,
  })) as { ok?: boolean; error?: string };
  if (!res?.ok) throw new Error(res?.error ?? "Failed to seed master prompt");
}

async function submitPrompt(
  tabId: number,
  prompt: string
): Promise<{ ok?: boolean; code?: string; text?: string; error?: string }> {
  return (await sendMessageToTab(tabId, {
    action: "chatgptSubmitPrompt",
    prompt,
    delayMsBeforePoll: 2000,
    delayMsAfterDone: 1200,
    timeoutMs: 240000,
  })) as { ok?: boolean; code?: string; text?: string; error?: string };
}

/** Prefer a valid JSON code block (batch mode), otherwise plain assistant text. */
function extractAnswer(result: { code?: string; text?: string }): { valid: boolean; answer: string } {
  const code = (result.code ?? "").trim();
  if (code) {
    try {
      JSON.parse(code);
      return { valid: true, answer: code };
    } catch {
      // not JSON — fall back to plain text
    }
  }
  const text = (result.text ?? "").trim();
  if (text) return { valid: true, answer: text };
  return { valid: false, answer: "" };
}

export default function RelayListener() {
  const [listening, setListening] = useState(false);
  const [path, setPath] = useState("");
  const [promptId, setPromptId] = useState("");
  const [promptOptions, setPromptOptions] = useState<{ id: string; name: string }[]>([]);
  const [status, setStatus] = useState("Off — select a prompt, enter a path, and click Listen");

  const listeningRef = useRef(false);
  const unsubscribeRef = useRef<null | (() => void)>(null);
  const resubscribeTimerRef = useRef<number | undefined>(undefined);
  const masterRef = useRef("");
  const queueRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    return () => {
      listeningRef.current = false;
      if (resubscribeTimerRef.current) clearTimeout(resubscribeTimerRef.current);
      unsubscribeRef.current?.();
      unsubscribeRef.current = null;
      void chrome.storage.local.set({ [LISTENING_KEY]: false });
    };
  }, []);

  useEffect(() => {
    void gqlRelayPrompts()
      .then((options) => {
        setPromptOptions(options);
        chrome.storage.local.get([LISTENING_KEY, PATH_KEY, PROMPT_KEY], (data) => {
          if (typeof data[PATH_KEY] === "string") setPath(data[PATH_KEY]);
          if (data[LISTENING_KEY] === true) setListening(true);

          const savedId = typeof data[PROMPT_KEY] === "string" ? data[PROMPT_KEY] : "";
          if (savedId && options.some((o) => o.id === savedId)) {
            setPromptId(savedId);
          } else if (options.length > 0) {
            setPromptId(options[0].id);
          }
        });
      })
      .catch(() => {
        chrome.storage.local.get([LISTENING_KEY, PATH_KEY, PROMPT_KEY], (data) => {
          if (typeof data[PATH_KEY] === "string") setPath(data[PATH_KEY]);
          if (data[LISTENING_KEY] === true) setListening(true);
          if (typeof data[PROMPT_KEY] === "string") setPromptId(data[PROMPT_KEY]);
        });
      });
  }, []);

  const handleJob = useCallback(async (job: RelayJobPrompt) => {
    setStatus(`Answering ${job.company || "job"}…`);
    try {
      const tabId = await ensureChatGptTab();

      let result = await submitPrompt(tabId, job.prompt);
      if (!result.ok) throw new Error(result.error ?? "ChatGPT submit failed");
      let { valid, answer } = extractAnswer(result);

      if (!valid) {
        setStatus("Invalid output — retrying in a fresh chat…");
        await newChatWithMaster(tabId, masterRef.current);
        result = await submitPrompt(tabId, job.prompt);
        if (!result.ok) throw new Error(result.error ?? "ChatGPT submit failed");
        ({ valid, answer } = extractAnswer(result));
      }

      await gqlSubmitApplicationAnswer(job.trackId, valid ? answer : "");
      setStatus(
        valid
          ? `Answered ${job.company || "job"} — listening…`
          : `No valid answer for ${job.company || "job"} — listening…`
      );
    } catch (e) {
      setStatus(`${e instanceof Error ? e.message : "Answer failed"} — listening…`);
    }
  }, []);

  // (Re)subscribe whenever listening turns on. We re-subscribe on error/complete
  // so a stray drop while the panel is open never silently stops the listener.
  useEffect(() => {
    listeningRef.current = listening;
    if (!listening) {
      if (resubscribeTimerRef.current) clearTimeout(resubscribeTimerRef.current);
      resubscribeTimerRef.current = undefined;
      unsubscribeRef.current?.();
      unsubscribeRef.current = null;
      return;
    }

    const activePath = path.trim();
    if (!activePath) return;

    const start = () => {
      if (!listeningRef.current) return;
      unsubscribeRef.current?.();
      unsubscribeRef.current = subscribeJobPrompts(activePath, {
        next: (job) => {
          queueRef.current = queueRef.current.then(() => handleJob(job));
        },
        error: () => {
          if (!listeningRef.current) return;
          setStatus("Connection dropped — reconnecting…");
          resubscribeTimerRef.current = window.setTimeout(start, 2000);
        },
        complete: () => {
          if (!listeningRef.current) return;
          resubscribeTimerRef.current = window.setTimeout(start, 2000);
        },
      });
    };

    setStatus(`Listening on "${activePath}"…`);
    start();

    return () => {
      if (resubscribeTimerRef.current) clearTimeout(resubscribeTimerRef.current);
      resubscribeTimerRef.current = undefined;
      unsubscribeRef.current?.();
      unsubscribeRef.current = null;
    };
  }, [listening, path, handleJob]);

  const toggleListening = useCallback(async () => {
    if (listening) {
      await chrome.storage.local.set({ [LISTENING_KEY]: false });
      setListening(false);
      setStatus("Off — select a prompt, enter a path, and click Listen");
      return;
    }

    const activePath = path.trim();
    if (!activePath) {
      setStatus("Enter a listening path first.");
      return;
    }

    if (!promptId) {
      setStatus("Select a prompt first.");
      return;
    }

    setStatus("Starting — seeding prompt…");
    try {
      const master = await gqlRelayPromptContent(promptId);
      if (!master.trim()) throw new Error("Selected prompt is empty");
      masterRef.current = master;

      const tabId = await ensureChatGptTab();
      await newChatWithMaster(tabId, master);

      await chrome.storage.local.set({
        [LISTENING_KEY]: true,
        [PATH_KEY]: activePath,
        [PROMPT_KEY]: promptId,
      });
      setListening(true);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Failed to start listening");
    }
  }, [listening, path, promptId]);

  return (
    <div className="relay-listener">
      <p style={{ margin: "0 0 6px", fontSize: "11px", fontWeight: 600, color: "#3f3f46" }}>
        Listen path
      </p>
      <div className="inline-row" style={{ marginTop: 0 }}>
        <select
          value={promptId}
          onChange={(e) => setPromptId(e.target.value)}
          disabled={listening || promptOptions.length === 0}
          title="Relay prompt"
        >
          {promptOptions.length === 0 ? (
            <option value="">No prompts</option>
          ) : (
            promptOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))
          )}
        </select>
        <input
          type="text"
          value={path}
          onChange={(e) => setPath(e.target.value)}
          placeholder="Listening path"
          disabled={listening}
        />
        <button
          type="button"
          className={`${listening ? "btn-primary btn-listening" : "btn-secondary"}`}
          onClick={() => void toggleListening()}
          disabled={!listening && (!promptId || !path.trim())}
          title={listening ? "Click to stop listening" : "Start listening"}
        >
          {listening ? (
            <>
              <span className="btn-spinner" aria-hidden />
              Listening…
            </>
          ) : (
            "Listen"
          )}
        </button>
      </div>
      <p style={{ margin: "6px 0 0", fontSize: "11px", color: "#52525b" }}>
        Enable in your <strong>ChatGPT Chrome profile</strong>. Listening seeds a new chat with the
        selected prompt, then answers each job sent to this path and returns the result to the sender.
      </p>
      <p style={{ margin: "6px 0 0", fontSize: "11px", color: listening ? "#2563eb" : "#71717a" }}>{status}</p>
    </div>
  );
}
