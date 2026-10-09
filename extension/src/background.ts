import {
  dispatchRealMouseClick,
  dispatchRealTyping,
  type RealTypingSegment,
} from "./bot/dispatchRealMouseClick";
import {
  cdpInsertTextChatGpt,
  keepChatGptTabAlive,
  releaseAllChatGptTabKeepAlives,
  releaseChatGptTabKeepAlive,
} from "./chatgpt/keepAlive";
import { execAttachPromptFile } from "./chatgpt/attachPromptFileMain";
import { execClearPromptText, execInsertPromptText } from "./chatgpt/insertPromptTextMain";
import { execReadAssistantCode } from "./chatgpt/readAssistantCodeMain";
import {
  CHATGPT_PAGE_PORT,
  type ChatGptPagePortRequest,
  type ChatGptPagePortResponse,
  type ChatGptPageRpcMessage,
  type ChatGptPageRpcResult,
} from "./chatgpt/port";

function openSidePanel(windowId: number) {
  chrome.sidePanel.open({ windowId }).catch(() => {});
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setOptions({ enabled: true, path: "sidepanel.html" }).catch(() => {});
  chrome.contextMenus.create({
    id: "openSidePanel",
    title: "Open Interviewly",
    contexts: ["all"],
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "openSidePanel" && tab?.windowId != null) {
    openSidePanel(tab.windowId);
  }
});

chrome.action.onClicked.addListener((tab) => {
  if (tab?.windowId != null) {
    openSidePanel(tab.windowId);
  } else {
    chrome.windows.getCurrent((win) => {
      if (win?.id != null) openSidePanel(win.id);
    });
  }
});

chrome.commands.onCommand.addListener((command: string) => {
  const pendingHotkey =
    command === "autofill"
      ? "autofill"
      : command === "store-to-app"
        ? "store"
        : command === "check-webpage"
          ? "check-webpage"
          : null;
  if (!pendingHotkey) return;

  chrome.storage.local.set({ pendingHotkey });
  chrome.windows.getCurrent((win) => {
    if (win?.id != null) openSidePanel(win.id);
  });
});

// ---------------------------------------------------------------------------
// ChatGPT page long-lived port (works while the tab is unfocused)
// ---------------------------------------------------------------------------

type PendingRpc = {
  resolve: (result: ChatGptPageRpcResult) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

let chatgptPagePort: chrome.runtime.Port | null = null;
let chatgptPageTabId: number | null = null;
const pendingById = new Map<string, PendingRpc>();

function rejectAllPending(reason: string): void {
  for (const [, pending] of pendingById) {
    clearTimeout(pending.timer);
    pending.reject(new Error(reason));
  }
  pendingById.clear();
}

function clearChatGptPagePort(port: chrome.runtime.Port): void {
  if (chatgptPagePort !== port) return;
  chatgptPagePort = null;
  const tabId = chatgptPageTabId;
  chatgptPageTabId = null;
  rejectAllPending("ChatGPT page port disconnected");
  if (tabId != null) {
    void releaseChatGptTabKeepAlive(tabId);
  }
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== CHATGPT_PAGE_PORT) return;

  if (chatgptPagePort) {
    try {
      chatgptPagePort.disconnect();
    } catch {
      /* ignore */
    }
  }

  chatgptPagePort = port;
  chatgptPageTabId = port.sender?.tab?.id ?? null;

  if (chatgptPageTabId != null) {
    void keepChatGptTabAlive(chatgptPageTabId).catch(() => {});
  }

  port.onMessage.addListener((msg: ChatGptPagePortResponse) => {
    if (!msg || msg.type !== "response" || typeof msg.id !== "string") return;
    const pending = pendingById.get(msg.id);
    if (!pending) return;
    pendingById.delete(msg.id);
    clearTimeout(pending.timer);
    pending.resolve(msg.result ?? { ok: false, error: "Empty ChatGPT page result" });
  });

  port.onDisconnect.addListener(() => {
    clearChatGptPagePort(port);
  });
});

chrome.tabs.onRemoved.addListener((tabId) => {
  if (tabId !== chatgptPageTabId) return;
  const port = chatgptPagePort;
  if (port) {
    try {
      port.disconnect();
    } catch {
      /* ignore */
    }
    clearChatGptPagePort(port);
  } else {
    void releaseChatGptTabKeepAlive(tabId);
  }
});

