import {
  type BotFillResult,
  type BotFormField,
  type BotProfileDetail,
} from "../../types";
import { loadPageApplicationResume, loadPageCoverLetter, loadPageResume } from "../../pageSession";
import {
  attachResumeFile,
  controlType,
  extractCheckboxOptions,
  extractComboboxOptions,
  extractRadioOptions,
  extractSelectOptions,
  extractYesNoOptions,
  fieldPath,
  fieldRows,
  fileUploadPending,
  fillAutocomplete,
  fillCheckbox,
  fillCheckboxGroup,
  fillCombobox,
  fillEducationHistory,
  fillRadio,
  fillSelect,
  fillTextInput,
  fillYesNo,
  getFormRoot,
  htmlTextInputType,
  isAutoCheckCheckbox,
  isMultiCheckboxRow,
  isRequiredRow,
  normalizedDescription,
  normalizedLabel,
  rowIsFilled,
  sleep,
} from "./dom";
import {
  ASHBY_SYSTEM_FIELDS,
  isProfileFieldPath,
  primaryEducation,
  profileValueFor,
} from "./profileMap";

const FIELD_FILL_DELAY_MS = 1500;

function fieldType(row: Element): BotFormField["type"] {
  const type = controlType(row);
  switch (type) {
    case "textarea":
      return "textarea";
    case "select":
      return "select";
    case "autocomplete":
    case "combobox":
      return "select";
    case "file":
      return "file";
    case "yesno":
    case "radio":
      return "radio";
    case "checkbox":
      return isMultiCheckboxRow(row) ? "multiselect" : "checkbox";
    case "date":
      return "date";
    case "education":
      return "text";
    default:
      return textInputFieldType(row);
  }
}

/** Map HTML input type (url/email/tel/number) so ChatGPT gets the right format. */
function textInputFieldType(row: Element): BotFormField["type"] {
  switch (htmlTextInputType(row)) {
    case "url":
      return "url";
    case "email":
      return "email";
    case "tel":
      return "tel";
    case "number":
      return "number";
    default:
      return "text";
  }
}

function fieldSource(row: Element): BotFormField["source"] {
  if (isProfileFieldPath(fieldPath(row)) || isAutoCheckCheckbox(row)) return "profile";
  return "question";
}

/** Stable id: prefer data-field-path (system key / question uuid), else label. */
function fieldId(row: Element): string {
  return fieldPath(row) || normalizedLabel(row);
}

/** Ashby DatePicker uses mm/dd/yyyy — tell ChatGPT explicitly. */
function dateFormatDescription(): string {
  return 'Answer must be a calendar date in exactly this format: mm/dd/yyyy (e.g. 08/15/2026). Never use words like "Immediately", "ASAP", N/A, or other non-date text.';
}

function rowToField(row: Element): BotFormField | null {
  const label = normalizedLabel(row);
  if (!label || !isRequiredRow(row)) return null;

  const type = controlType(row);
  if (!type) return null;

  const descriptionParts = [normalizedDescription(row)];
  if (type === "date") descriptionParts.push(dateFormatDescription());
  const description = descriptionParts.filter((part) => part.trim()).join(" ");

  return {
    id: fieldId(row),
    label,
    description: description || undefined,
    type: fieldType(row),
    required: true,
    source: fieldSource(row),
  };
}

/** Extract ONLY required fields, classified as profile vs question. */
export async function extractForm(
  options: { onlyInvalid?: boolean; loadComboboxOptions?: boolean } = {}
): Promise<BotFormField[]> {
  const onlyInvalid = options.onlyInvalid === true;
  const loadComboboxOptions = options.loadComboboxOptions !== false;

  const root = getFormRoot();
  if (!root) return [];

  const fields: BotFormField[] = [];

  for (const row of fieldRows(root)) {
    const field = rowToField(row);
    if (!field) continue;
    if (onlyInvalid && rowIsFilled(row)) continue;

    const type = controlType(row);
    if (type === "select") {
      const optionsList = extractSelectOptions(row);
      field.options = optionsList.length > 0 ? optionsList : undefined;
    }
    if (type === "combobox" && loadComboboxOptions) {
      const optionsList = await extractComboboxOptions(row);
      field.options = optionsList.length > 0 ? optionsList : undefined;
    }
    if (type === "yesno" || type === "radio") {
      const optionsList = type === "yesno" ? extractYesNoOptions(row) : extractRadioOptions(row);
      field.options = optionsList.length > 0 ? optionsList : undefined;
    }
    if (type === "checkbox") {
      const optionsList = extractCheckboxOptions(row);
      field.options = optionsList.length > 0 ? optionsList : undefined;
    }

    fields.push(field);
  }

  return fields;
}

function fieldAnswer(
  field: BotFormField,
  profile: BotProfileDetail,
  answers: Record<string, string | string[]>
): string | string[] {
  if (field.source === "profile") {
    return profileValueFor(field.id, field.label, profile);
  }
  return answers[field.id] ?? "";
}

function findRow(field: BotFormField): Element | null {
  const root = getFormRoot();
  if (!root) return null;
  for (const row of fieldRows(root)) {
    if (fieldId(row) === field.id) return row;
  }
  return null;
}

