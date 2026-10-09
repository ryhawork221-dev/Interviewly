/**
 * Trusted viewport mouse clicks via Chrome DevTools Protocol (service worker).
 */

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

async function attachDebugger(debugTarget: chrome.debugger.Debuggee): Promise<void> {
  try {
    await chrome.debugger.attach(debugTarget, "1.3");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!/already attached/i.test(message)) throw error;
    await chrome.debugger.detach(debugTarget).catch(() => {});
    await sleep(100);
    await chrome.debugger.attach(debugTarget, "1.3");
  }
}

async function dispatchCdpMouse(
  debugTarget: chrome.debugger.Debuggee,
  type: "mouseMoved" | "mousePressed" | "mouseReleased",
  x: number,
  y: number,
  buttons: number,
  clickCount = 0
): Promise<void> {
  await chrome.debugger.sendCommand(debugTarget, "Input.dispatchMouseEvent", {
    type,
    x: Math.round(x),
    y: Math.round(y),
    button: type === "mouseMoved" ? "none" : "left",
    buttons,
    clickCount,
    pointerType: "mouse",
  });
}

/** OS-level trusted click at viewport coordinates (clientX/clientY). */
export async function dispatchRealMouseClick(
  tabId: number,
  clientX: number,
  clientY: number
): Promise<void> {
  const debugTarget: chrome.debugger.Debuggee = { tabId };

  await chrome.tabs.update(tabId, { active: true });
  await sleep(150);

  await attachDebugger(debugTarget);

  try {
    await chrome.debugger.sendCommand(debugTarget, "Page.bringToFront");
    await sleep(100);

    const approachX = clientX - randomBetween(8, 24);
    const approachY = clientY + randomBetween(-6, 6);

    await dispatchCdpMouse(debugTarget, "mouseMoved", approachX, approachY, 0);
    await sleep(randomBetween(50, 100));
    await dispatchCdpMouse(debugTarget, "mouseMoved", clientX, clientY, 0);
    await sleep(randomBetween(50, 100));

    await dispatchCdpMouse(debugTarget, "mousePressed", clientX, clientY, 1, 1);
    await sleep(randomBetween(30, 60));
    await dispatchCdpMouse(debugTarget, "mouseReleased", clientX, clientY, 0, 1);
  } finally {
    await chrome.debugger.detach(debugTarget).catch(() => {});
  }
}

/** One click-then-type step: click a viewport point, then type `text` with trusted keys. */
export interface RealTypingSegment {
  clientX: number;
  clientY: number;
  text: string;
}

async function dispatchCdpKey(
  debugTarget: chrome.debugger.Debuggee,
  key: string,
  code: string,
  keyCode: number,
  text?: string
): Promise<void> {
  const base = { key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode };
  await chrome.debugger.sendCommand(debugTarget, "Input.dispatchKeyEvent", {
    ...base,
    type: text ? "keyDown" : "rawKeyDown",
    ...(text ? { text, unmodifiedText: text } : {}),
  });
  await chrome.debugger.sendCommand(debugTarget, "Input.dispatchKeyEvent", { ...base, type: "keyUp" });
}

async function dispatchCdpChar(debugTarget: chrome.debugger.Debuggee, char: string): Promise<void> {
  if (/^\d$/.test(char)) {
    await dispatchCdpKey(debugTarget, char, `Digit${char}`, char.charCodeAt(0), char);
    return;
  }
  await chrome.debugger.sendCommand(debugTarget, "Input.insertText", { text: char });
}

/**
 * Trusted click + keyboard typing per segment, then Tab out so the page commits on blur.
 * Used for widgets (Workday date spinbuttons) that ignore synthetic input events.
 */
export async function dispatchRealTyping(
  tabId: number,
  segments: RealTypingSegment[],
  pressTabAfter = true,
  pressEnterAfter = false
): Promise<void> {
  const debugTarget: chrome.debugger.Debuggee = { tabId };

  await chrome.tabs.update(tabId, { active: true });
  await sleep(150);

  await attachDebugger(debugTarget);

  try {
    await chrome.debugger.sendCommand(debugTarget, "Page.bringToFront");
    await sleep(100);

    for (const segment of segments) {
      await dispatchCdpMouse(debugTarget, "mouseMoved", segment.clientX, segment.clientY, 0);
      await sleep(randomBetween(30, 60));
      await dispatchCdpMouse(debugTarget, "mousePressed", segment.clientX, segment.clientY, 1, 1);
      await sleep(randomBetween(30, 60));
      await dispatchCdpMouse(debugTarget, "mouseReleased", segment.clientX, segment.clientY, 0, 1);
      await sleep(randomBetween(80, 120));

      for (const char of segment.text) {
        await dispatchCdpChar(debugTarget, char);
        await sleep(randomBetween(40, 80));
      }
      await sleep(100);
    }

    if (pressEnterAfter) {
      await dispatchCdpKey(debugTarget, "Enter", "Enter", 13, "\r");
      await sleep(100);
    }
    if (pressTabAfter) {
      await dispatchCdpKey(debugTarget, "Tab", "Tab", 9);
      await sleep(100);
    }
  } finally {
    await chrome.debugger.detach(debugTarget).catch(() => {});
  }
}
