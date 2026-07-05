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

function rowToField(row: Element): BotFormField | null {
  const label = normalizedLabel(row);
  if (!label || !isRequiredRow(row)) return null;

  const type = controlType(row);
  if (!type) return null;

  return {
    id: label,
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

  const root = getFormRoot();
  if (!root) return [];

  const fieldsContainer = getFieldsContainer(root);
  if (!fieldsContainer) return [];

  const fields: BotFormField[] = [];

  for (const row of Array.from(fieldsContainer.children)) {
    const field = rowToField(row);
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
  return answers[field.id] ?? "";
}

function fieldValue(
  field: BotFormField,
  profileValues: Record<string, string>,
  answers: Record<string, string | string[]>
): string {
  const a = fieldAnswer(field, profileValues, answers);
  return Array.isArray(a) ? a.join(", ") : a;
}

function findRowByLabel(label: string): Element | null {
  const root = getFormRoot();
  if (!root) return null;
  const fieldsContainer = getFieldsContainer(root);
  if (!fieldsContainer) return null;

  for (const row of Array.from(fieldsContainer.children)) {
    if (normalizedLabel(row) === label) return row;
  }
  return null;
}

export async function fillForm(
  answers: Record<string, string | string[]>,
  profileDetail: BotProfileDetail,
  fields: BotFormField[]
): Promise<BotFillResult> {
  const filled: string[] = [];
  const missingRequired: string[] = [];
  const profileValues = buildProfileFormValues(profileDetail);

  for (const field of fields) {
    const row = findRowByLabel(field.label);
    if (!row) {
      if (field.required) missingRequired.push(field.id);
      continue;
    }

    try {
      if (field.type === "file") {
        const resume = loadPageResume();
        if (resume?.dataBase64 && attachResumeFile(row, resume.dataBase64, resume.filename ?? "resume.pdf")) {
          filled.push(field.id);
        } else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.type === "select") {
        const str = fieldValue(field, profileValues, answers);
        const ok = str && (await fillSelect(row, str));
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.type === "radio") {
        const str = fieldValue(field, profileValues, answers);
        const ok = str && fillRadio(row, str);
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.type === "checkbox") {
        const answer = field.source === "profile" ? "Yes" : fieldAnswer(field, profileValues, answers);
        const ok =
          typeof answer === "string"
            ? fillCheckbox(row, answer)
            : fillCheckbox(row, answer[0]);
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.type === "multiselect") {
        const answer = fieldAnswer(field, profileValues, answers);
        const ok = answer && fillCheckboxGroup(row, answer);
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      const value = fieldValue(field, profileValues, answers);
      if (value && fillTextInput(row, value)) filled.push(field.id);
      else if (field.required) missingRequired.push(field.id);
    } catch (e) {
      if (field.required) missingRequired.push(field.id);
      console.warn(`[gem] fill failed for ${field.id}`, e);
    }
  }

  return { filled, missingRequired, valid: missingRequired.length === 0 };
}

export function validateForm(fields: BotFormField[]): { valid: boolean; missing: string[] } {
  if (fields.length === 0) return { valid: false, missing: [] };

  const missing: string[] = [];
  for (const field of fields) {
    if (!field.required) continue;
    const row = findRowByLabel(field.label);
    if (!row || !rowIsFilled(row)) missing.push(field.id);
  }
  return { valid: missing.length === 0, missing };
}
