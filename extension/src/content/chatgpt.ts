// ChatGPT content script. Injected on demand into chatgpt.com tabs only.
import {
  createNewChat,
  hasChatGptConversation,
  isChatGptComposerReady,
  isChatGptPage,
  submitPromptAndGetResult,
} from "./lib/chatgpt";
import { runOnce } from "./lib/guard";

type ChatGptMessage =
  | { action: "chatgptPing" }
  | { action: "chatgptNewChat"; initialPrompt?: string; delayMsAfterCreate?: number; timeoutMs?: number }
  | {
      action: "chatgptSubmitPrompt";
      prompt: string;
      delayMsBeforePoll?: number;
      delayMsAfterDone?: number;
      timeoutMs?: number;
      seedOnly?: boolean;
    };

const CHATGPT_ACTIONS = new Set(["chatgptPing", "chatgptNewChat", "chatgptSubmitPrompt"]);

function isChatGptMessage(msg: unknown): msg is ChatGptMessage {
  return (
    !!msg &&
    typeof msg === "object" &&
    typeof (msg as { action?: unknown }).action === "string" &&
    CHATGPT_ACTIONS.has((msg as { action: string }).action)
  );
}

runOnce("__interviewlyChatgptContent", () => {
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!isChatGptMessage(msg)) return undefined;

    (async () => {
      if (msg.action === "chatgptPing") {
        const isChatGpt = isChatGptPage();
        const composerReady = isChatGptComposerReady();
        sendResponse({
          ok: Boolean(isChatGpt && composerReady),
          isChatGpt,
          composerReady,
          hasConversation: composerReady ? hasChatGptConversation() : false,
        });
        return;
      }

      if (!isChatGptPage()) {
        sendResponse({ ok: false, error: "This tab is not chatgpt.com." });
        return;
      }

      if (msg.action === "chatgptNewChat") {
        await createNewChat(msg.initialPrompt, msg.timeoutMs, msg.delayMsAfterCreate);
        sendResponse({ ok: true });
        return;
      }

      if (msg.action === "chatgptSubmitPrompt") {
        if (!msg.prompt?.trim()) {
          sendResponse({ ok: false, error: "Prompt is empty." });
          return;
        }
        const { code, text } = await submitPromptAndGetResult(
          msg.prompt,
          msg.timeoutMs,
          msg.delayMsBeforePoll,
          msg.delayMsAfterDone,
          { seedOnly: msg.seedOnly === true }
        );
        sendResponse({ ok: true, code, text });
        return;
      }
    })().catch((err: unknown) => {
      sendResponse({
        ok: false,
        error: err instanceof Error ? err.message : "Unknown ChatGPT content script error.",
      });
    });

    return true;
  });
});
