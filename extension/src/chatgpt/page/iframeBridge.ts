import { sendToChatGptScript } from "../../tabsMessage";
import { execReadAssistantCode } from "../readAssistantCodeMain";

const CHATGPT_HOST_RE = /^https:\/\/(chatgpt\.com|chat\.openai\.com)(\/|$)/i;
const MARKER_KEY = "__interviewlyFrameId";

/** logical frame id → Chrome webNavigation frameId */
const logicalToChrome = new Map<string, number>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getOwnTabId(): Promise<number> {
  const tab = await chrome.tabs.getCurrent();
  if (tab?.id != null) return tab.id;

  const url = chrome.runtime.getURL("chatgpt.html");
  const tabs = await chrome.tabs.query({});
  const match = tabs.find((t) => {
    const tabUrl = t.url ?? "";
    return tabUrl === url || tabUrl.startsWith(`${url}?`) || tabUrl.startsWith(`${url}#`);
  });
  if (match?.id != null) return match.id;
  throw new Error("ChatGPT extension page tab not found");
}

/**
 * Only direct child frames of chatgpt.html (parentFrameId === 0).
 * ChatGPT embeds nested chatgpt.com frames; matching those made ping succeed
 * on a frame with no composer, so submit hung forever on the 2nd Listen.
 */
async function listTopLevelChatGptFrames(
  tabId: number
): Promise<Array<{ frameId: number; url: string }>> {
  const frames = await chrome.webNavigation.getAllFrames({ tabId });
  return (frames ?? [])
    .filter((f) => f.parentFrameId === 0 && CHATGPT_HOST_RE.test(f.url ?? ""))
    .map((f) => ({ frameId: f.frameId, url: f.url ?? "" }))
    .sort((a, b) => a.frameId - b.frameId);
}

async function findChromeFrameIdByProbe(
  tabId: number,
  logicalFrameId: string,
  allowed: Set<number>
): Promise<number | null> {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: (markerKey: string) => ({
        name: String(window.name || ""),
        marker: String((window as unknown as Record<string, unknown>)[markerKey] || ""),
        href: String(location.href || ""),
      }),
      args: [MARKER_KEY],
    });
    for (const entry of results ?? []) {
      if (typeof entry.frameId !== "number" || !allowed.has(entry.frameId)) continue;
      const value = entry.result as { name?: string; marker?: string; href?: string } | undefined;
      if (!value || !CHATGPT_HOST_RE.test(value.href ?? "")) continue;
      if (value.marker === logicalFrameId || value.name === logicalFrameId) {
        return entry.frameId;
      }
    }
  } catch {
    /* frames may still be loading / restricted */
  }
  return null;
}

async function stampLogicalFrameId(tabId: number, chromeFrameId: number, logicalFrameId: string) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId, frameIds: [chromeFrameId] },
      func: (markerKey: string, id: string) => {
        (window as unknown as Record<string, unknown>)[markerKey] = id;
        try {
          window.name = id;
        } catch {
          /* ignore */
        }
      },
      args: [MARKER_KEY, logicalFrameId],
    });
  } catch {
    /* ignore */
  }
}

function findChromeFrameIdByDomOrder(logicalFrameId: string, chatgpt: Array<{ frameId: number }>) {
  const iframes = [...document.querySelectorAll<HTMLIFrameElement>("iframe[data-frame-id]")];
  const index = iframes.findIndex((el) => (el.dataset.frameId || el.name) === logicalFrameId);
  if (index >= 0 && index < chatgpt.length && iframes.length === chatgpt.length) {
    return chatgpt[index]!.frameId;
  }
  return null;
}

/**
 * Resolve Chrome's numeric frameId for our logical frame.
 */
