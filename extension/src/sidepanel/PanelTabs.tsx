import type { ReactNode } from "react";
import { useMemo } from "react";
import { usePanelActiveTab } from "./usePanelActiveTab";

export type PanelTab = {
  id: string;
  label: string;
  content: ReactNode;
};

type PanelTabsProps = {
  tabs: PanelTab[];
  defaultTabId?: string;
};

export default function PanelTabs({ tabs, defaultTabId }: PanelTabsProps) {
  const fallbackId = defaultTabId ?? tabs[0]?.id ?? "";
  const validTabIds = useMemo(() => tabs.map((tab) => tab.id), [tabs]);
  const { activeTab, setActiveTab } = usePanelActiveTab(fallbackId, validTabIds);
  const active = tabs.find((tab) => tab.id === activeTab) ?? tabs[0];

  return (
    <div className="panel-tabs">
      <div className="panel-tab-bar" role="tablist" aria-label="Side panel sections">
        {tabs.map((tab) => {
          const selected = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`panel-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`panel-tabpanel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              className="panel-tab"
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      <div
        className="panel-tab-panel"
        role="tabpanel"
        id={`panel-tabpanel-${active?.id ?? "none"}`}
        aria-labelledby={`panel-tab-${active?.id ?? "none"}`}
      >
        {active?.content}
      </div>
    </div>
  );
}
