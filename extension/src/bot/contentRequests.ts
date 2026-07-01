import type { BotAnswersResponse } from "./types";

/**
 * Content-script -> side-panel requests. The content script never calls backend
 * APIs directly; it asks the side panel for GraphQL / ChatGPT relay actions.
 * Logs go to the job tab console (content-script context).
 */

function actionOf(message: Record<string, unknown>): string | undefined {
  return typeof message.action === "string" ? message.action : undefined;
}

async function sendCoordinator<T>(message: Record<string, unknown>): Promise<T | null> {
  const action = actionOf(message);
  console.log("[content→panel] →", { action, message });
  try {
    const response = await chrome.runtime.sendMessage(message);
    console.log("[content→panel] ←", { action, response });
    return response as T;
  } catch (error) {
    console.warn("[content→panel] ✗", { action, error });
    return null;
  }
}

export async function requestAnswers(
  applicationId: string,
  questions: string
): Promise<Record<string, string | string[]>> {
  const res = await sendCoordinator<BotAnswersResponse>({
    action: "botRequestAnswers",
    applicationId,
    questions,
  });
  if (!res?.ok || !res.answers) {
    throw new Error(res?.error ?? "Failed to get ChatGPT answers");
  }
  return res.answers;
}

export async function reportDone(
  applicationId: string,
  reason: "success" | "closed" | "stopped" | "error",
  error?: string
): Promise<void> {
  await sendCoordinator({ action: "botDone", applicationId, reason, error });
}
