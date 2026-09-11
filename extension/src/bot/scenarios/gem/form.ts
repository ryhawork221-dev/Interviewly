import { findAnswerForField } from "../../answers";
import {
  type BotFillResult,
  type BotFormField,
  type BotProfileDetail,
} from "../../types";
import { loadPageResume } from "../../pageSession";
import {
  attachResumeFile,
  controlType,
  extractCheckboxOptions,
  extractRadioOptions,
  extractSelectOptions,
  fillCheckbox,
  fillCheckboxGroup,
  fillRadio,
  fillSelect,
  fillTextInput,
  getFieldsContainer,
  getFormRoot,
  isAutoCheckCheckbox,
  isMultiCheckboxRow,
  isRequiredRow,
  normalizedLabel,
  rowIsFilled,
} from "./dom";
import { buildProfileFormValues, isProfileFieldLabel } from "./profileMap";

function fieldType(row: Element): BotFormField["type"] {
  const type = controlType(row);
  switch (type) {
    case "textarea":
      return "textarea";
    case "select":
      return "select";
    case "file":
      return "file";
    case "radio":
      return "radio";
    case "checkbox":
      return isMultiCheckboxRow(row) ? "multiselect" : "checkbox";
    default:
      return "text";
  }
}

function fieldSource(row: Element, label: string): BotFormField["source"] {
  if (isProfileFieldLabel(label) || isAutoCheckCheckbox(row)) return "profile";
  return "question";
}

function allFieldRows(): Element[] {
  const root = getFormRoot();
  if (!root) return [];
  const fieldsContainer = getFieldsContainer(root);
  if (!fieldsContainer) return [];
  return Array.from(fieldsContainer.children);
}

/** Duplicate questions keep the same label; suffix later occurrences so fill/validate hit the right row. */
function fieldIdForRow(row: Element, index: number, siblings: Element[]): string {
  const label = normalizedLabel(row);
  let occurrence = 0;
  for (let i = 0; i <= index; i++) {
    if (normalizedLabel(siblings[i] ?? row) === label) occurrence++;
  }
  return occurrence <= 1 ? label : `${label}#${occurrence}`;
}

function rowToField(row: Element, index: number, siblings: Element[]): BotFormField | null {
  const label = normalizedLabel(row);
  if (!label || !isRequiredRow(row)) return null;

  const type = controlType(row);
  if (!type) return null;

  return {
    id: fieldIdForRow(row, index, siblings),
    label,
    type: fieldType(row),
    required: true,
    source: fieldSource(row, label),
  };
}

/** Extract ONLY required fields, classified as profile vs question. */
export async function extractForm(options: {
  loadSelectOptions?: boolean;
  onlyInvalid?: boolean;
} = {}): Promise<BotFormField[]> {
  const loadSelectOptions = options.loadSelectOptions !== false;
  const onlyInvalid = options.onlyInvalid === true;

  const siblings = allFieldRows();
  if (siblings.length === 0) return [];

  const fields: BotFormField[] = [];

  for (let i = 0; i < siblings.length; i++) {
    const row = siblings[i];
    if (!row) continue;
    const field = rowToField(row, i, siblings);
    if (!field) continue;
    if (onlyInvalid && rowIsFilled(row)) continue;

    if (field.type === "select" && loadSelectOptions) {
      const optionsList = await extractSelectOptions(row);
      field.options = optionsList.length > 0 ? optionsList : undefined;
    }

    if (field.type === "radio") {
      const optionsList = extractRadioOptions(row);
      field.options = optionsList.length > 0 ? optionsList : undefined;
    }

    if (field.type === "multiselect" || (field.type === "checkbox" && field.source === "question")) {
      const optionsList = extractCheckboxOptions(row);
      field.options = optionsList.length > 0 ? optionsList : undefined;
    }

    fields.push(field);
  }

  return fields;
}

function fieldAnswer(
  field: BotFormField,
  profileValues: Record<string, string>,
  answers: Record<string, string | string[]>
): string | string[] {
  if (field.source === "profile") {
    if (field.label.toLowerCase().startsWith("linkedin")) return profileValues["LinkedIn URL"] ?? "";
    return profileValues[field.label] ?? "";
  }
  return findAnswerForField(field, answers) ?? "";
}

