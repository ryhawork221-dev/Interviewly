import {
  type BotFillResult,
  type BotFormField,
  type BotProfileDetail,
} from "../../types";
import { loadPageResume } from "../../pageSession";
import {
  attachResumeFile,
  checkboxGroupHasValue,
  controlType,
  extractCheckboxOptions,
  extractRadioOptions,
  extractSelectOptions,
  extractSkillOptions,
  fieldIsFilledById,
  fieldRows,
  fillCheckboxGroup,
  fillDateInput,
  fillProfileFields,
  fillRadio,
  fillSelect,
  fillSkillRadio,
  fillTextInput,
  fillTextInputById,
  findSkillById,
  getForm,
  isDesiredSalaryRow,
  isProfileRow,
  isRequiredRow,
  nativeInputHasValue,
  normalizedLabel,
  radioHasValue,
  requiredProfileFieldIds,
  resumeUploadComplete,
  rowFieldId,
  rowIsFilled,
  selectHasValue,
  skillHasValue,
  skillQuestions,
} from "./dom";
import {
  buildProfileFormValues,
  isProfileFieldId,
  profileLabelForId,
  TRINETHIRE_PROFILE_FIELDS,
} from "./profileMap";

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
      return "multiselect";
    case "date":
      return "date";
    default:
      return "text";
  }
}

function rowToField(row: Element): BotFormField | null {
  const label = normalizedLabel(row);
  if (!label || !isRequiredRow(row)) return null;

  const type = controlType(row);
  if (!type || type === "file") return null;

  const id = rowFieldId(row);
  if (!id) return null;

  const field: BotFormField = {
    id,
    label,
    type: fieldType(row),
    required: true,
    source: isProfileRow(row) ? "profile" : "question",
  };

  // Amount input sits next to a "per hour" checkbox. Ask for digits and fill the text box.
  if (isDesiredSalaryRow(row)) {
    field.type = "number";
    field.description =
      "Answer with a single annual salary as digits only, e.g. 150000. Do not include currency, commas, ranges, or N/A.";
  }

  return field;
}

function findRowByFieldId(id: string): Element | null {
  const form = getForm();
  if (!form) return null;

  for (const row of fieldRows(form)) {
    if (rowFieldId(row) === id) return row;
  }
  return null;
}

