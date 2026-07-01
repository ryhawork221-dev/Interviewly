import type { BotContentMessage, BotContentResponse } from "./types";
import { handleBotStart, maybeResumeBotApply, stopBotRunner } from "./runner";

export async function handleBotMessage(
  msg: BotContentMessage
): Promise<BotContentResponse | null> {
  switch (msg.action) {
    case "botStart":
      handleBotStart(msg.config);
      return { ok: true };
    case "botStop":
      stopBotRunner();
      return { ok: true };
    default:
      return null;
  }
}

export function isBotMessage(msg: { action?: string }): msg is BotContentMessage {
  return msg.action === "botStart" || msg.action === "botStop";
}

export { maybeResumeBotApply };
