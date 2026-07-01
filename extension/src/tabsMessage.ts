function actionOf(message: unknown): string | undefined {
  if (message && typeof message === "object" && "action" in message) {
    return String((message as { action: unknown }).action);
  }
  return undefined;
}

/** Logged wrapper around chrome.tabs.sendMessage for debugging. */
export async function tabsSendMessage<T = unknown>(
  tabId: number,
  message: unknown
): Promise<T> {
  const action = actionOf(message);
  console.log("[tabs.sendMessage] →", { tabId, action, message });
  try {
    const response = await chrome.tabs.sendMessage(tabId, message);
    console.log("[tabs.sendMessage] ←", { tabId, action, response });
    return response as T;
  } catch (error) {
    console.warn("[tabs.sendMessage] ✗", { tabId, action, error });
    throw error;
  }
}

/** Inject a content script file into a tab. The scripts self-guard so a repeat
 * injection into an already-initialized page is a no-op (no duplicate copy). */
export async function injectContentScript(tabId: number, file: string): Promise<void> {
  console.log("[tabs.sendMessage] injecting", { tabId, file });
  await chrome.scripting.executeScript({ target: { tabId }, files: [file] });
}

/**
 * Send a message to a specific content script, injecting its file first if the
 * script isn't present yet. Each feature has its own file so only the required
 * script is ever loaded into a page.
 */
export async function sendToContentScript<T = unknown>(
  tabId: number,
  file: string,
  message: unknown
): Promise<T> {
  try {
    return await tabsSendMessage<T>(tabId, message);
  } catch {
    await injectContentScript(tabId, file);
    return await tabsSendMessage<T>(tabId, message);
  }
}

export function sendToChatGptScript<T = unknown>(tabId: number, message: unknown): Promise<T> {
  return sendToContentScript<T>(tabId, "chatgpt.js", message);
}

export function sendToPageScript<T = unknown>(tabId: number, message: unknown): Promise<T> {
  return sendToContentScript<T>(tabId, "page.js", message);
}

export function sendToBotScript<T = unknown>(tabId: number, message: unknown): Promise<T> {
  return sendToContentScript<T>(tabId, "bot.js", message);
}
