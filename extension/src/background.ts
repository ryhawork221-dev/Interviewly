import { dispatchRealMouseClick } from "./bot/dispatchRealMouseClick";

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

/** Content script → service worker: trusted viewport click on the sender tab. */
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.action !== "botDispatchRealMouseClick") return;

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
});
