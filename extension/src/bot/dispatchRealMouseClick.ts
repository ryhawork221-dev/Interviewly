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
