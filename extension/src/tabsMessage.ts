function actionOf(message: unknown): string | undefined {
  if (message && typeof message === "object" && "action" in message) {
    return String((message as { action: unknown }).action);
  }
  return undefined;
}

export type TabsSendOptions = {
  frameId?: number;
};

/** Logged wrapper around chrome.tabs.sendMessage for debugging. */
export async function tabsSendMessage<T = unknown>(
  tabId: number,
  message: unknown,
  options?: TabsSendOptions
): Promise<T> {
  const action = actionOf(message);
  const frameId = options?.frameId;
  console.log("[tabs.sendMessage] →", { tabId, frameId, action, message });
  try {
    const response =
      frameId != null
        ? await chrome.tabs.sendMessage(tabId, message, { frameId })
        : await chrome.tabs.sendMessage(tabId, message);
    console.log("[tabs.sendMessage] ←", { tabId, frameId, action, response });
    return response as T;
  } catch (error) {
    console.warn("[tabs.sendMessage] ✗", { tabId, frameId, action, error });
    throw error;
  }
}

/** Inject a content script file into a tab. The scripts self-guard so a repeat
 * injection into an already-initialized page is a no-op (no duplicate copy). */
export async function injectContentScript(
  tabId: number,
  file: string,
  options?: TabsSendOptions
): Promise<void> {
  const frameId = options?.frameId;
  console.log("[tabs.sendMessage] injecting", { tabId, frameId, file });
  const target =
    frameId != null ? { tabId, frameIds: [frameId] } : { tabId };
  await chrome.scripting.executeScript({ target, files: [file] });
}

/**
 * Send a message to a specific content script, injecting its file first if the
 * script isn't present yet. Each feature has its own file so only the required
 * script is ever loaded into a page.
 */
export async function sendToContentScript<T = unknown>(
  tabId: number,
  file: string,
  message: unknown,
  options?: TabsSendOptions
): Promise<T> {
  try {
    return await tabsSendMessage<T>(tabId, message, options);
  } catch {
    await injectContentScript(tabId, file, options);
    return await tabsSendMessage<T>(tabId, message, options);
  }
}

export function sendToChatGptScript<T = unknown>(
  tabId: number,
  message: unknown,
  options?: TabsSendOptions
): Promise<T> {
  return sendToContentScript<T>(tabId, "chatgpt.js", message, options);
}

export function sendToPageScript<T = unknown>(tabId: number, message: unknown): Promise<T> {
  return sendToContentScript<T>(tabId, "page.js", message);
}

export function sendToBotScript<T = unknown>(tabId: number, message: unknown): Promise<T> {
  return sendToContentScript<T>(tabId, "bot.js", message);
}