/** Extract ONLY required fields (+ resume always), classified as profile vs question. */
export async function extractForm(options: {
  loadSelectOptions?: boolean;
  onlyInvalid?: boolean;
} = {}): Promise<BotFormField[]> {
  const loadSelectOptions = options.loadSelectOptions !== false;
  const onlyInvalid = options.onlyInvalid === true;
  const form = getForm();
  if (!form) return [];

  const fields: BotFormField[] = [];

  // Resume always — regardless of required markup.
  const resumeField: BotFormField = {
    id: TRINETHIRE_PROFILE_FIELDS.resume,
    label: "Resume",
    type: "file",
    required: true,
    source: "profile",
  };
  if (!onlyInvalid || !resumeUploadComplete()) fields.push(resumeField);

  for (const id of requiredProfileFieldIds(form)) {
    if (onlyInvalid && fieldIsFilledById(id)) continue;
    fields.push({
      id,
      label: profileLabelForId(id),
      type: id === TRINETHIRE_PROFILE_FIELDS.email ? "email" : "text",
      required: true,
      source: "profile",
    });
  }

  // Skills self-assessment — server-required when present (no label.required).
  for (const skill of skillQuestions(form)) {
    if (onlyInvalid && skillHasValue(skill.element)) continue;
    const optionsList = loadSelectOptions ? extractSkillOptions(skill.element) : undefined;
    fields.push({
      id: skill.id,
      label: skill.label,
      type: "radio",
      required: true,
      source: "question",
      options: optionsList?.length ? optionsList : undefined,
    });
  }

  for (const row of fieldRows(form)) {
    const field = rowToField(row);
    if (!field) continue;
    // Profile rows already covered via requiredProfileFieldIds.
    if (field.source === "profile") continue;
    if (onlyInvalid && rowIsFilled(row)) continue;

    if (field.type === "select" && loadSelectOptions) {
      const optionsList = extractSelectOptions(row);
      field.options = optionsList.length > 0 ? optionsList : undefined;
    }
    if (field.type === "radio" && loadSelectOptions) {
      const optionsList = extractRadioOptions(row);
      field.options = optionsList.length > 0 ? optionsList : undefined;
    }
    if (field.type === "multiselect" && loadSelectOptions) {
      const optionsList = extractCheckboxOptions(row);
      field.options = optionsList.length > 0 ? optionsList : undefined;
    }

    fields.push(field);
  }

  return fields;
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
    try {
      if (field.id === TRINETHIRE_PROFILE_FIELDS.resume) {
        if (resumeUploadComplete()) {
          filled.push(field.id);
        } else {
          const resume = loadPageResume();
          if (
            resume?.dataBase64 &&
            attachResumeFile(resume.dataBase64, resume.filename ?? "resume.pdf")
          ) {
            filled.push(field.id);
          } else if (field.required) {
            missingRequired.push(field.id);
          }
        }
        continue;
      }

      if (field.source === "profile" && isProfileFieldId(field.id)) {
        const value = profileValues[field.id] ?? "";
        const ok = value && fillTextInputById(field.id, value);
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      const skill = findSkillById(field.id);
      if (skill) {
        const answer = answers[field.id] ?? "";
        const value = Array.isArray(answer) ? (answer[0] ?? "") : answer;
        const ok = Boolean(value) && fillSkillRadio(skill.element, String(value));
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      const row = findRowByFieldId(field.id);
      if (!row) {
        if (field.required) missingRequired.push(field.id);
        continue;
      }

      const answer = answers[field.id] ?? "";
      const value =
        field.type === "multiselect"
          ? Array.isArray(answer)
            ? answer
            : answer
              ? String(answer)
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean)
              : []
          : Array.isArray(answer)
            ? (answer[0] ?? "")
            : answer;

      let ok = false;
      switch (field.type) {
        case "select":
          ok = Boolean(value) && fillSelect(row, String(value));
          break;
        case "radio":
          ok = Boolean(value) && fillRadio(row, String(value));
          break;
        case "multiselect":
          ok = Boolean(value) && fillCheckboxGroup(row, value);
          break;
        case "date":
          ok = Boolean(value) && fillDateInput(row, String(value));
          break;
        case "textarea":
        case "text":
        case "email":
        case "tel":
        case "number":
          ok = Boolean(value) && fillTextInput(row, String(value));
          break;
        default:
          ok = Boolean(value) && fillTextInput(row, String(value));
      }

      if (ok) filled.push(field.id);
      else if (field.required) missingRequired.push(field.id);
    } catch (e) {
      if (field.required) missingRequired.push(field.id);
      console.warn(`[trinethire] fill failed for ${field.id}`, e);
    }
  }

  return { filled, missingRequired, valid: missingRequired.length === 0 };
}

export function validateForm(fields: BotFormField[]): { valid: boolean; missing: string[] } {
  if (fields.length === 0) return { valid: false, missing: [] };

  const missing: string[] = [];
  for (const field of fields) {
    if (!field.required) continue;

    if (field.id === TRINETHIRE_PROFILE_FIELDS.resume) {
      if (!resumeUploadComplete()) missing.push(field.id);
      continue;
    }

    if (field.source === "profile" && isProfileFieldId(field.id)) {
      if (!fieldIsFilledById(field.id)) missing.push(field.id);
      continue;
    }

    const skill = findSkillById(field.id);
    if (skill) {
      if (!skillHasValue(skill.element)) missing.push(field.id);
      continue;
    }

    const row = findRowByFieldId(field.id);
    if (!row) {
      missing.push(field.id);
      continue;
    }

    const type = controlType(row);
    let filled = false;
    switch (type) {
      case "select":
        filled = selectHasValue(row);
        break;
      case "radio":
        filled = radioHasValue(row);
        break;
      case "checkbox":
        filled = checkboxGroupHasValue(row);
        break;
      case "textarea":
      case "text":
      case "date":
        filled = nativeInputHasValue(row);
        break;
      default:
        filled = rowIsFilled(row);
    }
    if (!filled) missing.push(field.id);
  }

  return { valid: missing.length === 0, missing };
}
