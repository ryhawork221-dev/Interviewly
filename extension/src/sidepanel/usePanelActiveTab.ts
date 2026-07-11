/// <reference types="chrome" />

import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "panelActiveTab";

function readActiveTab(defaultTabId: string): Promise<string> {
  return new Promise((resolve) => {
    chrome.storage.local.get(STORAGE_KEY, (data: Record<string, unknown>) => {
      const raw = data[STORAGE_KEY];
      resolve(typeof raw === "string" && raw.length > 0 ? raw : defaultTabId);
    });
  });
}

/** Persisted active tab for the side panel tab bar. */
export function usePanelActiveTab(defaultTabId: string, validTabIds: string[]) {
  const validKey = validTabIds.join("|");
  const [activeTab, setActiveTabState] = useState(defaultTabId);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    void readActiveTab(defaultTabId).then((saved) => {
      setActiveTabState(validTabIds.includes(saved) ? saved : defaultTabId);
      setHydrated(true);
    });
  }, [defaultTabId, validKey, validTabIds]);

  const setActiveTab = useCallback(
    (tabId: string) => {
      if (!validTabIds.includes(tabId)) return;
      setActiveTabState(tabId);
      void chrome.storage.local.set({ [STORAGE_KEY]: tabId });
    },
    [validTabIds]
  );

  return {
    activeTab: hydrated ? activeTab : defaultTabId,
    setActiveTab,
    hydrated,
  };
}
