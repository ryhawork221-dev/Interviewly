function openSidePanel(windowId: number) {
  chrome.sidePanel.open({ windowId }).catch(() => {});
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setOptions({ enabled: true, path: "sidepanel.html" }).catch(() => {});
  chrome.contextMenus.create({
    id: "openSidePanel",
    title: "Open Resume Generate",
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
