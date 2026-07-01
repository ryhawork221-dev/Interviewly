// Bot-apply content script. Injected on demand into the job tab when a bot
// apply starts, and re-injected by the side panel after each navigation so the
// autonomous runner can resume.
import { handleBotMessage, isBotMessage, maybeResumeBotApply } from "../bot/contentBot";
import type { BotContentMessage } from "../bot/types";
import { runOnce } from "./lib/guard";

runOnce("__interviewlyBotContent", () => {
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!isBotMessage(msg as { action?: string })) return undefined;

    void handleBotMessage(msg as BotContentMessage).then((res) => sendResponse(res));
    return true;
  });

  // Resume an in-progress apply after a page load/navigation.
  maybeResumeBotApply();
});
