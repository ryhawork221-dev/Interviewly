/** Shared protocol for chatgpt.html ↔ background long-lived port. */

export const CHATGPT_PAGE_PORT = "chatgpt-page";

export const CHATGPT_PAGE_ACTIONS = [
  "chatgptPageListFrames",
  "chatgptPageAddFrame",
  "chatgptPageRemoveFrame",
  "chatgptPagePing",
  "chatgptPageNewChat",
  "chatgptPageSubmitPrompt",
] as const;

export type ChatGptPageAction = (typeof CHATGPT_PAGE_ACTIONS)[number];

export function isChatGptPageAction(action: unknown): action is ChatGptPageAction {
  return (
    typeof action === "string" &&
    (CHATGPT_PAGE_ACTIONS as readonly string[]).includes(action)
  );
}

export type ChatGptPageRpcMessage =
  | { action: "chatgptPageListFrames" }
  | { action: "chatgptPageAddFrame"; frameId: string; path: string }
  | { action: "chatgptPageRemoveFrame"; frameId: string }
  | { action: "chatgptPagePing"; frameId: string }
  | {
      action: "chatgptPageNewChat";
      frameId: string;
      initialPrompt?: string;
      delayMsAfterCreate?: number;
      timeoutMs?: number;
    }
  | {
      action: "chatgptPageSubmitPrompt";
      frameId: string;
      prompt: string;
      delayMsBeforePoll?: number;
      delayMsAfterDone?: number;
      timeoutMs?: number;
      seedOnly?: boolean;
    };

export type ChatGptPageRpcResult = {
  ok?: boolean;
  code?: string;
  text?: string;
  isChatGpt?: boolean;
  hasConversation?: boolean;
  error?: string;
  frameIds?: string[];
};

export type ChatGptPagePortRequest = {
  type: "request";
  id: string;
  message: ChatGptPageRpcMessage;
};

export type ChatGptPagePortResponse = {
  type: "response";
  id: string;
  result: ChatGptPageRpcResult;
};
