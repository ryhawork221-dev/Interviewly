import { useMemo } from "react";
import ApplyBatchSection from "./ApplyBatchSection";
import AutoFillTab from "./AutoFillTab";
import BotApplySection from "./BotApplySection";
import ChatGptTab from "./ChatGptTab";
import PanelTabs, { type PanelTab } from "./PanelTabs";

export default function SidePanelTabs() {
  const tabs = useMemo<PanelTab[]>(
    () => [
      {
        id: "autofill",
        label: "Auto-fill",
        content: <AutoFillTab />,
      },
      {
        id: "apply-batch",
        label: "Apply batch",
        content: <ApplyBatchSection />,
      },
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
    ],
    []
  );

  return <PanelTabs defaultTabId="autofill" tabs={tabs} />;
}
