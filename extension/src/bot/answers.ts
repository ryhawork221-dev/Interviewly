import type { BotFormField } from "./types";
import { WithheldError } from "./errors";

/** Master prompt returns a ```json code block: { "answers": { field_id: value } } or a flat id/label map. */
export function parseBatchAnswers(raw: string): Record<string, string | string[]> {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};

    if (
      parsed.answers &&
      typeof parsed.answers === "object" &&
      !Array.isArray(parsed.answers)
    ) {
      return parsed.answers as Record<string, string | string[]>;
    }

    const entries = Object.entries(parsed).filter(([, value]) => isAnswerValue(value));
    if (entries.length > 0) {
      return Object.fromEntries(entries) as Record<string, string | string[]>;
    }
  } catch {
    /* not JSON */
  }
  return {};
}

function isAnswerValue(value: unknown): value is string | string[] {
  if (typeof value === "string") return true;
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}

/** Copy label-keyed answers onto field ids when ChatGPT did not use ids. */
export function normalizeAnswersByFields(
  fields: BotFormField[],
  answers: Record<string, string | string[]>
): Record<string, string | string[]> {
  const normalized = { ...answers };
  for (const field of fields) {
    if (!isAnswerEmpty(normalized[field.id])) continue;
    const byLabel = answers[field.label];
    if (!isAnswerEmpty(byLabel)) normalized[field.id] = byLabel;
  }
  return normalized;
}

/** Field ids with `type: "file"` from a questions JSON payload. */
export function fileFieldIdsFromQuestionsPayload(questions: string): string[] {
  const idx = questions.indexOf("[");
  if (idx < 0) return [];
  try {
    const parsed = JSON.parse(questions.slice(idx)) as { id?: string; type?: string }[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((q) => q.type === "file" && typeof q.id === "string" && q.id.length > 0)
      .map((q) => q.id as string);
  } catch {
    return [];
  }
}

export function buildQuestionsPayload(
  fields: BotFormField[],
  feedback: Record<string, string> = {}
): string {
  const questions = fields.map((f) => {
    const question: Record<string, unknown> = {
      id: f.id,
      label: f.label,
      type: f.type,
      options: f.options,
    };
    if (f.description) question.description = f.description;
    if (f.maxLength != null && f.maxLength > 0) {
      question.maxLength = f.maxLength;
      if (!question.description) {
        question.description = `Keep the answer within ${f.maxLength} characters.`;
      }
    }
    const validationError = feedback[f.id];
    if (validationError) question.validationError = validationError;
    return question;
  });
  const header =
    Object.keys(feedback).length > 0
      ? "Required application questions (fix validation errors from the form)\n"
      : "Required application questions\n";
  return `${header}${JSON.stringify(questions, null, 2)}`;
}

function isAnswerEmpty(value: string | string[] | null | undefined): boolean {
  if (value == null) return true;
  if (Array.isArray(value)) {
    return value.length === 0 || value.every((entry) => String(entry).trim().length === 0);
  }
  return String(value).trim().length === 0;
}

/** Throw when ChatGPT did not return a non-empty answer for every requested question. */
export function assertQuestionAnswers(
  fields: BotFormField[],
  answers: Record<string, string | string[]>
): void {
  const empty = fields
    .filter((field) => isAnswerEmpty(answers[field.id]) && isAnswerEmpty(answers[field.label]))
    .map((field) => field.label || field.id);
  if (empty.length === 0) return;
  throw new WithheldError(`ChatGPT returned empty answers for: ${empty.join(", ")}`);
}
