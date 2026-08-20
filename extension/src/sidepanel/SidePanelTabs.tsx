import { useMemo } from "react";
import ApplyBatchSection from "./ApplyBatchSection";
import AutoFillTab from "./AutoFillTab";
import BotApplySection from "./BotApplySection";
import ChatGptTab from "./ChatGptTab";
import PanelTabs, { type PanelTab } from "./PanelTabs";

export default function SidePanelTabs({ bidderOnly = false }: { bidderOnly?: boolean }) {
  const tabs = useMemo<PanelTab[]>(() => {
    const applyBatch: PanelTab = {
      id: "apply-batch",
      label: "Apply batch",
      content: <ApplyBatchSection hideQuestions={bidderOnly} />,
    };
    if (bidderOnly) return [applyBatch];
    return [
      {
        id: "autofill",
        label: "Auto-fill",
        content: <AutoFillTab />,
      },
      applyBatch,
      {
        id: "bot-apply",
        label: "Bot apply",
        content: <BotApplySection />,
      },
      {
        id: "chatgpt",
        label: "ChatGPT",
        content: <ChatGptTab />,
      },
    ];
  }, [bidderOnly]);

  return <PanelTabs defaultTabId={bidderOnly ? "apply-batch" : "autofill"} tabs={tabs} />;
}