async function findChromeFrameId(
  tabId: number,
  logicalFrameId: string
): Promise<number | null> {
  const chatgpt = await listTopLevelChatGptFrames(tabId);
  if (chatgpt.length === 0) return null;
  const allowed = new Set(chatgpt.map((f) => f.frameId));

  const cached = logicalToChrome.get(logicalFrameId);
  if (cached != null && allowed.has(cached)) {
    return cached;
  }
  if (cached != null) logicalToChrome.delete(logicalFrameId);

  const byProbe = await findChromeFrameIdByProbe(tabId, logicalFrameId, allowed);
  if (byProbe != null) {
    logicalToChrome.set(logicalFrameId, byProbe);
    await stampLogicalFrameId(tabId, byProbe, logicalFrameId);
    return byProbe;
  }

  for (const [logical, chromeId] of [...logicalToChrome.entries()]) {
    if (!allowed.has(chromeId)) logicalToChrome.delete(logical);
  }

  const claimed = new Set(
    [...logicalToChrome.entries()]
      .filter(([id]) => id !== logicalFrameId)
      .map(([, chromeId]) => chromeId)
  );
  const free = chatgpt.filter((f) => !claimed.has(f.frameId));
  if (free.length === 1) {
    const id = free[0]!.frameId;
    logicalToChrome.set(logicalFrameId, id);
    await stampLogicalFrameId(tabId, id, logicalFrameId);
    return id;
  }

  const byDom = findChromeFrameIdByDomOrder(logicalFrameId, chatgpt);
  if (byDom != null && !claimed.has(byDom)) {
    logicalToChrome.set(logicalFrameId, byDom);
    await stampLogicalFrameId(tabId, byDom, logicalFrameId);
    return byDom;
  }

  return null;
}

async function waitForChromeFrameId(
  tabId: number,
  logicalFrameId: string,
  timeoutMs = 20000
): Promise<number> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const frameId = await findChromeFrameId(tabId, logicalFrameId);
    if (frameId != null) return frameId;
    await sleep(300);
  }
  throw new Error(`ChatGPT iframe "${logicalFrameId}" did not load.`);
}

export function releaseChromeFrameMapping(logicalFrameId: string): void {
  logicalToChrome.delete(logicalFrameId);
}

export async function sendToChatGptIframeElement<T = Record<string, unknown>>(
  iframe: HTMLIFrameElement,
  message: unknown,
  options?: { resolveTimeoutMs?: number }
): Promise<T> {
  const logicalFrameId = iframe.dataset.frameId || iframe.name;
  if (!logicalFrameId) throw new Error("Iframe is missing data-frame-id / name");

  iframe.focus();

  const tabId = await getOwnTabId();
  const findStarted = Date.now();
  const frameId = await waitForChromeFrameId(
    tabId,
    logicalFrameId,
    options?.resolveTimeoutMs ?? 45000
  );
  const action =
    message && typeof message === "object" && "action" in message
      ? String((message as { action?: unknown }).action ?? "")
      : "";
  console.log("[chatgpt-iframe] send", {
    logicalFrameId,
    chromeFrameId: frameId,
    action,
    findMs: Date.now() - findStarted,
  });

  if (action === "chatgptSubmitPrompt" || action === "chatgptNewChat") {
    const prompt =
      message && typeof message === "object" && "prompt" in message
        ? String((message as { prompt?: unknown }).prompt ?? "")
        : message && typeof message === "object" && "initialPrompt" in message
          ? String((message as { initialPrompt?: unknown }).initialPrompt ?? "")
          : "";
    if (prompt) {
      const copyStarted = Date.now();
      try {
        await navigator.clipboard.writeText(prompt);
        console.log("[chatgpt-iframe] clipboard-write", {
          chars: prompt.length,
          ms: Date.now() - copyStarted,
        });
      } catch (error) {
        console.warn("[chatgpt-iframe] clipboard-write failed", {
          error,
          ms: Date.now() - copyStarted,
        });
      }
    }
  }

  const sendStarted = Date.now();
  try {
    const result = await sendToChatGptScript<T>(tabId, message, { frameId });
    console.log("[chatgpt-iframe] reply", { action, ms: Date.now() - sendStarted });
    if (action === "chatgptSubmitPrompt" && result && typeof result === "object") {
      const row = result as { ok?: boolean; code?: string; text?: string };
      if (row.ok) {
        try {
          const fromPage = await execReadAssistantCode(tabId, frameId);
          if (fromPage && fromPage.length > (row.code ?? "").length) {
            console.log("[chatgpt-iframe] main-world-code", {
              isolatedChars: (row.code ?? "").length,
              pageChars: fromPage.length,
            });
            row.code = fromPage;
            if (fromPage.length > (row.text ?? "").length) row.text = fromPage;
          }
        } catch (error) {
          console.warn("[chatgpt-iframe] main-world-code failed", { error });
        }
      }
    }
    return result;
  } catch (error) {
    console.warn("[chatgpt-iframe] send failed", {
      action,
      error,
      ms: Date.now() - sendStarted,
    });
    throw error;
  }
}
