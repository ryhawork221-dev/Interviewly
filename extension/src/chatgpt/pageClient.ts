/** Storage + runtime messaging for ChatGPT via chatgpt.html (iframe frames). */

export const LISTENING_KEY = "relayListening";
export const CHATGPT_PAGE_PATH = "chatgpt.html";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function chatgptPageUrl(): string {
  return chrome.runtime.getURL(CHATGPT_PAGE_PATH);
}

export async function findChatGptPageTabId(): Promise<number | null> {
  const url = chatgptPageUrl();
  const tabs = await chrome.tabs.query({});
  const match = tabs.find((tab) => {
    const tabUrl = tab.url ?? "";
    return tabUrl === url || tabUrl.startsWith(`${url}?`) || tabUrl.startsWith(`${url}#`);
  });
  return match?.id ?? null;
}

export type EnsureChatGptPageOptions = {
  /** Focus the tab. Default false so asks do not steal focus. */
  activate?: boolean;
  /** Create the page if missing. Default true. */
  create?: boolean;
};

/**
 * Ensure the extension ChatGPT page exists.
 * Asks should use { activate: false, create: false } so they never focus or open a tab.
 */
export async function ensureChatGptPageTab(
  options: EnsureChatGptPageOptions = {}
): Promise<number> {
  const activate = options.activate === true;
  const create = options.create !== false;

  const existing = await findChatGptPageTabId();
  if (existing != null) {
    if (activate) {
      await chrome.tabs.update(existing, { active: true }).catch(() => {});
    }
    return existing;
  }

  if (!create) {
    throw new Error(
      "ChatGPT page is not open. Start Listen (or click Open page) once, then send again."
    );
  }

  const tab = await chrome.tabs.create({ url: chatgptPageUrl(), active: activate });
  if (tab.id == null) throw new Error("Could not open ChatGPT page");
  await sleep(1500);
  return tab.id;
}

export type ChatGptPageResult = {
  ok?: boolean;
  code?: string;
  text?: string;
  isChatGpt?: boolean;
  composerReady?: boolean;
  hasConversation?: boolean;
  error?: string;
  frameIds?: string[];
};

/** Talk to the ChatGPT page via background ↔ long-lived port (works unfocused). */
async function sendToChatGptPage(
  message: unknown,
  attempts = 12,
  options?: { createPage?: boolean }
): Promise<ChatGptPageResult> {
  await ensureChatGptPageTab({
    activate: false,
    create: options?.createPage === true,
  });

  try {
    await chrome.runtime.sendMessage({ action: "chatgptPageKeepAlive" });
  } catch {
    /* SW may be waking */
  }

  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = (await chrome.runtime.sendMessage({
        action: "chatgptPageRpc",
        message,
      })) as ChatGptPageResult | undefined;
      if (res && typeof res === "object") return res;
      lastError = new Error("Empty response from ChatGPT page");
    } catch (err) {
      lastError = err;
    }
    await sleep(500);
  }
  throw lastError instanceof Error
    ? lastError
    : new Error(
        "ChatGPT page is not responding. Keep the Interviewly ChatGPT page open in the background."
      );
}

export async function chatgptPageAddFrame(frameId: string, path: string): Promise<ChatGptPageResult> {
  return sendToChatGptPage({ action: "chatgptPageAddFrame", frameId, path }, 24, {
    createPage: true,
  });
}

export async function chatgptPageRemoveFrame(frameId: string): Promise<ChatGptPageResult> {
  return sendToChatGptPage({ action: "chatgptPageRemoveFrame", frameId });
}

export async function chatgptPagePing(frameId: string): Promise<ChatGptPageResult> {
  return sendToChatGptPage({ action: "chatgptPagePing", frameId }, 12, { createPage: true });
}

export async function chatgptPageListFrames(): Promise<ChatGptPageResult> {
  return sendToChatGptPage({ action: "chatgptPageListFrames" }, 12, { createPage: true });
}

export async function chatgptPageNewChat(args: {
  frameId: string;
  initialPrompt?: string;
  delayMsAfterCreate?: number;
  timeoutMs?: number;
}): Promise<ChatGptPageResult> {
  return sendToChatGptPage({ action: "chatgptPageNewChat", ...args }, 12, { createPage: true });
}

export async function chatgptPageSubmitPrompt(args: {
  frameId: string;
  prompt: string;
  delayMsBeforePoll?: number;
  delayMsAfterDone?: number;
  timeoutMs?: number;
}): Promise<ChatGptPageResult> {
  return sendToChatGptPage({ action: "chatgptPageSubmitPrompt", ...args }, 12, {
    createPage: true,
  });
}

/** Wait until chatgpt.html port is up after creating/opening the page. */
export async function waitForChatGptPagePort(timeoutMs = 20000): Promise<void> {
  await ensureChatGptPageTab({ activate: false, create: true });
  const start = Date.now();
  let lastError: unknown;
  while (Date.now() - start < timeoutMs) {
    try {
      await chrome.runtime.sendMessage({ action: "chatgptPageKeepAlive" });
      const res = await chatgptPageListFrames();
      if (res && typeof res === "object") return;
      lastError = new Error("Empty list-frames response");
    } catch (err) {
      lastError = err;
    }
    await sleep(400);
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("ChatGPT page did not connect after reopen.");
}

/** Prefer a valid JSON code block, otherwise plain assistant text. */
export function extractChatGptAnswer(result: {
  code?: string;
  text?: string;
}): { valid: boolean; answer: string } {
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
