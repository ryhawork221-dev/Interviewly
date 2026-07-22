import type { BotFillResult, BotFormField, BotProfileDetail } from "../../types";
import {
  fillQuestionRadio,
  findQuestionFieldById,
  isQuestionRequired,
  questionFieldRoots,
  questionHasValue,
  questionLabel,
  questionRadioOptions,
} from "./dom";

/** Extract required prerequisite questions. */
export async function extractForm(options: {
  onlyInvalid?: boolean;
} = {}): Promise<BotFormField[]> {
  const onlyInvalid = options.onlyInvalid === true;
  const fields: BotFormField[] = [];

  for (const root of questionFieldRoots()) {
    if (!isQuestionRequired(root)) continue;

    const label = questionLabel(root);
    if (!label) continue;
    if (onlyInvalid && questionHasValue(root)) continue;

    const radios = root.querySelectorAll('input[type="radio"]');
    if (radios.length === 0) continue;

    fields.push({
      id: root.id,
      label,
      type: "radio",
      required: true,
      source: "question",
      options: questionRadioOptions(root),
    });
  }

  return fields;
}

export async function fillForm(
  answers: Record<string, string | string[]>,
  _profileDetail: BotProfileDetail,
  fields: BotFormField[]
): Promise<BotFillResult> {
  const filled: string[] = [];
  const missingRequired: string[] = [];

  for (const field of fields) {
    const root = findQuestionFieldById(field.id);
    if (!root) {
      if (field.required) missingRequired.push(field.id);
      continue;
    }

    const raw = answers[field.id];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (!value || !String(value).trim()) {
      if (field.required && !questionHasValue(root)) missingRequired.push(field.id);
      continue;
    }

    if (fillQuestionRadio(root, String(value))) filled.push(field.id);
    else if (field.required) missingRequired.push(field.id);
  }

  return { filled, missingRequired, valid: missingRequired.length === 0 };
}

export function validateForm(fields: BotFormField[]): { valid: boolean; missing: string[] } {
  if (fields.length === 0) return { valid: false, missing: [] };

  const missing: string[] = [];
  for (const field of fields) {
    if (!field.required) continue;
    const root = findQuestionFieldById(field.id);
    if (!root || !questionHasValue(root)) missing.push(field.id);
  }
  return { valid: missing.length === 0, missing };
}
