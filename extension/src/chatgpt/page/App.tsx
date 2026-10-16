import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { WithHelp } from "../../sidepanel/HelpTip";
import { cn } from "@/lib/utils";
import {
  CHATGPT_PAGE_PORT,
  isChatGptPageAction,
  type ChatGptPagePortRequest,
  type ChatGptPagePortResponse,
  type ChatGptPageRpcMessage,
  type ChatGptPageRpcResult,
} from "../port";
import { FRAMES_STORAGE_KEY, isAutoScriptFrame, type ChatGptFrameRecord } from "../frames";
import { releaseChromeFrameMapping, sendToChatGptIframeElement } from "./iframeBridge";

const CHATGPT_FRAME_SRC = "https://chatgpt.com/";
/** ~30s when pings return; longer while the Chrome frame id is still missing. */
const FRAME_READY_ATTEMPTS = 120;
/** Shorter so a refresh plus the first wait still finishes inside the port timeout. */
const FRAME_READY_RETRY_ATTEMPTS = 60;
const FRAME_READY_POLL_MS = 250;

type UiFrame = {
  id: string;
  path: string;
  status: string;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForMountedFrameReady(
  frameId: string,
  getIframe: (frameId: string) => HTMLIFrameElement | undefined,
  attempts: number
): Promise<boolean> {
  for (let i = 0; i < attempts; i++) {
    await sleep(FRAME_READY_POLL_MS);
    const iframe = getIframe(frameId);
    if (!iframe) continue;
    try {
      const ping = await sendToChatGptIframeElement<{
        ok?: boolean;
        isChatGpt?: boolean;
        composerReady?: boolean;
        error?: string;
      }>(iframe, { action: "chatgptPing" }, { resolveTimeoutMs: 1200 });
      if (ping?.ok && ping.isChatGpt && ping.composerReady !== false) return true;
    } catch {
      /* still loading */
    }
  }
  return false;
}

/**
 * Reload chatgpt.com inside this frame.
 * Assigning the same src does not navigate, so blank the frame first.
 */
async function refreshChatGptIframe(
  frameId: string,
  getIframe: (frameId: string) => HTMLIFrameElement | undefined
): Promise<void> {
  const iframe = getIframe(frameId);
  if (!iframe) return;
  releaseChromeFrameMapping(frameId);
  iframe.src = "about:blank";
  await sleep(200);
  const next = getIframe(frameId) ?? iframe;
  next.src = CHATGPT_FRAME_SRC;
}

function frameLabel(path: string): string {
  if (isAutoScriptFrame({ path })) return "Auto script";
  return path || "(no path)";
}

async function handleFrameMessage(
  iframe: HTMLIFrameElement,
  msg: ChatGptPageRpcMessage
): Promise<ChatGptPageRpcResult> {
  if (msg.action === "chatgptPagePing") {
    const ping = await sendToChatGptIframeElement<{
      ok?: boolean;
      isChatGpt?: boolean;
      composerReady?: boolean;
      hasConversation?: boolean;
      error?: string;
    }>(iframe, { action: "chatgptPing" });
    return {
      ok: Boolean(ping?.ok && ping.isChatGpt),
      isChatGpt: ping?.isChatGpt === true,
      error: ping?.error,
      hasConversation: ping?.hasConversation === true,
    };
  }

  if (msg.action === "chatgptPageNewChat") {
    const res = await sendToChatGptIframeElement<{ ok?: boolean; error?: string }>(iframe, {
      action: "chatgptNewChat",
      initialPrompt: msg.initialPrompt,
      delayMsAfterCreate: msg.delayMsAfterCreate,
      timeoutMs: msg.timeoutMs,
    });
    if (!res?.ok) throw new Error(res?.error ?? "Failed to create new chat");
    return { ok: true };
  }

  if (msg.action === "chatgptPageSubmitPrompt") {
    if (!msg.prompt?.trim()) return { ok: false, error: "Prompt is empty." };
    const started = Date.now();
    console.log("[chatgpt-page] submit:start", { frameId: msg.frameId, chars: msg.prompt.length });
    const res = await sendToChatGptIframeElement<{
      ok?: boolean;
      code?: string;
      text?: string;
      error?: string;
    }>(iframe, {
      action: "chatgptSubmitPrompt",
      prompt: msg.prompt,
      delayMsBeforePoll: msg.delayMsBeforePoll,
      delayMsAfterDone: msg.delayMsAfterDone,
      timeoutMs: msg.timeoutMs,
      seedOnly: msg.seedOnly,
    });
    console.log("[chatgpt-page] submit:done", {
      frameId: msg.frameId,
      ok: res?.ok,
      error: res?.error,
      ms: Date.now() - started,
    });
    if (!res?.ok) throw new Error(res?.error ?? "Failed to submit prompt");
    return { ok: true, code: res.code, text: res.text };
  }

  return { ok: false, error: "Unknown ChatGPT page action" };
}

export default function App() {
  const [frames, setFrames] = useState<UiFrame[]>([]);
  const [status, setStatus] = useState("Waiting for Listen to add frames…");
  const [lastError, setLastError] = useState("");
  const [portConnected, setPortConnected] = useState(false);
  const iframeRefs = useRef<Map<string, HTMLIFrameElement>>(new Map());

  const syncFromStorage = useCallback(() => {
    void chrome.storage.local.get(FRAMES_STORAGE_KEY, (data) => {
      const raw = data[FRAMES_STORAGE_KEY];
      if (!Array.isArray(raw)) {
        setFrames([]);
        return;
      }
      const next: UiFrame[] = raw
        .filter((row): row is ChatGptFrameRecord => !!row && typeof row.id === "string")
        .map((row) => ({
          id: row.id,
          path: row.path,
          status: row.status,
        }));
      setFrames(next);
      if (next.length > 0) {
        setStatus((prev) =>
          prev.startsWith("Restoring") || prev.startsWith("Re-seeded") || prev === "Ready"
            ? prev
            : `Loaded ${next.length} saved frame${next.length === 1 ? "" : "s"}`
        );
      }
    });
  }, []);

  useEffect(() => {
    syncFromStorage();
    const onChanged = (
      changes: { [key: string]: chrome.storage.StorageChange },
      area: string
    ) => {
      if (area === "local" && changes[FRAMES_STORAGE_KEY]) syncFromStorage();
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => chrome.storage.onChanged.removeListener(onChanged);
  }, [syncFromStorage]);

  const getIframe = (frameId: string): HTMLIFrameElement => {
    const el = iframeRefs.current.get(frameId);
    if (!el) throw new Error(`Frame ${frameId} is not mounted yet`);
    return el;
  };

  const handleMessage = useCallback(async (msg: ChatGptPageRpcMessage): Promise<ChatGptPageRpcResult> => {
    if (msg.action === "chatgptPageListFrames") {
      return { ok: true, frameIds: [...iframeRefs.current.keys()] };
    }

    if (msg.action === "chatgptPageAddFrame") {
      setFrames((prev) => {
        if (prev.some((f) => f.id === msg.frameId)) return prev;
        return [...prev, { id: msg.frameId, path: msg.path, status: "starting" }];
      });
      setStatus(`Added frame · ${msg.path}`);

      // Wait until React mounts the iframe and the top-level ChatGPT composer is ready.
      // (Nested chatgpt.com frames look like ChatGPT but have no prompt input.)
      const getIframeEl = (id: string) => iframeRefs.current.get(id);
      if (await waitForMountedFrameReady(msg.frameId, getIframeEl, FRAME_READY_ATTEMPTS)) {
        return { ok: true };
      }

      console.warn("[chatgpt-page] frame not ready, refreshing iframe", { frameId: msg.frameId });
      setStatus(`Refreshing frame · ${msg.path}`);
      await refreshChatGptIframe(msg.frameId, getIframeEl);
      if (await waitForMountedFrameReady(msg.frameId, getIframeEl, FRAME_READY_RETRY_ATTEMPTS)) {
        setStatus(`Frame ready after refresh · ${msg.path}`);
        return { ok: true };
      }

      return { ok: false, error: `Frame ${msg.frameId} did not become ready` };
    }

    if (msg.action === "chatgptPageRemoveFrame") {
      setFrames((prev) => prev.filter((f) => f.id !== msg.frameId));
      iframeRefs.current.delete(msg.frameId);
      releaseChromeFrameMapping(msg.frameId);
      setStatus(`Removed frame · ${msg.frameId}`);
      return { ok: true };
    }

    if (
      msg.action === "chatgptPagePing" ||
      msg.action === "chatgptPageNewChat" ||
      msg.action === "chatgptPageSubmitPrompt"
    ) {
      const iframe = getIframe(msg.frameId);
      return handleFrameMessage(iframe, msg);
    }

    return { ok: false, error: "Unknown ChatGPT page action" };
  }, []);

  // Keep latest handler for port listener without reconnecting.
  const handleMessageRef = useRef(handleMessage);
  useEffect(() => {
    handleMessageRef.current = handleMessage;
  }, [handleMessage]);

  useEffect(() => {
    let port: chrome.runtime.Port | null = null;
    let closed = false;
    let reconnectTimer: number | undefined;

    const connect = () => {
      if (closed) return;
      try {
        port = chrome.runtime.connect({ name: CHATGPT_PAGE_PORT });
      } catch {
        setPortConnected(false);
        reconnectTimer = window.setTimeout(connect, 1500);
        return;
      }

      setPortConnected(true);
      setStatus((prev) => (prev.startsWith("Error") ? prev : "Port connected"));

      port.onMessage.addListener((raw: ChatGptPagePortRequest) => {
        if (!raw || raw.type !== "request" || typeof raw.id !== "string") return;
        const { id, message } = raw;

        void (async () => {
          let result: ChatGptPageRpcResult;
          try {
            if (message.action === "chatgptPageNewChat") {
              setStatus(`Seeding · ${message.frameId}`);
              setLastError("");
            } else if (message.action === "chatgptPageSubmitPrompt") {
              setStatus(`Submitting · ${message.frameId}`);
              setLastError("");
            }
            result = await handleMessageRef.current(message);
            if (message.action === "chatgptPageNewChat" && result.ok) {
              setStatus("Ready — chat seeded");
            } else if (message.action === "chatgptPageSubmitPrompt" && result.ok) {
              setStatus("Ready");
            }
          } catch (err) {
            const error = err instanceof Error ? err.message : "ChatGPT page error";
            setLastError(error);
            setStatus("Error");
            result = { ok: false, error };
          }

          const response: ChatGptPagePortResponse = { type: "response", id, result };
          try {
            port?.postMessage(response);
          } catch {
            /* port gone */
          }
        })();
      });

      port.onDisconnect.addListener(() => {
        setPortConnected(false);
        port = null;
        if (closed) return;
        setStatus("Port disconnected — reconnecting…");
        reconnectTimer = window.setTimeout(connect, 1000);
      });
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      try {
        port?.disconnect();
      } catch {
        /* ignore */
      }
    };
  }, []);

  useEffect(() => {
    const listener = (
      msg: unknown,
      _sender: chrome.runtime.MessageSender,
      sendResponse: (response: unknown) => void
    ): boolean | undefined => {
      if (!msg || typeof msg !== "object") return undefined;
      const action = (msg as { action?: string }).action;
      // Do NOT match chatgptPageRpc / KeepAlive / ReleaseKeepAlive — those are for the SW.
      if (!isChatGptPageAction(action)) return undefined;

      void handleMessageRef
        .current(msg as ChatGptPageRpcMessage)
        .then((result) => sendResponse(result))
        .catch((err) =>
          sendResponse({
            ok: false,
            error: err instanceof Error ? err.message : "ChatGPT page error",
          })
        );
      return true;
    };

    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, []);

  return (
    <div className="flex h-screen flex-col bg-background">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b bg-card px-3 py-2">
        <div>
          <WithHelp help="Each Listen adds a frame. Keep this page open in the background.">
            <strong className="text-sm">Interviewly · ChatGPT frames</strong>
          </WithHelp>
        </div>
        <div className={cn("text-right text-[11px]", portConnected ? "text-primary" : "text-muted-foreground")}>
          <div>
            {status} · {frames.length} frame{frames.length === 1 ? "" : "s"}
            {portConnected ? " · port on" : " · port off"}
          </div>
          {lastError ? <div className="max-w-90 text-destructive">{lastError}</div> : null}
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-row items-stretch gap-2 overflow-x-auto overflow-y-hidden p-2">
        {frames.length === 0 ? (
          <p className="m-3 text-xs text-muted-foreground">
            No frames yet. Start Listen from the side panel to add one.
          </p>
        ) : (
          frames.map((frame) => (
            <section
              key={frame.id}
              className="flex min-h-0 min-w-170 flex-[0_0_calc(50%-4px)] flex-col overflow-hidden rounded-xl border bg-card"
            >
              <div className="flex shrink-0 items-center justify-between gap-2 border-b px-2.5 py-1.5 text-[11px] text-muted-foreground">
                <span>
                  <strong className="text-foreground">{frameLabel(frame.path)}</strong>
                  <span className="text-muted-foreground"> · {frame.id}</span>
                </span>
                <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                  {frame.status}
                </Badge>
              </div>
              <iframe
                title={`ChatGPT ${frame.path}`}
                name={frame.id}
                data-frame-id={frame.id}
                src={CHATGPT_FRAME_SRC}
                ref={(el) => {
                  if (el) iframeRefs.current.set(frame.id, el);
                  else iframeRefs.current.delete(frame.id);
                }}
                className="min-h-0 w-full flex-1 border-0"
                allow="clipboard-read; clipboard-write"
              />
            </section>
          ))
        )}
      </div>
    </div>
  );
}
