// Bot-apply content script. Injected on demand into the job tab when a bot
// apply starts, and re-injected by the side panel after navigations so
// maybeResumeBotApply can pick up from sessionStorage.
import { handleBotMessage, isBotMessage, maybeResumeBotApply } from "../bot/contentBot";
import { restoreProgressOverlay } from "../bot/progress";
import type { BotContentMessage } from "../bot/types";
import { runOnce } from "./lib/guard";

runOnce("__interviewlyBotContent", () => {
  restoreProgressOverlay();

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!isBotMessage(msg as { action?: string })) return undefined;

    void handleBotMessage(msg as BotContentMessage).then((res) => sendResponse(res));
    return true;
  });

  // Resume an in-progress apply after a page load/navigation.
  maybeResumeBotApply();
});