function answerValue(
  field: BotFormField,
  profile: BotProfileDetail,
  answers: Record<string, string | string[]>
): string {
  if (field.source === "profile") {
    return profileValueFor(field.id, field.label, profile);
  }
  const a = answers[field.id] ?? "";
  return Array.isArray(a) ? a.join(", ") : a;
}

export async function fillForm(
  answers: Record<string, string | string[]>,
  profileDetail: BotProfileDetail,
  fields: BotFormField[]
): Promise<BotFillResult> {
  const filled: string[] = [];
  const missingRequired: string[] = [];

  for (const field of fields) {
    const row = findRow(field);
    if (!row) {
      if (field.required) missingRequired.push(field.id);
      continue;
    }

    try {
      if (field.type === "file") {
        // Resume is filled in fillProfileFields. Question file fields (e.g. cover
        // letter) use the PDF blob returned with ChatGPT answers.
        if (rowIsFilled(row) || fileUploadPending(row)) {
          filled.push(field.id);
        } else {
          const blob = loadPageCoverLetter(field.id);
          if (
            blob?.dataBase64 &&
            attachResumeFile(row, blob.dataBase64, blob.filename ?? "cover letter.pdf")
          ) {
            filled.push(field.id);
          } else if (field.required) {
            missingRequired.push(field.id);
          }
        }
      } else if (field.type === "select") {
        const str = answerValue(field, profileDetail, answers);
        const rowType = controlType(row);
        let ok = false;
        if (str) {
          if (rowType === "combobox") ok = await fillCombobox(row, str);
          else if (rowType === "autocomplete") ok = await fillAutocomplete(row, str);
          else ok = fillSelect(row, str);
        }
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
      } else if (field.type === "radio") {
        const str = answerValue(field, profileDetail, answers);
        const rowType = controlType(row);
        const ok =
          str &&
          (rowType === "yesno" ? fillYesNo(row, str) : fillRadio(row, str));
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
      } else if (field.type === "checkbox") {
        const answer = fieldAnswer(field, profileDetail, answers);
        const ok = Array.isArray(answer)
          ? fillCheckboxGroup(row, answer)
          : typeof answer === "string" && answer && fillCheckbox(row, answer);
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
      } else if (field.type === "multiselect") {
        const answer = fieldAnswer(field, profileDetail, answers);
        const ok = answer && fillCheckboxGroup(row, answer);
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
      } else {
        // text / textarea / date / url / email / tel / number
        const value = answerValue(field, profileDetail, answers);
        if (value && fillTextInput(row, value)) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
      }
    } catch (e) {
      if (field.required) missingRequired.push(field.id);
      console.warn(`[ashby] fill failed for ${field.id}`, e);
    }

    if (field.type !== "file" || filled.includes(field.id)) {
      await sleep(FIELD_FILL_DELAY_MS);
    }
  }

  return { filled, missingRequired, valid: missingRequired.length === 0 };
}

/** Fill profile fields (name, email, phone, linkedin, location, resume, education). */
export async function fillProfileFields(root: Element, profile: BotProfileDetail): Promise<void> {
  const resume = loadPageResume();
  const applicationResume = loadPageApplicationResume();

  for (const row of fieldRows(root)) {
    const label = normalizedLabel(row);
    const path = fieldPath(row);

    // Consent / acknowledgment checkboxes — check without Q&A.
    if (isAutoCheckCheckbox(row)) {
      if (!rowIsFilled(row)) {
        const option = extractCheckboxOptions(row)[0] ?? "Yes";
        if (fillCheckbox(row, option)) {
          await sleep(FIELD_FILL_DELAY_MS);
        }
      }
      continue;
    }

    if (!isProfileFieldPath(path)) continue;

    const type = controlType(row);
    const isResume =
      type === "file" ||
      path === ASHBY_SYSTEM_FIELDS.resume ||
      label.toLowerCase().startsWith("resume");

    let didFill = false;

    if (isResume) {
      if (!rowIsFilled(row) && resume?.dataBase64) {
        attachResumeFile(row, resume.dataBase64, resume.filename ?? "resume.pdf");
        didFill = true;
      }
    } else if (type === "education" || path === ASHBY_SYSTEM_FIELDS.education) {
      if (!rowIsFilled(row)) {
        const edu = applicationResume ? primaryEducation(applicationResume) : null;
        if (await fillEducationHistory(row, edu)) {
          didFill = true;
        }
      }
    } else if (type === "autocomplete") {
      if (!rowIsFilled(row)) {
        const value = profileValueFor(path, label, profile);
        if (value) {
          await fillAutocomplete(row, value);
          didFill = true;
        }
      }
    } else if (type === "text" || type === "textarea") {
      if (!rowIsFilled(row)) {
        const value = profileValueFor(path, label, profile);
        if (value) {
          fillTextInput(row, value);
          didFill = true;
        }
      }
    }

    if (didFill) {
      await sleep(FIELD_FILL_DELAY_MS);
    }
  }
}

export function validateForm(fields: BotFormField[]): { valid: boolean; missing: string[] } {
  if (fields.length === 0) return { valid: false, missing: [] };

  const missing: string[] = [];
  for (const field of fields) {
    if (!field.required) continue;
    const row = findRow(field);
    if (!row || !rowIsFilled(row)) missing.push(field.id);
  }
  return { valid: missing.length === 0, missing };
}
