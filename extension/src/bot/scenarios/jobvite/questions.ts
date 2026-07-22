import { findAnswerForField } from "../../answers";
import type { BotFillResult, BotFormField } from "../../types";
import {
  extractCheckboxOptions,
  extractRadioOptions,
  extractSelectOptions,
  fieldId,
  fieldIsFilled,
  fieldIsRequired,
  fieldKind,
  fieldLabel,
  fillCheckboxField,
  fillRadioField,
  fillSelectField,
  fillTextField,
  findFieldById,
  isSingleCheckboxField,
  prescreenElementLabel,
  visibleFormFields,
} from "./dom";
import { isLocalQuestionLabel, pickGenderOption, pickRaceOption, pickVeteranOption } from "./profileMap";

function botFieldType(kind: ReturnType<typeof fieldKind>): BotFormField["type"] {
  if (kind === "select") return "select";
  if (kind === "textarea") return "textarea";
  if (kind === "radio") return "radio";
  if (kind === "checkbox") return "checkbox";
  return "text";
}

function questionOptions(fieldRoot: Element, kind: ReturnType<typeof fieldKind>): string[] | undefined {
  if (kind === "select") return extractSelectOptions(fieldRoot);
  if (kind === "radio") return extractRadioOptions(fieldRoot);
  if (kind === "checkbox") return extractCheckboxOptions(fieldRoot);
  return undefined;
}

function localAnswerForField(field: BotFormField): string | string[] | null {
  const label = field.label.toLowerCase();
  const options = field.options ?? [];

  if (/^gender\b/.test(label)) return pickGenderOption(options);
  if (/^race\b/.test(label)) return pickRaceOption(options);
  if (/veteran/.test(label)) return pickVeteranOption(options);
  if (/^i agree\b|^i acknowledge\b|^i certify\b|nda|terms/.test(label)) return "Yes";
  if (field.type === "checkbox" && isLocalQuestionLabel(field.label)) return "Yes";
  if (field.type === "checkbox" && field.source === "profile") return "Yes";
  return null;
}

export function isLocallyFilledQuestionField(field: BotFormField): boolean {
  if (field.source === "profile") return true;
  if (field.type === "checkbox" && isLocalQuestionLabel(field.label)) return true;
  return isLocalQuestionLabel(field.label);
}

export function needsChatGptAnswer(
  field: BotFormField,
  answers: Record<string, string | string[]>
): boolean {
  if (isLocallyFilledQuestionField(field) && localAnswerForField(field) != null) return false;
  const stored = findAnswerForField(field, answers);
  return stored == null || String(stored).trim() === "";
}

/** Extract required (and local agree) fields on the questions / prescreen step. */
export function extractQuestions(options: {
  onlyInvalid?: boolean;
  answers?: Record<string, string | string[]>;
  loadSelectOptions?: boolean;
} = {}): BotFormField[] {
  const onlyInvalid = options.onlyInvalid === true;
  const answers = options.answers ?? {};
  const loadSelectOptions = options.loadSelectOptions !== false;
  const fields: BotFormField[] = [];

  for (const fieldRoot of visibleFormFields()) {
    const kind = fieldKind(fieldRoot);
    if (kind === "static") continue;

    const label = prescreenElementLabel(fieldRoot) || fieldLabel(fieldRoot);
    if (!label && kind !== "checkbox") continue;

    const required = fieldIsRequired(fieldRoot);
    const singleCheckbox = kind === "checkbox" && isSingleCheckboxField(fieldRoot);
    const local = isLocalQuestionLabel(label) || singleCheckbox;
    if (!required && !local) continue;

    const id = fieldId(fieldRoot);
    const source: BotFormField["source"] = local ? "profile" : "question";
    const field: BotFormField = {
      id,
      label: label || id,
      type: botFieldType(kind),
      required: required || local,
      source,
      options: loadSelectOptions ? questionOptions(fieldRoot, kind) : undefined,
    };

    if (onlyInvalid) {
      if (fieldIsFilled(fieldRoot)) continue;
      const stored = findAnswerForField(field, answers);
      if (stored != null && String(stored).trim() !== "" && fieldIsFilled(fieldRoot)) continue;
    }

    fields.push(field);
  }

  return fields;
}

export async function fillQuestions(
  answers: Record<string, string | string[]>,
  fields: BotFormField[]
): Promise<BotFillResult> {
  const filled: string[] = [];
  const missingRequired: string[] = [];

  for (const field of fields) {
    try {
      const fieldRoot = findFieldById(field.id);
      if (!fieldRoot) {
        if (field.required) missingRequired.push(field.id);
        continue;
      }

      let value: string | string[] | null = localAnswerForField(field);
      if (value == null) {
        const stored = findAnswerForField(field, answers);
        value = stored ?? null;
      }

      if (value == null || String(value).trim() === "") {
        if (field.required) missingRequired.push(field.id);
        continue;
      }

      const kind = fieldKind(fieldRoot);
      let ok = false;
      if (kind === "select") ok = fillSelectField(fieldRoot, String(Array.isArray(value) ? value[0] : value));
      else if (kind === "radio") ok = fillRadioField(fieldRoot, String(Array.isArray(value) ? value[0] : value));
      else if (kind === "checkbox") ok = fillCheckboxField(fieldRoot, value);
      else ok = fillTextField(fieldRoot, String(Array.isArray(value) ? value[0] : value));

      if (ok || fieldIsFilled(fieldRoot)) filled.push(field.id);
      else if (field.required) missingRequired.push(field.id);
    } catch (e) {
      if (field.required) missingRequired.push(field.id);
      console.warn(`[jobvite] question fill failed for ${field.id}`, e);
    }
  }

  return { filled, missingRequired, valid: missingRequired.length === 0 };
}

export function validateQuestions(
  fields: BotFormField[],
  _answers: Record<string, string | string[]>
): { valid: boolean; missing: string[] } {
  if (fields.length === 0) return { valid: false, missing: [] };

  const missing: string[] = [];
  for (const field of fields) {
    if (!field.required) continue;
    // Ethnicity intentionally skipped (not Hispanic).
    if (/^ethnicity\b/i.test(field.label)) continue;

    const fieldRoot = findFieldById(field.id);
    if (!fieldRoot || !fieldIsFilled(fieldRoot)) missing.push(field.id);
  }

  return { valid: missing.length === 0, missing };
}
