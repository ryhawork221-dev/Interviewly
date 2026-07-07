import {
  clearPageBotState,
  isTerminalReported,
  markTerminalReported,
  mergePageCoverLetterBlobs,
} from "./pageSession";
import type {
  BotAdpVerificationCodeResponse,
  BotAnswersResponse,
  BotGreenhouseCodeResponse,
  BotWorkdayVerificationLinkResponse,
} from "./types";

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
  if (res.coverLetterBlobs && Object.keys(res.coverLetterBlobs).length > 0) {
    mergePageCoverLetterBlobs(res.coverLetterBlobs);
  }
  return res.answers;
}

export async function reportDone(
  applicationId: string,
  reason: "success" | "closed" | "stopped" | "withheld" | "error",
  error?: string
): Promise<void> {
  if (isTerminalReported(applicationId)) return;

  markTerminalReported(applicationId, reason);
  await sendCoordinator({ action: "botDone", applicationId, reason, error });
  clearPageBotState();
}

/** Single attempt to fetch a Greenhouse security code via the side panel. */
export async function requestGreenhouseCodeOnce(
  applicationId: string,
  email: string
): Promise<string | null> {
  const res = await sendCoordinator<BotGreenhouseCodeResponse>({
    action: "botRequestGreenhouseCode",
    applicationId,
    email,
  });
  if (!res?.ok) {
    throw new Error(res?.error ?? "Failed to fetch Greenhouse security code");
  }
  return res.code ?? null;
}

/** Single attempt to fetch a Workday account verification link via the side panel. */
export async function requestWorkdayVerificationLinkOnce(
  applicationId: string,
  email: string
): Promise<string | null> {
  const res = await sendCoordinator<BotWorkdayVerificationLinkResponse>({
    action: "botRequestWorkdayVerificationLink",
    applicationId,
    email,
  });
  if (!res?.ok) {
    throw new Error(res?.error ?? "Failed to fetch Workday verification link");
  }
  return res.link ?? null;
}

/** Single attempt to fetch an ADP email verification code via the side panel. */
export async function requestAdpVerificationCodeOnce(
  applicationId: string,
  email: string
): Promise<string | null> {
  const res = await sendCoordinator<BotAdpVerificationCodeResponse>({
    action: "botRequestAdpVerificationCode",
    applicationId,
    email,
  });
  if (!res?.ok) {
    throw new Error(res?.error ?? "Failed to fetch ADP verification code");
  }
  return res.code ?? null;
}

/** Open url in a background tab, wait for load (+ optional settle), then close it. */
export async function requestOpenTabUntilLoadedAndClose(
  url: string,
  settleMs = 0
): Promise<void> {
  const res = await sendCoordinator<{ ok: boolean; error?: string }>({
    action: "botOpenTabUntilLoadedAndClose",
    url,
    settleMs,
  });
  if (!res?.ok) {
    throw new Error(res?.error ?? "Failed to open and close verification tab");
  }
}

/** Trusted viewport click via Chrome DevTools Protocol (background service worker). */
export async function requestRealMouseClick(clientX: number, clientY: number): Promise<void> {
  const res = await sendCoordinator<{ ok: boolean; error?: string }>({
    action: "botDispatchRealMouseClick",
    clientX,
    clientY,
  });
  if (!res?.ok) {
    throw new Error(res?.error ?? "Trusted mouse click failed");
  }
}
