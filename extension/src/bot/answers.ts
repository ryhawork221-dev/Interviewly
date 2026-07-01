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

export function buildQuestionsPayload(fields: BotFormField[]): string {
  const questions = fields.map((f) => ({
    id: f.id,
    label: f.label,
    type: f.type,
    options: f.options,
  }));
  return `Required application questions\n${JSON.stringify(questions, null, 2)}`;
}
