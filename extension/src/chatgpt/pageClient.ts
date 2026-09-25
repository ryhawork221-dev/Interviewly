/** Storage + runtime messaging for ChatGPT via chatgpt.html (iframe frames). */

export const LISTENING_KEY = "relayListening";
export const CHATGPT_PAGE_PATH = "chatgpt.html";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function chatgptPageUrl(): string {
  return chrome.runtime.getURL(CHATGPT_PAGE_PATH);
}

function isChatGptPageTabUrl(tabUrl: string | undefined): boolean {
  if (!tabUrl) return false;
  const url = chatgptPageUrl();
  return tabUrl === url || tabUrl.startsWith(`${url}?`) || tabUrl.startsWith(`${url}#`);
}

export async function findChatGptPageTabId(): Promise<number | null> {
  const tabs = await chrome.tabs.query({});
  const match = tabs.find(
    (tab) => isChatGptPageTabUrl(tab.url) || isChatGptPageTabUrl(tab.pendingUrl)
  );
  return match?.id ?? null;
}

export type EnsureChatGptPageOptions = {
  /** Focus the tab. Default false so asks do not steal focus. */
  activate?: boolean;
  /** Create the page if missing. Default true. */
  create?: boolean;
};

/** Serialize create/lookup so Listen + restore cannot open two chatgpt.html tabs. */
let ensureTabMutex: Promise<void> = Promise.resolve();

function withTabMutex<T>(fn: () => Promise<T>): Promise<T> {
  const next = ensureTabMutex.then(fn, fn);
  ensureTabMutex = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

async function openOrFindChatGptPageTab(activate: boolean, create: boolean): Promise<number> {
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

/**
 * Ensure the extension ChatGPT page exists.
 * Asks should use { activate: false, create: false } so they never focus or open a tab.
 */
export function ensureChatGptPageTab(options: EnsureChatGptPageOptions = {}): Promise<number> {
  const activate = options.activate === true;
  const create = options.create !== false;
  return withTabMutex(() => openOrFindChatGptPageTab(activate, create));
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
  const action =
    message && typeof message === "object" && "action" in message
      ? String((message as { action?: unknown }).action ?? "")
      : "";
  const started = Date.now();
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
      if (res && typeof res === "object") {
        console.log("[chatgpt-client] rpc", { action, attempt: i, ms: Date.now() - started, ok: res.ok });
        return res;
      }
      lastError = new Error("Empty response from ChatGPT page");
    } catch (err) {
      lastError = err;
      console.warn("[chatgpt-client] rpc-retry", {
        action,
        attempt: i,
        ms: Date.now() - started,
        error: err,
      });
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
  /** Skip answer scrape/settle — for master prompt seeding only. */
  seedOnly?: boolean;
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

/** Require a populated JSON object (code block or sliced from assistant text). */
export function extractChatGptAnswer(result: {
  code?: string;
  text?: string;
}): { valid: boolean; answer: string } {
  const isStub = (value: string) =>
    !value ||
    /^(json|javascript|typescript|ts|js|text|txt|code)$/i.test(value) ||
    value === "{}" ||
    value === "{ }";

  const sliceJson = (raw: string): string => {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start < 0 || end <= start) return "";
    return raw.slice(start, end + 1).trim();
  };

  const populatedJson = (raw: string): string | null => {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
      if (parsed.answers && typeof parsed.answers === "object" && !Array.isArray(parsed.answers)) {
        if (Object.keys(parsed.answers as object).length === 0) return null;
      } else if (Object.keys(parsed).length === 0) {
        return null;
      }
      return raw;
    } catch {
      return null;
    }
  };

  const code = (result.code ?? "").trim();
  const text = (result.text ?? "").trim();
  for (const candidate of [code, text]) {
    if (!candidate) continue;
    for (const objectText of balancedObjects(candidate).reverse()) {
      if (isStub(objectText)) continue;
      const json = populatedJson(objectText);
      if (json) return { valid: true, answer: json };
    }
    const sliced = sliceJson(candidate);
    if (sliced && !isStub(sliced)) {
      const json = populatedJson(sliced);
      if (json) return { valid: true, answer: json };
    }
  }
  return { valid: false, answer: "" };
}

/** Every balanced `{...}` in order, so a later answers object wins over a seed `{ "answers": {} }`. */
function balancedObjects(raw: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] !== "{") continue;
    let depth = 0;
    let inString = false;
    let escape = false;
    for (let j = i; j < raw.length; j++) {
      const ch = raw[j]!;
      if (inString) {
        if (escape) escape = false;
        else if (ch === "\\") escape = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') {
        inString = true;
        continue;
      }
      if (ch === "{") depth += 1;
      else if (ch === "}") {
        depth -= 1;
        if (depth === 0) {
          out.push(raw.slice(i, j + 1));
          i = j;
          break;
        }
      }
    }
  }
  return out;
}
