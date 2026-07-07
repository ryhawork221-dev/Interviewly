import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "panelSectionOpen";

type SectionState = Record<string, boolean>;

function readSectionState(): Promise<SectionState> {
  return new Promise((resolve) => {
    chrome.storage.local.get(STORAGE_KEY, (data) => {
      const raw = data[STORAGE_KEY];
      resolve(
        raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as SectionState) : {}
      );
    });
  });
}

function writeSectionOpen(sectionId: string, open: boolean): void {
  void readSectionState().then((state) => {
    chrome.storage.local.set({
      [STORAGE_KEY]: { ...state, [sectionId]: open },
    });
  });
}

/** Persisted open/closed state for side panel `<details>` sections (default: collapsed). */
export function usePanelSectionOpen(sectionId: string, defaultOpen = false) {
  const [open, setOpen] = useState(defaultOpen);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    void readSectionState().then((state) => {
      if (sectionId in state) setOpen(Boolean(state[sectionId]));
      setHydrated(true);
    });
  }, [sectionId]);

  const onToggle = useCallback(
    (e: React.SyntheticEvent<HTMLDetailsElement>) => {
      const next = e.currentTarget.open;
      setOpen(next);
      writeSectionOpen(sectionId, next);
    },
    [sectionId]
  );

  return {
    open: hydrated ? open : defaultOpen,
    onToggle,
  };
}
