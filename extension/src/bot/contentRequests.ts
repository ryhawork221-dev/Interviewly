import { buildQuestionsPayload, normalizeAnswersByFields } from "./answers";
import {
  buildApplicationQaSnapshot,
  clearPageBotState,
  isTerminalReported,
  markTerminalReported,
  mergePageAnswers,
  mergePageCoverLetterBlobs,
} from "./pageSession";
import { finishProgress, logProgress } from "./progress";
import type {
  BotAdpVerificationCodeResponse,
  BotAnswersResponse,
  BotFormField,
  BotGreenhouseCodeResponse,
  BotPaycomPasswordResetLinkResponse,
  BotWorkdayVerificationLinkResponse,
  BotWorkdayPasswordResetLinkResponse,
} from "./types";

/**
 * Content-script -> side-panel requests. The content script never calls backend
 * APIs directly; it asks the side panel for GraphQL / ChatGPT relay actions.
 * Logs go to the job tab console (content-script context).
 */

function actionOf(message: Record<string, unknown>): string | undefined {
  return typeof message.action === "string" ? message.action : undefined;
}

const COORDINATOR_PROGRESS: Record<string, string> = {
  botRequestGreenhouseCode: "waiting for Greenhouse email code",
  botRequestWorkdayVerificationLink: "waiting for Workday verification email",
  botRequestWorkdayPasswordResetLink: "waiting for Workday password reset email",
  botRequestPaycomPasswordResetLink: "waiting for Paycom password reset email",
  botRequestAdpVerificationCode: "waiting for ADP verification code",
  botOpenTabUntilLoadedAndClose: "opening helper tab",
  botDispatchRealMouseClick: "trusted mouse click",
};

async function sendCoordinator<T>(message: Record<string, unknown>): Promise<T | null> {
  const action = actionOf(message);
  if (action && COORDINATOR_PROGRESS[action]) {
    logProgress(COORDINATOR_PROGRESS[action]);
  }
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
  fields: BotFormField[],
  feedback: Record<string, string> = {}
): Promise<Record<string, string | string[]>> {
  const n = fields.length;
  logProgress(`asking ChatGPT (${n} question${n === 1 ? "" : "s"})`);
  const res = await sendCoordinator<BotAnswersResponse>({
    action: "botRequestAnswers",
    applicationId,
    questions: buildQuestionsPayload(fields, feedback),
  });
  if (!res?.ok || !res.answers) {
    throw new Error(res?.error ?? "Failed to get ChatGPT answers");
  }
  if (res.coverLetterBlobs && Object.keys(res.coverLetterBlobs).length > 0) {
    mergePageCoverLetterBlobs(res.coverLetterBlobs);
  }
  const normalized = normalizeAnswersByFields(fields, res.answers);
  return mergePageAnswers(normalized, fields);
}

export async function reportDone(
  applicationId: string,
  reason: "success" | "closed" | "stopped" | "withheld" | "error",
  error?: string
): Promise<void> {
  if (isTerminalReported(applicationId)) return;

  finishProgress(reason, error);
  markTerminalReported(applicationId, reason);
  const message: Record<string, unknown> = { action: "botDone", applicationId, reason, error };
  if (reason === "success") {
    const qa = buildApplicationQaSnapshot();
    if (qa.questions.length > 0) message.questions = qa.questions;
    if (qa.coverLetter) message.coverLetter = qa.coverLetter;
  }
  await sendCoordinator(message);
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

/** Single attempt to fetch a Workday password reset link via the side panel. */
export async function requestWorkdayPasswordResetLinkOnce(
  applicationId: string,
  email: string
): Promise<string | null> {
  const res = await sendCoordinator<BotWorkdayPasswordResetLinkResponse>({
    action: "botRequestWorkdayPasswordResetLink",
    applicationId,
    email,
  });
  if (!res?.ok) {
    throw new Error(res?.error ?? "Failed to fetch Workday password reset link");
  }
  return res.link ?? null;
}

/** Single attempt to fetch a Paycom password reset link via the side panel. */
export async function requestPaycomPasswordResetLinkOnce(
  applicationId: string,
  email: string
): Promise<string | null> {
  const res = await sendCoordinator<BotPaycomPasswordResetLinkResponse>({
    action: "botRequestPaycomPasswordResetLink",
    applicationId,
    email,
  });
  if (!res?.ok) {
    throw new Error(res?.error ?? "Failed to fetch Paycom password reset link");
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

/** Trusted click + keyboard typing per segment via Chrome DevTools Protocol. */
export async function requestRealTyping(
  segments: { clientX: number; clientY: number; text: string }[],
  pressTabAfter = true,
  pressEnterAfter = false
): Promise<void> {
  const res = await sendCoordinator<{ ok: boolean; error?: string }>({
    action: "botDispatchRealTyping",
    segments,
    pressTabAfter,
    pressEnterAfter,
  });
  if (!res?.ok) {
    throw new Error(res?.error ?? "Trusted typing failed");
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
