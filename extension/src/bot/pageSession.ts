import type { BotProfileDetail, BotResumeBlob, BotStartConfig } from "./types";

const CONFIG_KEY = "botApply.config";
const ANSWERS_KEY = "botApply.answers";
const RUNNING_KEY = "botApply.running";
const STOP_KEY = "botApply.stop";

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

export function setPageRunning(running: boolean): void {
  try {
    window.sessionStorage.setItem(RUNNING_KEY, running ? "1" : "0");
  } catch {
    /* ignore */
  }
}

export function loadPageRunning(): boolean {
  try {
    return window.sessionStorage.getItem(RUNNING_KEY) === "1";
  } catch {
    return false;
  }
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

export function clearPageBotState(): void {
  try {
    window.sessionStorage.removeItem(CONFIG_KEY);
    window.sessionStorage.removeItem(ANSWERS_KEY);
    window.sessionStorage.removeItem(RUNNING_KEY);
    window.sessionStorage.removeItem(STOP_KEY);
  } catch {
    /* ignore */
  }
}
