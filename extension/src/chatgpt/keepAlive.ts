/**
 * Keep a background ChatGPT tab runnable without focusing it.
 * Chrome throttles hidden tabs; CDP lifecycle/focus emulation counters that.
 */

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const CHATGPT_HOST_RE = /^https:\/\/(chatgpt\.com|chat\.openai\.com)/i;
const attached = new Set<number>();
const warmed = new Set<number>();

function logCdp(stage: string, extra?: Record<string, unknown>): void {
  console.log(`[chatgpt-cdp] ${stage}`, { t: Date.now(), ...extra });
}

async function attachDebuggee(debuggee: chrome.debugger.Debuggee): Promise<void> {
  try {
    await chrome.debugger.attach(debuggee, "1.3");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!/already attached/i.test(message)) throw error;
  }
  if (typeof debuggee.tabId === "number") attached.add(debuggee.tabId);
}

async function attachDebugger(tabId: number): Promise<void> {
  await attachDebuggee({ tabId });
}

async function sendCommand(
  tabId: number,
  method: string,
  params?: Record<string, unknown>
): Promise<void> {
  await chrome.debugger.sendCommand({ tabId }, method, params);
}

async function sendCommandOn(
  debuggee: chrome.debugger.Debuggee,
  method: string,
  params?: Record<string, unknown>
): Promise<unknown> {
  return chrome.debugger.sendCommand(debuggee, method, params);
}

/** Attach debugger and mark the tab as active so timers/DOM keep running in background. */
export async function keepChatGptTabAlive(tabId: number): Promise<void> {
  const alreadyWarm = attached.has(tabId) && warmed.has(tabId);
  await attachDebugger(tabId);

  try {
    await sendCommand(tabId, "Page.setWebLifecycleState", { state: "active" });
  } catch {
    /* optional on some Chrome builds */
  }

  if (alreadyWarm) return;

  try {
    await sendCommand(tabId, "Page.enable");
  } catch {
    /* older targets may already be enabled */
  }

  try {
    await sendCommand(tabId, "Target.setAutoAttach", {
      autoAttach: true,
      flatten: true,
      waitForDebuggerOnStart: false,
    });
  } catch {
    /* optional — needed to see chatgpt.com OOP iframes */
  }

  try {
    await sendCommand(tabId, "Emulation.setFocusEmulationEnabled", { enabled: true });
  } catch {
    /* optional */
  }

  try {
    await sendCommand(tabId, "Emulation.setIdleOverride", {
      isUserActive: true,
      isScreenUnlocked: true,
    });
  } catch {
    /* optional */
  }

  warmed.add(tabId);
}

async function findChatGptFrameDebuggee(
  tabId: number,
  logicalFrameId?: string
): Promise<chrome.debugger.Debuggee> {
  const targets = await chrome.debugger.getTargets();
  const candidates = targets.filter(
    (t) => t.tabId === tabId && CHATGPT_HOST_RE.test(t.url ?? "") && t.type !== "worker"
  );
  logCdp("targets", {
    tabId,
    logicalFrameId,
    candidates: candidates.map((t) => ({ id: t.id, url: t.url, type: t.type })),
  });

  if (logicalFrameId) {
    for (const target of candidates) {
      const debuggee = { targetId: target.id };
      try {
        await attachDebuggee(debuggee);
        const evaluated = (await sendCommandOn(debuggee, "Runtime.evaluate", {
          expression: `String(window.__interviewlyFrameId || window.name || "")`,
          returnByValue: true,
        })) as { result?: { value?: unknown } };
        const marker = String(evaluated?.result?.value ?? "");
        if (marker === logicalFrameId) {
          logCdp("frame-target", { logicalFrameId, targetId: target.id, url: target.url });
          return debuggee;
        }
      } catch (error) {
        logCdp("frame-probe-fail", { targetId: target.id, error: String(error) });
      }
    }
  }

  if (candidates.length === 1) {
    const debuggee = { targetId: candidates[0]!.id };
    await attachDebuggee(debuggee);
    return debuggee;
  }

  logCdp("frame-target-fallback-tab", { tabId, candidateCount: candidates.length });
  return { tabId };
}

function accelModifiers(): number {
  const platform = `${navigator.platform ?? ""} ${navigator.userAgent ?? ""}`;
  return /Mac|iPhone|iPad/i.test(platform) ? 4 : 2;
}

async function selectAllInComposer(debuggee: chrome.debugger.Debuggee): Promise<void> {
  const modifiers = accelModifiers();
  await sendCommandOn(debuggee, "Input.dispatchKeyEvent", {
    type: "keyDown",
    modifiers,
    key: "a",
    code: "KeyA",
    windowsVirtualKeyCode: 65,
  });
  await sendCommandOn(debuggee, "Input.dispatchKeyEvent", {
    type: "keyUp",
    modifiers,
    key: "a",
    code: "KeyA",
    windowsVirtualKeyCode: 65,
  });
}

/**
 * Select-all + trusted insert into the focused ChatGPT composer.
 * Long text is inserted in chunks so ProseMirror does not freeze on one insertText.
 */
export async function cdpInsertTextChatGpt(
  tabId: number,
  text: string,
  logicalFrameId?: string
): Promise<void> {
  const started = Date.now();
  await keepChatGptTabAlive(tabId);
  const debuggee = await findChatGptFrameDebuggee(tabId, logicalFrameId);
  await selectAllInComposer(debuggee);
  await sleep(20);
  const chunk = 1000;
  for (let i = 0; i < text.length; i += chunk) {
    await sendCommandOn(debuggee, "Input.insertText", { text: text.slice(i, i + chunk) });
    if (i + chunk < text.length) await sleep(20);
  }
  logCdp("insertText", {
    tabId,
    logicalFrameId,
    chars: text.length,
    ms: Date.now() - started,
    debuggee,
  });
}

export async function releaseChatGptTabKeepAlive(tabId: number): Promise<void> {
  if (!attached.has(tabId)) return;
  attached.delete(tabId);
  warmed.delete(tabId);
  await chrome.debugger.detach({ tabId }).catch(() => {});
  await sleep(50);
}

export async function releaseAllChatGptTabKeepAlives(): Promise<void> {
  const ids = [...attached];
  attached.clear();
  warmed.clear();
  await Promise.all(ids.map((tabId) => chrome.debugger.detach({ tabId }).catch(() => {})));
}
