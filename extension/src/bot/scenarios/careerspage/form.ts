import {
  type BotFillResult,
  type BotFormField,
  type BotProfileDetail,
} from "../../types";
import { loadPageResume } from "../../pageSession";
import {
  acceptTermsIfPresent,
  attachResumeFile,
  companionSubLabel,
  compoundSubFieldId,
  controlType,
  extractSelect2Options,
  extractSelectElementOptions,
  extractSelectOptions,
  extractMenuMultiOptions,
  fieldGroups,
  fillCheckboxGroup,
  fillRadio,
  fillSelect,
  fillSelect2,
  fillSelectElement,
  fillMenuMulti,
  fillTextInput,
  fillYesNoCheckbox,
  findCompanionSelect,
  getCompoundCompanionSelects,
  getForm,
  groupIsFilled,
  hasCompoundCompanions,
  isProfileGroup,
  nativeInputHasValue,
  normalizedLabel,
  parseCompoundSubFieldId,
  profileValueForGroup,
  resumeUploaded,
  selectElementHasValue,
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
    case "menu-multi":
      return "multiselect";
    case "checkbox-multi":
      return "multiselect";
    case "checkbox":
      return "checkbox";
    default:
      return "text";
  }
}

function primaryField(group: Element): BotFormField {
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

function companionFields(group: Element): BotFormField[] {
  const label = normalizedLabel(group);
  const source: BotFormField["source"] = isProfileGroup(group) ? "profile" : "question";
  return getCompoundCompanionSelects(group).map((select) => {
    const sub = companionSubLabel(select);
    const options = extractSelectElementOptions(select);
    return {
      id: compoundSubFieldId(label, select),
      label: `${label}: ${sub}`,
      type: "select" as const,
      required: true,
      source,
      options: options.length > 0 ? options : undefined,
    };
  });
}

/** Expand a form-group into primary + companion select fields (full options). */
function expandGroupFields(group: Element): BotFormField[] {
  const primary = primaryField(group);
  if (!hasCompoundCompanions(group)) return [primary];
  return [primary, ...companionFields(group)];
}

function groupsMatchingLabel(label: string): Element[] {
  const form = getForm();
  if (!form) return [];
  return fieldGroups(form).filter((group) => normalizedLabel(group) === label);
}

function groupsForField(field: BotFormField): Element[] {
  const compound = parseCompoundSubFieldId(field.id);
  return groupsMatchingLabel(compound?.groupLabel ?? field.label);
}

function fieldPartFilled(group: Element, field: BotFormField): boolean {
  const compound = parseCompoundSubFieldId(field.id);
  if (compound) {
    const select = findCompanionSelect(group, compound.subId);
    return select != null && selectElementHasValue(select);
  }
  if (hasCompoundCompanions(group)) {
    return nativeInputHasValue(group);
  }
  return groupIsFilled(group);
}

function allFieldPartsFilled(field: BotFormField): boolean {
  const groups = groupsForField(field);
  return groups.length > 0 && groups.every((group) => fieldPartFilled(group, field));
}

/** Extract ONLY required fields, classified as profile vs question.
 * Compound groups expand to primary + one select field per companion (with all options). */
export async function extractForm(options: {
  loadSelectOptions?: boolean;
  onlyInvalid?: boolean;
} = {}): Promise<BotFormField[]> {
  const loadSelectOptions = options.loadSelectOptions !== false;
  const onlyInvalid = options.onlyInvalid === true;
  const form = getForm();
  if (!form) return [];

  const fields: BotFormField[] = [];
  const seenIds = new Set<string>();

  for (const group of fieldGroups(form)) {
    const label = normalizedLabel(group);
    if (!label) continue;

    for (const field of expandGroupFields(group)) {
      if (seenIds.has(field.id)) continue;

      if (onlyInvalid && allFieldPartsFilled(field)) continue;

      seenIds.add(field.id);

      const type = controlType(group);
      if (!parseCompoundSubFieldId(field.id) && loadSelectOptions && type === "menu-multi") {
        const optionsList = await extractMenuMultiOptions(group);
        field.options = optionsList.length > 0 ? optionsList : undefined;
      } else if (
        !parseCompoundSubFieldId(field.id) &&
        loadSelectOptions &&
        (type === "select" ||
          type === "select2" ||
          type === "select2-multi" ||
          type === "radio" ||
          type === "checkbox-multi")
      ) {
        const optionsList =
          type === "select2" || type === "select2-multi"
            ? await extractSelect2Options(group)
            : extractSelectOptions(group);
        field.options = optionsList.length > 0 ? optionsList : undefined;
      }

      if (type === "checkbox" && !parseCompoundSubFieldId(field.id)) {
        field.options = ["Yes", "No"];
      }

      fields.push(field);
    }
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
  const compound = parseCompoundSubFieldId(field.id);
  if (compound) {
    const select = findCompanionSelect(group, compound.subId);
    if (!select) return false;
    const value = fieldValueString(field, group, profileDetail, answers);
    if (!value) return selectElementHasValue(select);
    return fillSelectElement(select, value);
  }

  if (field.type === "file") {
    if (resumeUploaded(group)) return true;
    if (field.source !== "profile") return false;
    const resume = loadPageResume();
    return Boolean(
      resume?.dataBase64 &&
        attachResumeFile(resume.dataBase64, resume.filename ?? "resume.pdf", group)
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

  if (type === "menu-multi") {
    const value = fieldValue(field, group, profileDetail, answers);
    return Boolean(value && (await fillMenuMulti(group, value)));
  }

  if (type === "select") {
    const value = fieldValueString(field, group, profileDetail, answers);
    return Boolean(value && (await fillSelect(group, value)));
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
    const groups = groupsForField(field);
    if (groups.length === 0) {
      if (field.required) missingRequired.push(field.id);
      continue;
    }

    try {
      let allOk = true;
      for (const group of groups) {
        if (fieldPartFilled(group, field)) continue;
        const ok = await fillOneGroup(group, field, profileDetail, answers);
        if (!ok) allOk = false;
      }

      if (allOk && allFieldPartsFilled(field)) filled.push(field.id);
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
    if (!allFieldPartsFilled(field)) missing.push(field.id);
  }

  if (!termsAccepted()) missing.push("terms_and_condition");

  return { valid: missing.length === 0, missing };
}
