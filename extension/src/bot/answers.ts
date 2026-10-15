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
      return coerceAnswersMap(parsed.answers as Record<string, unknown>);
    }

    const coerced = coerceAnswersMap(parsed);
    if (Object.keys(coerced).length > 0) return coerced;
  } catch {
    /* not JSON */
  }
  return {};
}

/** Coerce ChatGPT answer values to string | string[] (JSON numbers → strings). */
function coerceAnswerValue(value: unknown): string | string[] | null {
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  if (Array.isArray(value)) {
    const items = value
      .map((entry) => coerceAnswerValue(entry))
      .filter((entry): entry is string => typeof entry === "string");
    return items.length > 0 ? items : null;
  }
  return null;
}

function coerceAnswersMap(raw: Record<string, unknown>): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const [key, value] of Object.entries(raw)) {
    const coerced = coerceAnswerValue(value);
    if (coerced != null) out[key] = coerced;
  }
  return out;
}

function normalizeLabel(label: string): string {
  return label
    .replace(/\s+/g, " ")
    .replace(/[""]/g, '"')
    .replace(/['']/g, "'")
    .trim()
    .toLowerCase();
}

/** Minimum label overlap length before fuzzy substring matching is allowed. */
const FUZZY_LABEL_MIN_LEN = 30;

/**
 * Resolve an answer for a field from a label-keyed (or id-keyed) answer map.
 * ChatGPT often returns shortened labels for long boilerplate questions.
 */
export function findAnswerForField(
  field: BotFormField,
  answers: Record<string, string | string[]>
): string | string[] | null | undefined {
  if (!isAnswerEmpty(answers[field.id])) return answers[field.id];
  if (!isAnswerEmpty(answers[field.label])) return answers[field.label];

  const wanted = normalizeLabel(field.label);
  if (!wanted) return null;

  for (const [key, value] of Object.entries(answers)) {
    if (isAnswerEmpty(value) || key === field.id) continue;
    const got = normalizeLabel(key);
    if (got === wanted) return value;
    if (wanted.includes(got) || got.includes(wanted)) {
      const shorter = wanted.length <= got.length ? wanted : got;
      if (shorter.length >= FUZZY_LABEL_MIN_LEN) return value;
    }
  }
  return null;
}

/** Copy label-keyed answers onto field ids when ChatGPT did not use ids. */
export function normalizeAnswersByFields(
  fields: BotFormField[],
  answers: Record<string, string | string[]>
): Record<string, string | string[]> {
  const normalized = { ...answers };
  for (const field of fields) {
    if (!isAnswerEmpty(normalized[field.id])) continue;
    const value = findAnswerForField(field, answers);
    if (!isAnswerEmpty(value)) normalized[field.id] = value!;
  }
  return normalized;
}

/** File questions from a questions JSON payload (`type: "file"`). */
export function fileFieldsFromQuestionsPayload(
  questions: string
): { id: string; label: string }[] {
  const idx = questions.indexOf("[");
  if (idx < 0) return [];
  try {
    const parsed = JSON.parse(questions.slice(idx)) as {
      id?: string;
      type?: string;
      label?: string;
    }[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((q) => q.type === "file" && typeof q.id === "string" && q.id.length > 0)
      .map((q) => ({
        id: q.id as string,
        label: typeof q.label === "string" ? q.label : "",
      }));
  } catch {
    return [];
  }
}

/** Field ids with `type: "file"` from a questions JSON payload. */
export function fileFieldIdsFromQuestionsPayload(questions: string): string[] {
  return fileFieldsFromQuestionsPayload(questions).map((field) => field.id);
}

function inputFormatHint(type: BotFormField["type"]): string | undefined {
  switch (type) {
    case "url":
      return "Answer must be a valid URL starting with http:// or https:// (e.g. https://example.com). Never use N/A, None, or placeholders.";
    case "email":
      return "Answer must be a valid email address. Never use N/A or placeholders.";
    case "tel":
      return "Answer must be a valid phone number. Never use N/A or placeholders.";
    case "number":
      return 'Answer with digits only as a JSON string (e.g. "5" or "120000"), not a JSON number. Never use N/A, currency symbols, words like "years", "+", ranges, or placeholders.';
    case "date":
      return 'Answer must be a valid calendar date in the format required by the field (e.g. mm/dd/yyyy). Never use words like "Immediately", "ASAP", N/A, or placeholders.';
    default:
      return undefined;
  }
}

/** Description hint for a text input's HTML maxlength. */
export function maxLengthDescription(maxLength: number | undefined): string | undefined {
  if (maxLength == null || maxLength <= 0) return undefined;
  return `Keep the answer within ${maxLength} characters.`;
}

/** Join description parts, dropping empty ones. */
export function joinDescription(...parts: (string | undefined)[]): string | undefined {
  const text = parts
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(" ");
  return text || undefined;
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
    const descriptionParts = [f.description, inputFormatHint(f.type)].filter(
      (part): part is string => Boolean(part && part.trim())
    );
    if (descriptionParts.length > 0) {
      question.description = descriptionParts.join(" ");
    }
    const validationError = feedback[f.id];
    if (validationError) question.validationError = validationError;
    return question;
  });
  const header =
    Object.keys(feedback).length > 0
      ? "Required application questions (form validation errors from the form)\n"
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
    .filter((field) => isAnswerEmpty(findAnswerForField(field, answers)))
    .map((field) => field.label || field.id);
  if (empty.length === 0) return;
  throw new WithheldError(`ChatGPT returned empty answers for: ${empty.join(", ")}`);
}
