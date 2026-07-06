import type { BotFormField } from "./types";

/** Master prompt returns a ```json code block: { "answers": { field_id: value } }. */
export function parseBatchAnswers(raw: string): Record<string, string | string[]> {
  try {
    const parsed = JSON.parse(raw) as { answers?: Record<string, string | string[]> };
    if (parsed && typeof parsed === "object" && parsed.answers) return parsed.answers;
  } catch {
    /* not JSON */
  }
  return {};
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

export class EmptyQuestionAnswersError extends Error {
  constructor(emptyLabels: string[]) {
    super(`ChatGPT returned empty answers for: ${emptyLabels.join(", ")}`);
    this.name = "EmptyQuestionAnswersError";
  }
}

export function isQAError(error: unknown): boolean {
  return error instanceof EmptyQuestionAnswersError;
}

/** Throw when ChatGPT did not return a non-empty answer for every requested question. */
export function assertQuestionAnswers(
  fields: BotFormField[],
  answers: Record<string, string | string[]>
): void {
  const empty = fields
    .filter((field) => isAnswerEmpty(answers[field.id]))
    .map((field) => field.label || field.id);
  if (empty.length === 0) return;
  throw new EmptyQuestionAnswersError(empty);
}
