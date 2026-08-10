import {
  type BotFillResult,
  type BotFormField,
  type BotProfileDetail,
} from "../../types";
import { loadPageResume } from "../../pageSession";
import {
  attachResumeFile,
  extractFieldRefs,
  extractRadioOptions,
  extractSelectOptionsByName,
  fieldRefIsFilled,
  fieldSource,
  fillCheckbox,
  fillRadioGroup,
  fillSelectByName,
  getForm,
  resumeUploaded,
  setNativeValue,
  typingText,
  type BambooFieldRef,
} from "./dom";
import { buildProfileFormValues } from "./profileMap";

function fieldType(ref: BambooFieldRef): BotFormField["type"] {
  switch (ref.kind) {
    case "textarea":
      return "textarea";
    case "select":
      return "select";
    case "radio":
      return "radio";
    case "checkbox":
      return "checkbox";
    case "file":
      return "file";
    case "date":
      return "date";
    default:
      return "text";
  }
}

function dateFormatDescription(placeholder?: string): string | undefined {
  if (!placeholder?.trim()) {
    return "Answer must be a valid date. Never use N/A or placeholders.";
  }
  return `Answer must be a date in exactly this format: ${placeholder.trim()} (match the field placeholder). Example for "dd mon yyyy": 14 Jul 2026. Never use N/A or other formats.`;
}

function refToField(ref: BambooFieldRef): BotFormField {
  const descriptionParts: string[] = [];
  if (ref.kind === "date") {
    const dateDesc = dateFormatDescription(ref.placeholder);
    if (dateDesc) descriptionParts.push(dateDesc);
  }
  if (ref.description) descriptionParts.push(ref.description);

  return {
    id: ref.id,
    label: ref.label,
    type: fieldType(ref),
    required: true,
    source: fieldSource(ref),
    description: descriptionParts.length > 0 ? descriptionParts.join(" ") : undefined,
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

  const refs = extractFieldRefs(form);
  const fields: BotFormField[] = [];

  for (const ref of refs) {
    if (onlyInvalid && fieldRefIsFilled(ref)) continue;

    const field = refToField(ref);

    if (field.type === "select" && loadSelectOptions && ref.name) {
      const optionsList = await extractSelectOptionsByName(ref.name);
      field.options = optionsList.length > 0 ? optionsList : undefined;
    }

    if (field.type === "radio") {
      const optionsList = extractRadioOptions(ref.element as HTMLFieldSetElement);
      field.options = optionsList.length > 0 ? optionsList : undefined;
    }

    fields.push(field);
  }

  return fields;
}

function fieldValue(
  field: BotFormField,
  ref: BambooFieldRef,
  profileValues: Record<string, string>,
  answers: Record<string, string | string[]>
): string | string[] {
  if (field.source === "profile") {
    if (!ref.name) return "";
    return profileValues[ref.name] ?? "";
  }
  return answers[field.id] ?? "";
}

function fieldValueString(
  field: BotFormField,
  ref: BambooFieldRef,
  profileValues: Record<string, string>,
  answers: Record<string, string | string[]>
): string {
  const value = fieldValue(field, ref, profileValues, answers);
  return Array.isArray(value) ? value.join(", ") : value;
}

function findRef(field: BotFormField): BambooFieldRef | null {
  const form = getForm();
  if (!form) return null;
  return (
    extractFieldRefs(form).find((ref) => ref.id === field.id || ref.label === field.label) ?? null
  );
}

function fillTextRef(ref: BambooFieldRef, value: string): boolean {
  const el = ref.element;
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    if (textControlHasValue(el)) return true;
    setNativeValue(el, value);
    return textControlHasValue(el);
  }
  return false;
}

async function fillDateRef(ref: BambooFieldRef, value: string): Promise<boolean> {
  const el = ref.element;
  if (!(el instanceof HTMLInputElement)) return false;
  if (textControlHasValue(el)) return true;
  await typingText(el, value.trim());
  return textControlHasValue(el);
}

function textControlHasValue(el: HTMLInputElement | HTMLTextAreaElement): boolean {
  return (el.value ?? "").trim().length > 0;
}

export async function fillForm(
  answers: Record<string, string | string[]>,
  profileDetail: BotProfileDetail,
  fields: BotFormField[]
): Promise<BotFillResult> {
  const filled: string[] = [];
  const missingRequired: string[] = [];
  const profileValues = buildProfileFormValues(profileDetail);
  const form = getForm();

  for (const field of fields) {
    const ref = findRef(field);
    if (!ref) {
      if (field.required) missingRequired.push(field.id);
      continue;
    }

    try {
      if (field.type === "file") {
        if (form && resumeUploaded(form)) {
          filled.push(field.id);
          continue;
        }
        const resume = loadPageResume();
        if (resume?.dataBase64 && attachResumeFile(resume.dataBase64, resume.filename ?? "resume.pdf")) {
          filled.push(field.id);
        } else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.type === "checkbox") {
        const el = ref.element;
        const ok = el instanceof HTMLInputElement && fillCheckbox(el);
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.type === "select") {
        const value = fieldValueString(field, ref, profileValues, answers);
        const ok = value && ref.name ? await fillSelectByName(ref.name, value) : false;
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.type === "radio") {
        const value = fieldValueString(field, ref, profileValues, answers);
        const ok = value && fillRadioGroup(ref.element as HTMLFieldSetElement, value);
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.type === "date") {
        const value = fieldValueString(field, ref, profileValues, answers);
        const ok = value && (await fillDateRef(ref, value));
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      const value = fieldValueString(field, ref, profileValues, answers);
      if (value && fillTextRef(ref, value)) filled.push(field.id);
      else if (field.required) missingRequired.push(field.id);
    } catch (e) {
      if (field.required) missingRequired.push(field.id);
      console.warn(`[bamboohr] fill failed for ${field.id}`, e);
    }
  }

  return { filled, missingRequired, valid: missingRequired.length === 0 };
}

export function validateForm(fields: BotFormField[]): { valid: boolean; missing: string[] } {
  if (fields.length === 0) return { valid: false, missing: [] };

  const missing: string[] = [];
  for (const field of fields) {
    if (!field.required) continue;
    const ref = findRef(field);
    if (!ref || !fieldRefIsFilled(ref)) missing.push(field.id);
  }

  return { valid: missing.length === 0, missing };
}
