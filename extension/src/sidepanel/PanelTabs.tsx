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
      {tabs.map((tab) => {
        const selected = tab.id === activeTab;
        return (
          <div
            key={tab.id}
            className={`panel-tab-panel${selected ? "" : " panel-tab-panel--inactive"}`}
            role="tabpanel"
            id={`panel-tabpanel-${tab.id}`}
            aria-labelledby={`panel-tab-${tab.id}`}
            aria-hidden={!selected}
            hidden={!selected}
          >
            {tab.content}
          </div>
        );
      })}
    </div>
  );
}
