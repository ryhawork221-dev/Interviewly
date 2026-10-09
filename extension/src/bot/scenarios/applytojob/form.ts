import {
  type BotFillResult,
  type BotFormField,
  type BotProfileDetail,
} from "../../types";
import { loadPageResume } from "../../pageSession";
import {
  attachResumeFile,
  clickChooseUpload,
  controlType,
  extractCheckboxOptions,
  extractRadioOptions,
  extractSelectOptions,
  fieldRows,
  fillCheckboxGroup,
  fillProfileFields,
  fillRadio,
  fillSelect,
  fillDateInput,
  fillTextInput,
  getForm,
  isDatePickerRow,
  isMultiQuestionnaireCheckboxRow,
  isProfileRow,
  isRequiredRow,
  normalizedLabel,
  rowIsFilled,
  rowPrimaryInputId,
} from "./dom";
import { buildProfileFormValues } from "./profileMap";

const DATE_FORMAT_DESCRIPTION =
  'Answer must be a calendar date in exactly this format: yyyy-mm-dd (e.g. 2026-10-08). Never use words like "Immediately", "ASAP", N/A, or other non-date text.';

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
      return isMultiQuestionnaireCheckboxRow(row) ? "multiselect" : "checkbox";
    case "date":
      return "date";
    default:
      return "text";
  }
}

function rowToField(row: Element): BotFormField | null {
  const label = normalizedLabel(row);
  if (!label || !isRequiredRow(row)) return null;

  if (!controlType(row)) return null;

  const type = fieldType(row);

  return {
    id: label,
    label,
    description: type === "date" || isDatePickerRow(row) ? DATE_FORMAT_DESCRIPTION : undefined,
    type,
    required: true,
    source: isProfileRow(row) ? "profile" : "question",
  };
}

/** Extract ONLY required fields, classified as profile vs question. */
export async function extractForm(options: {
  loadSelectOptions?: boolean;
  onlyInvalid?: boolean;
} = {}): Promise<BotFormField[]> {
  const loadSelectOptions = options.loadSelectOptions !== false;
  const onlyInvalid = options.onlyInvalid === true;
  const form = getForm();
  if (!form) return [];

  const fields: BotFormField[] = [];
  for (const row of fieldRows(form)) {
    const field = rowToField(row);
    if (!field) continue;
    if (onlyInvalid && rowIsFilled(row)) continue;

    if (field.type === "select" && loadSelectOptions) {
      const optionsList = extractSelectOptions(row);
      field.options = optionsList.length > 0 ? optionsList : undefined;
    }

    if (field.type === "radio") {
      const optionsList = extractRadioOptions(row);
      field.options = optionsList.length > 0 ? optionsList : undefined;
    }

    if (field.type === "multiselect") {
      const optionsList = extractCheckboxOptions(row);
      field.options = optionsList.length > 0 ? optionsList : undefined;
    }

    fields.push(field);
  }

  return fields;
}

function fieldValue(
  field: BotFormField,
  row: Element | null,
  profileValues: Record<string, string>,
  answers: Record<string, string | string[]>
): string | string[] {
  if (field.source === "profile") {
    const inputId = row ? rowPrimaryInputId(row) : null;
    return inputId ? (profileValues[inputId] ?? "") : "";
  }
  return answers[field.id] ?? "";
}

function fieldValueString(
  field: BotFormField,
  row: Element | null,
  profileValues: Record<string, string>,
  answers: Record<string, string | string[]>
): string {
  const value = fieldValue(field, row, profileValues, answers);
  return Array.isArray(value) ? value.join(", ") : value;
}

function findRowByLabel(label: string): Element | null {
  const form = getForm();
  if (!form) return null;

  for (const row of fieldRows(form)) {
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

  fillProfileFields(profileDetail);

  for (const field of fields) {
    const row = findRowByLabel(field.label);
    if (!row) {
      if (field.required) missingRequired.push(field.id);
      continue;
    }

    try {
      if (field.type === "file") {
        clickChooseUpload();
        const resume = loadPageResume();
        if (resume?.dataBase64 && attachResumeFile(resume.dataBase64, resume.filename ?? "resume.pdf")) {
          filled.push(field.id);
        } else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.type === "select") {
        const value = fieldValueString(field, row, profileValues, answers);
        const ok = value && fillSelect(row, value);
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.type === "radio") {
        const value = fieldValueString(field, row, profileValues, answers);
        const ok = value && fillRadio(row, value);
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.type === "multiselect") {
        const value = fieldValue(field, row, profileValues, answers);
        const ok = value && fillCheckboxGroup(row, value);
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.type === "checkbox") {
        const value = fieldValueString(field, row, profileValues, answers);
        const ok = value && fillRadio(row, value);
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      const value = fieldValueString(field, row, profileValues, answers);
      const ok =
        field.type === "date" || isDatePickerRow(row)
          ? Boolean(value) && fillDateInput(row, value)
          : Boolean(value) && fillTextInput(row, value);
      if (ok) filled.push(field.id);
      else if (field.required) missingRequired.push(field.id);
    } catch (e) {
      if (field.required) missingRequired.push(field.id);
      console.warn(`[applytojob] fill failed for ${field.id}`, e);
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