function rpcViaChatGptPagePort(
  message: ChatGptPageRpcMessage,
  timeoutMs = 300_000
): Promise<ChatGptPageRpcResult> {
  return new Promise((resolve, reject) => {
    const port = chatgptPagePort;
    if (!port) {
      reject(
        new Error(
          "ChatGPT page is not connected. Start Local Listen (keep the ChatGPT page open in the background)."
        )
      );
      return;
    }

    if (chatgptPageTabId != null) {
      void keepChatGptTabAlive(chatgptPageTabId).catch(() => {});
    }

    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const timer = setTimeout(() => {
      pendingById.delete(id);
      reject(new Error("ChatGPT page timed out (background tab may still be throttled)"));
    }, timeoutMs);

    pendingById.set(id, { resolve, reject, timer });

    const request: ChatGptPagePortRequest = { type: "request", id, message };
    try {
      port.postMessage(request);
    } catch (err) {
      pendingById.delete(id);
      clearTimeout(timer);
      reject(err instanceof Error ? err : new Error("Failed to post to ChatGPT page port"));
    }
  });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.action === "botDispatchRealMouseClick") {
    const tabId = sender.tab?.id;
    const clientX = typeof msg.clientX === "number" ? msg.clientX : NaN;
    const clientY = typeof msg.clientY === "number" ? msg.clientY : NaN;

    if (tabId == null) {
      sendResponse({ ok: false, error: "No sender tab" });
      return;
    }
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) {
      sendResponse({ ok: false, error: "Invalid click coordinates" });
      return;
    }

    void dispatchRealMouseClick(tabId, clientX, clientY)
      .then(() => sendResponse({ ok: true }))
      .catch((error) =>
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : "Trusted mouse click failed",
        })
      );

    return true;
  }

  if (msg?.action === "botDispatchRealTyping") {
    const tabId = sender.tab?.id;
    const raw: unknown[] = Array.isArray(msg.segments) ? msg.segments : [];
    const segments = raw.filter(
      (s): s is RealTypingSegment =>
        typeof s === "object" &&
        s != null &&
        Number.isFinite((s as RealTypingSegment).clientX) &&
        Number.isFinite((s as RealTypingSegment).clientY) &&
        typeof (s as RealTypingSegment).text === "string"
    );

    if (tabId == null) {
      sendResponse({ ok: false, error: "No sender tab" });
      return;
    }
    if (segments.length === 0 || segments.length !== raw.length) {
      sendResponse({ ok: false, error: "Invalid typing segments" });
      return;
    }

    void dispatchRealTyping(
      tabId,
      segments,
      msg.pressTabAfter !== false,
      msg.pressEnterAfter === true
    )
      .then(() => sendResponse({ ok: true }))
      .catch((error) =>
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : "Trusted typing failed",
        })
      );

    return true;
  }

  if (msg?.action === "chatgptPageRpc") {
    const message = msg.message as ChatGptPageRpcMessage | undefined;
    if (!message || typeof message.action !== "string") {
      sendResponse({ ok: false, error: "Invalid ChatGPT page RPC" });
      return true;
    }
    void rpcViaChatGptPagePort(message)
      .then((result) => sendResponse(result))
      .catch((error) =>
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : "ChatGPT page RPC failed",
        })
      );
    return true;
  }

  if (msg?.action === "chatgptPageKeepAlive") {
    const tabId = typeof msg.tabId === "number" ? msg.tabId : chatgptPageTabId;
    if (tabId == null) {
      sendResponse({ ok: false, error: "No ChatGPT page tab" });
      return true;
    }
    void keepChatGptTabAlive(tabId)
      .then(() => sendResponse({ ok: true }))
      .catch((error) =>
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : "Keep-alive failed",
        })
      );
    return true;
  }

  if (msg?.action === "chatgptPageReleaseKeepAlive") {
    void releaseAllChatGptTabKeepAlives()
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: true }));
    return true;
  }

  if (msg?.action === "chatgptClearPromptText") {
    const tabId = sender.tab?.id;
    const frameId = sender.frameId;
    if (tabId == null || typeof frameId !== "number") {
      sendResponse({ ok: false });
      return true;
    }
    void execClearPromptText(tabId, frameId)
      .then(() => sendResponse({ ok: true }))
      .catch((error) =>
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : "MAIN-world prompt clear failed",
        })
      );
    return true;
  }

  if (msg?.action === "chatgptInsertPromptText") {
    const tabId = sender.tab?.id;
    const frameId = sender.frameId;
    const text = typeof msg.text === "string" ? msg.text : "";
    if (tabId == null || typeof frameId !== "number" || !text) {
      sendResponse({ ok: false });
      return true;
    }
    void execInsertPromptText(tabId, frameId, text)
      .then((result) => sendResponse(result))
      .catch((error) =>
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : "MAIN-world prompt insert failed",
        })
      );
    return true;
  }

  if (msg?.action === "chatgptAttachPromptFile") {
    const tabId = sender.tab?.id;
    const frameId = sender.frameId;
    const text = typeof msg.text === "string" ? msg.text : "";
    const fileName = typeof msg.fileName === "string" ? msg.fileName : "prompt.txt";
    if (tabId == null || typeof frameId !== "number" || !text) {
      sendResponse({ ok: false });
      return true;
    }
    void execAttachPromptFile(tabId, frameId, text, fileName)
      .then((result) => sendResponse(result))
      .catch((error) =>
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : "MAIN-world file attach failed",
        })
      );
    return true;
  }

  if (msg?.action === "chatgptReadAssistantCodeMain") {
    const tabId = sender.tab?.id;
    const frameId = sender.frameId;
    if (tabId == null || typeof frameId !== "number") {
      sendResponse({ ok: false, text: "" });
      return true;
    }
    void execReadAssistantCode(tabId, frameId)
      .then((text) => sendResponse({ ok: true, text }))
      .catch((error) =>
        sendResponse({
          ok: false,
          text: "",
          error: error instanceof Error ? error.message : "MAIN-world code read failed",
        })
      );
    return true;
  }

  if (msg?.action === "chatgptCdpInsertText") {
    const tabId = typeof msg.tabId === "number" ? msg.tabId : sender.tab?.id;
    const logicalFrameId = typeof msg.logicalFrameId === "string" ? msg.logicalFrameId : undefined;
    const text = typeof msg.text === "string" ? msg.text : "";
    if (tabId == null || !text) {
      sendResponse({ ok: false, error: "Invalid ChatGPT CDP insertText" });
      return true;
    }
    void cdpInsertTextChatGpt(tabId, text, logicalFrameId)
      .then(() => sendResponse({ ok: true }))
      .catch((error) =>
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : "CDP insertText failed",
        })
      );
    return true;
  }

  return undefined;
});
