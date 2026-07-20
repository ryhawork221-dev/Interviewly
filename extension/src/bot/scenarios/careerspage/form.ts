import {
  type BotFillResult,
  type BotFormField,
  type BotProfileDetail,
} from "../../types";
import { loadPageResume } from "../../pageSession";
import {
  acceptTermsIfPresent,
  attachResumeFile,
  controlType,
  extractSelect2Options,
  extractSelectOptions,
  fieldGroups,
  fillCheckboxGroup,
  fillRadio,
  fillSelect,
  fillSelect2,
  fillTextInput,
  fillYesNoCheckbox,
  getForm,
  groupIsFilled,
  isProfileGroup,
  normalizedLabel,
  profileValueForGroup,
  resumeUploaded,
  termsAccepted,
} from "./dom";

function fieldType(group: Element): BotFormField["type"] {
  const type = controlType(group);
  switch (type) {
    case "textarea":
      return "textarea";
    case "number":
      return "number";
    case "file":
      return "file";
    case "radio":
      return "radio";
    case "select":
    case "select2":
      return "select";
    case "select2-multi":
      return "multiselect";
    case "checkbox-multi":
      return "multiselect";
    case "checkbox":
      return "checkbox";
    default:
      return "text";
  }
}

function groupToField(group: Element): BotFormField {
  const label = normalizedLabel(group);
  const type = fieldType(group);
  return {
    id: label,
    label,
    type,
    required: true,
    source: isProfileGroup(group) ? "profile" : "question",
    options: type === "checkbox" ? ["Yes", "No"] : undefined,
  };
}

function groupsMatchingLabel(label: string): Element[] {
  const form = getForm();
  if (!form) return [];
  return fieldGroups(form).filter((group) => normalizedLabel(group) === label);
}

function allGroupsFilled(groups: Element[]): boolean {
  return groups.length > 0 && groups.every((group) => groupIsFilled(group));
}

/** Extract ONLY required fields, classified as profile vs question.
 * Duplicate labels collapse to one Q&A field; fill/validate apply to every match. */
export async function extractForm(options: {
  loadSelectOptions?: boolean;
  onlyInvalid?: boolean;
} = {}): Promise<BotFormField[]> {
  const loadSelectOptions = options.loadSelectOptions !== false;
  const onlyInvalid = options.onlyInvalid === true;
  const form = getForm();
  if (!form) return [];

  const fields: BotFormField[] = [];
  const seenLabels = new Set<string>();

  for (const group of fieldGroups(form)) {
    const label = normalizedLabel(group);
    if (!label || seenLabels.has(label)) continue;

    const matches = groupsMatchingLabel(label);
    if (onlyInvalid && allGroupsFilled(matches)) continue;

    seenLabels.add(label);
    const field = groupToField(group);
    const type = controlType(group);

    if (loadSelectOptions && (type === "select" || type === "select2" || type === "select2-multi" || type === "radio" || type === "checkbox-multi")) {
      const optionsList =
        type === "select2" || type === "select2-multi"
          ? await extractSelect2Options(group)
          : extractSelectOptions(group);
      field.options = optionsList.length > 0 ? optionsList : undefined;
    }

    if (type === "checkbox") {
      field.options = ["Yes", "No"];
    }

    fields.push(field);
  }

  return fields;
}

function fieldValue(
  field: BotFormField,
  group: Element,
  profile: BotProfileDetail,
  answers: Record<string, string | string[]>
): string | string[] {
  if (field.source === "profile") return profileValueForGroup(group, profile);
  return answers[field.id] ?? "";
}

function fieldValueString(
  field: BotFormField,
  group: Element,
  profile: BotProfileDetail,
  answers: Record<string, string | string[]>
): string {
  const value = fieldValue(field, group, profile, answers);
  return Array.isArray(value) ? value.join(", ") : value;
}

async function fillOneGroup(
  group: Element,
  field: BotFormField,
  profileDetail: BotProfileDetail,
  answers: Record<string, string | string[]>
): Promise<boolean> {
  if (field.type === "file") {
    if (resumeUploaded(group)) return true;
    const resume = loadPageResume();
    return Boolean(
      resume?.dataBase64 && attachResumeFile(resume.dataBase64, resume.filename ?? "resume.pdf")
    );
  }

  const type = controlType(group);
  if (type === "checkbox") {
    const value = fieldValueString(field, group, profileDetail, answers);
    return Boolean(value && fillYesNoCheckbox(group, value));
  }

  if (type === "radio") {
    const value = fieldValueString(field, group, profileDetail, answers);
    return Boolean(value && fillRadio(group, value));
  }

  if (type === "checkbox-multi") {
    const value = fieldValue(field, group, profileDetail, answers);
    return Boolean(value && fillCheckboxGroup(group, value));
  }

  if (type === "select2" || type === "select2-multi") {
    const value = fieldValue(field, group, profileDetail, answers);
    return Boolean(value && (await fillSelect2(group, value)));
  }

  if (type === "select") {
    const value = fieldValueString(field, group, profileDetail, answers);
    return Boolean(value && fillSelect(group, value));
  }

  const value = fieldValueString(field, group, profileDetail, answers);
  return Boolean(value && fillTextInput(group, value));
}

export async function fillForm(
  answers: Record<string, string | string[]>,
  profileDetail: BotProfileDetail,
  fields: BotFormField[]
): Promise<BotFillResult> {
  const filled: string[] = [];
  const missingRequired: string[] = [];

  for (const field of fields) {
    const groups = groupsMatchingLabel(field.label);
    if (groups.length === 0) {
      if (field.required) missingRequired.push(field.id);
      continue;
    }

    try {
      let allOk = true;
      for (const group of groups) {
        if (groupIsFilled(group)) continue;
        const ok = await fillOneGroup(group, field, profileDetail, answers);
        if (!ok) allOk = false;
      }

      if (allOk && allGroupsFilled(groups)) filled.push(field.id);
      else if (field.required) missingRequired.push(field.id);
    } catch (e) {
      if (field.required) missingRequired.push(field.id);
      console.warn(`[careerspage] fill failed for ${field.id}`, e);
    }
  }

  acceptTermsIfPresent();

  return { filled, missingRequired, valid: missingRequired.length === 0 };
}

export function validateForm(fields: BotFormField[]): { valid: boolean; missing: string[] } {
  if (fields.length === 0) return { valid: false, missing: [] };

  const missing: string[] = [];
  for (const field of fields) {
    if (!field.required) continue;
    const groups = groupsMatchingLabel(field.label);
    if (!allGroupsFilled(groups)) missing.push(field.id);
  }

  if (!termsAccepted()) missing.push("terms_and_condition");

  return { valid: missing.length === 0, missing };
}
