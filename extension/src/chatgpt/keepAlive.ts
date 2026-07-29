/**
 * Keep a background ChatGPT tab runnable without focusing it.
 * Chrome throttles hidden tabs; CDP lifecycle/focus emulation counters that.
 */

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const attached = new Set<number>();

async function attachDebugger(tabId: number): Promise<void> {
  const debugTarget: chrome.debugger.Debuggee = { tabId };
  try {
    await chrome.debugger.attach(debugTarget, "1.3");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!/already attached/i.test(message)) throw error;
  }
  attached.add(tabId);
}

async function sendCommand(
  tabId: number,
  method: string,
  params?: Record<string, unknown>
): Promise<void> {
  await chrome.debugger.sendCommand({ tabId }, method, params);
}

/** Attach debugger and mark the tab as active so timers/DOM keep running in background. */
export async function keepChatGptTabAlive(tabId: number): Promise<void> {
  await attachDebugger(tabId);
  try {
    await sendCommand(tabId, "Page.enable");
  } catch {
    /* older targets may already be enabled */
  }

  try {
    await sendCommand(tabId, "Page.setWebLifecycleState", { state: "active" });
  } catch {
    /* optional on some Chrome builds */
  }

  try {
    await sendCommand(tabId, "Emulation.setFocusEmulationEnabled", { enabled: true });
  } catch {
    /* optional */
  }

  // Nudge visibility-related APIs without bringing the tab to front.
  try {
    await sendCommand(tabId, "Emulation.setIdleOverride", {
      isUserActive: true,
      isScreenUnlocked: true,
    });
  } catch {
    /* optional */
  }
}

export async function releaseChatGptTabKeepAlive(tabId: number): Promise<void> {
  if (!attached.has(tabId)) return;
  attached.delete(tabId);
  await chrome.debugger.detach({ tabId }).catch(() => {});
  await sleep(50);
}

export async function releaseAllChatGptTabKeepAlives(): Promise<void> {
  const ids = [...attached];
  attached.clear();
  await Promise.all(ids.map((tabId) => chrome.debugger.detach({ tabId }).catch(() => {})));
}
