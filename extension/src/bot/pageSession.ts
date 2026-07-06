import type { BotProfileDetail, BotResumeBlob, BotStartConfig } from "./types";

const CONFIG_KEY = "botApply.config";
const ANSWERS_KEY = "botApply.answers";
const COVER_LETTER_BLOBS_KEY = "botApply.coverLetterBlobs";
const STOP_KEY = "botApply.stop";
const REPORTED_KEY = "botApply.reported";

type TerminalReport = {
  applicationId: string;
  reason: string;
};

function readJson<T>(key: string): T | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

export function savePageConfig(config: BotStartConfig): void {
  writeJson(CONFIG_KEY, config);
}

export function loadPageConfig(): BotStartConfig | null {
  return readJson<BotStartConfig>(CONFIG_KEY);
}

export function loadPageProfile(): BotProfileDetail | null {
  return loadPageConfig()?.profileDetail ?? null;
}

export function loadPageResume(): BotResumeBlob | null {
  return loadPageConfig()?.resume ?? null;
}

export function loadPageCoverLetterBlobs(): Record<string, BotResumeBlob> {
  return readJson<Record<string, BotResumeBlob>>(COVER_LETTER_BLOBS_KEY) ?? {};
}

export function loadPageCoverLetter(fieldId: string): BotResumeBlob | null {
  return loadPageCoverLetterBlobs()[fieldId] ?? null;
}

export function mergePageCoverLetterBlobs(
  patch: Record<string, BotResumeBlob>
): Record<string, BotResumeBlob> {
  const next = { ...loadPageCoverLetterBlobs(), ...patch };
  writeJson(COVER_LETTER_BLOBS_KEY, next);
  return next;
}

export function loadPageAnswers(): Record<string, string | string[]> {
  return readJson<Record<string, string | string[]>>(ANSWERS_KEY) ?? {};
}

export function savePageAnswers(answers: Record<string, string | string[]>): void {
  writeJson(ANSWERS_KEY, answers);
}

export function mergePageAnswers(
  patch: Record<string, string | string[]>
): Record<string, string | string[]> {
  const next = { ...loadPageAnswers(), ...patch };
  savePageAnswers(next);
  return next;
}

export function removePageAnswers(ids: string[]): void {
  if (ids.length === 0) return;
  const answers = loadPageAnswers();
  for (const id of ids) delete answers[id];
  savePageAnswers(answers);
}

/** Cooperative stop flag, stored so any context/function can read or set it. */
export function requestStop(): void {
  try {
    window.sessionStorage.setItem(STOP_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function clearStop(): void {
  try {
    window.sessionStorage.removeItem(STOP_KEY);
  } catch {
    /* ignore */
  }
}

export function isStopped(): boolean {
  try {
    return window.sessionStorage.getItem(STOP_KEY) === "1";
  } catch {
    return false;
  }
}

export function isTerminalReported(applicationId: string): boolean {
  const reported = readJson<TerminalReport>(REPORTED_KEY);
  return reported?.applicationId === applicationId;
}

export function markTerminalReported(applicationId: string, reason: string): void {
  writeJson(REPORTED_KEY, { applicationId, reason });
}

export function clearTerminalReported(): void {
  try {
    window.sessionStorage.removeItem(REPORTED_KEY);
  } catch {
    /* ignore */
  }
}

export function clearPageBotState(): void {
  try {
    window.sessionStorage.removeItem(CONFIG_KEY);
    window.sessionStorage.removeItem(ANSWERS_KEY);
    window.sessionStorage.removeItem(COVER_LETTER_BLOBS_KEY);
    window.sessionStorage.removeItem(STOP_KEY);
  } catch {
    /* ignore */
  }
}
