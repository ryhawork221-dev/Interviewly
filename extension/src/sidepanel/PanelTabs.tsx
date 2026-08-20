import type { ReactNode } from "react";
import { useMemo } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
    <Tabs
      value={activeTab}
      onValueChange={(value) => {
        if (typeof value === "string") setActiveTab(value);
      }}
      className="min-h-0 flex-1 overflow-hidden"
    >
      {tabs.length > 1 ? (
        <TabsList
          className="grid h-auto w-full shrink-0 p-0.5"
          style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
        >
          {tabs.map((tab) => (
            <TabsTrigger
              key={tab.id}
              value={tab.id}
              className="h-7 px-1 text-[10px] leading-tight"
            >
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>
      ) : null}
      {tabs.map((tab) => (
        <TabsContent
          key={tab.id}
          value={tab.id}
          keepMounted
          className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden text-xs [[hidden]]:hidden"
        >
          <ScrollArea className="min-h-0 flex-1">
            <div className="px-2 pb-2">{tab.content}</div>
          </ScrollArea>
        </TabsContent>
      ))}
    </Tabs>
  );
}