function fieldValue(
  field: BotFormField,
  profileValues: Record<string, string>,
  answers: Record<string, string | string[]>
): string {
  const a = fieldAnswer(field, profileValues, answers);
  return Array.isArray(a) ? a.join(", ") : a;
}

function findRowByFieldId(id: string): Element | null {
  const siblings = allFieldRows();
  for (let i = 0; i < siblings.length; i++) {
    const row = siblings[i];
    if (row && fieldIdForRow(row, i, siblings) === id) return row;
  }
  return null;
}

function answerIsPresent(value: string | string[]): boolean {
  if (Array.isArray(value)) return value.some((entry) => String(entry).trim().length > 0);
  return value.trim().length > 0;
}

async function fillRow(
  row: Element,
  field: BotFormField,
  answers: Record<string, string | string[]>,
  profileValues: Record<string, string>
): Promise<boolean> {
  if (field.type === "file") {
    const resume = loadPageResume();
    return Boolean(
      resume?.dataBase64 && attachResumeFile(row, resume.dataBase64, resume.filename ?? "resume.pdf")
    );
  }

  if (field.type === "select") {
    const str = fieldValue(field, profileValues, answers);
    return Boolean(str && (await fillSelect(row, str)));
  }

  if (field.type === "radio") {
    const str = fieldValue(field, profileValues, answers);
    return Boolean(str && fillRadio(row, str));
  }

  if (field.type === "checkbox") {
    const answer = field.source === "profile" ? "Yes" : fieldAnswer(field, profileValues, answers);
    return typeof answer === "string" ? fillCheckbox(row, answer) : fillCheckbox(row, answer[0]);
  }

  if (field.type === "multiselect") {
    const answer = fieldAnswer(field, profileValues, answers);
    return Boolean(answer && fillCheckboxGroup(row, answer));
  }

  const value = fieldValue(field, profileValues, answers);
  return Boolean(value && fillTextInput(row, value));
}

export async function fillForm(
  answers: Record<string, string | string[]>,
  profileDetail: BotProfileDetail,
  fields: BotFormField[]
): Promise<BotFillResult> {
  const filled: string[] = [];
  const missingRequired: string[] = [];
  const filledIds = new Set<string>();
  const profileValues = buildProfileFormValues(profileDetail);

  for (const field of fields) {
    const row = findRowByFieldId(field.id);
    if (!row) {
      if (field.required) missingRequired.push(field.id);
      continue;
    }

    try {
      if (await fillRow(row, field, answers, profileValues)) {
        filled.push(field.id);
        filledIds.add(field.id);
      } else if (field.required) {
        missingRequired.push(field.id);
      }
    } catch (e) {
      if (field.required) missingRequired.push(field.id);
      console.warn(`[gem] fill failed for ${field.id}`, e);
    }
  }

  // Duplicate questions share a label; ChatGPT may answer once by label.
  const siblings = allFieldRows();
  for (let i = 0; i < siblings.length; i++) {
    const row = siblings[i];
    if (!row) continue;
    const field = rowToField(row, i, siblings);
    if (!field || field.source !== "question" || filledIds.has(field.id) || rowIsFilled(row)) continue;

    const answer = fieldAnswer(field, profileValues, answers);
    if (!answerIsPresent(answer)) continue;

    try {
      if (await fillRow(row, field, answers, profileValues)) {
        filled.push(field.id);
        filledIds.add(field.id);
        const missIdx = missingRequired.indexOf(field.id);
        if (missIdx >= 0) missingRequired.splice(missIdx, 1);
      }
    } catch (e) {
      console.warn(`[gem] fill failed for duplicate ${field.id}`, e);
    }
  }

  return { filled, missingRequired, valid: missingRequired.length === 0 };
}

export function validateForm(fields: BotFormField[]): { valid: boolean; missing: string[] } {
  if (fields.length === 0) return { valid: false, missing: [] };

  const missing: string[] = [];
  for (const field of fields) {
    if (!field.required) continue;
    const row = findRowByFieldId(field.id);
    if (!row || !rowIsFilled(row)) missing.push(field.id);
  }
  return { valid: missing.length === 0, missing };
}
