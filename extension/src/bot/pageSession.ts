import type { BotFormField, BotProfileDetail, BotResumeBlob, BotStartConfig, BotApplicationResume } from "./types";

const CONFIG_KEY = "botApply.config";
const ANSWERS_KEY = "botApply.answers";
const QUESTIONS_KEY = "botApply.questions";
const COVER_LETTER_BLOBS_KEY = "botApply.coverLetterBlobs";
const STOP_KEY = "botApply.stop";
const REPORTED_KEY = "botApply.reported";
/** Original job posting URL (e.g. return after password reset). */
const JOB_URL_KEY = "botApply.jobUrl";

type TerminalReport = {
  applicationId: string;
  reason: string;
};

export interface StoredBotQuestion {
  id: string;
  question: string;
  type: string;
  required: boolean;
}

export interface ApplicationQuestionRecord {
  question: string;
  answer: string | string[];
  type: string;
  required: boolean;
}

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

export function loadPageApplicationResume(): BotApplicationResume | null {
  return loadPageConfig()?.applicationResume ?? null;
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

function loadPageQuestionFields(): StoredBotQuestion[] {
  return readJson<StoredBotQuestion[]>(QUESTIONS_KEY) ?? [];
}

function mergePageQuestionFields(fields: BotFormField[]): void {
  const byId = new Map(loadPageQuestionFields().map((q) => [q.id, q]));
  for (const field of fields) {
    if (field.source !== "question") continue;
    byId.set(field.id, {
      id: field.id,
      question: field.label,
      type: field.type,
      required: field.required,
    });
  }
  writeJson(QUESTIONS_KEY, Array.from(byId.values()));
}

export function buildApplicationQaSnapshot(): {
  questions: ApplicationQuestionRecord[];
  coverLetter?: string;
} {
  const fields = loadPageQuestionFields();
  const answers = loadPageAnswers();
  const questions: ApplicationQuestionRecord[] = [];
  let coverLetter: string | undefined;

  for (const field of fields) {
    const answer = answers[field.id];
    if (answer === undefined) continue;

    if (field.type === "file") {
      const text = Array.isArray(answer) ? answer.join("\n") : answer;
      if (text.trim() && !coverLetter) coverLetter = text.trim();
    }

    questions.push({
      question: field.question,
      answer,
      type: field.type,
      required: field.required,
    });
  }

  return { questions, coverLetter };
}

export function savePageAnswers(answers: Record<string, string | string[]>): void {
  writeJson(ANSWERS_KEY, answers);
}

export function mergePageAnswers(
  patch: Record<string, string | string[]>,
  questionFields?: BotFormField[]
): Record<string, string | string[]> {
  const next = { ...loadPageAnswers(), ...patch };
  savePageAnswers(next);
  if (questionFields?.length) mergePageQuestionFields(questionFields);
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

/** Persist the job posting URL so auth side-flows can return to it. */
export function saveJobUrl(url: string = location.href): void {
  try {
    window.sessionStorage.setItem(JOB_URL_KEY, url);
    console.log("[bot] session jobUrl saved", { url });
  } catch {
    /* ignore */
  }
}

export function loadJobUrl(): string | null {
  try {
    return window.sessionStorage.getItem(JOB_URL_KEY);
  } catch {
    return null;
  }
}

export function clearPageBotState(): void {
  try {
    window.sessionStorage.removeItem(CONFIG_KEY);
    window.sessionStorage.removeItem(ANSWERS_KEY);
    window.sessionStorage.removeItem(QUESTIONS_KEY);
    window.sessionStorage.removeItem(COVER_LETTER_BLOBS_KEY);
    window.sessionStorage.removeItem(STOP_KEY);
    window.sessionStorage.removeItem(JOB_URL_KEY);
  } catch {
    /* ignore */
  }
}
