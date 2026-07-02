import {
  type BotFillResult,
  type BotFormField,
  type BotProfileDetail,
} from "../../types";
import { loadPageResume } from "../../pageSession";
import {
  attachResumeFile,
  checkBox,
  checkboxChecked,
  extractReactSelectOptions,
  fileInputHasValue,
  fillNativeInput,
  fillReactSelect,
  getForm,
  isRequired,
  labelFor,
  nativeInputHasValue,
  reactSelectHasValue,
} from "./dom";
import { buildProfileFormValues, isProfileFieldId } from "./profileMap";

/** Extract ONLY required fields, classified as profile vs question. */
export async function extractForm(): Promise<BotFormField[]> {
  const form = getForm();
  if (!form) return [];
  const fields: BotFormField[] = [];

  form
    .querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input.input__single-line, textarea")
    .forEach((el) => {
      const id = el.id;
      if (!id || !isRequired(el, id)) return;
      const label = labelFor(id);
      const source = isProfileFieldId(id) ? "profile" : "question";
      fields.push({
        id,
        label,
        type: el instanceof HTMLTextAreaElement ? "textarea" : "text",
        required: true,
        source,
      });
    });

  const comboboxes = form.querySelectorAll<HTMLInputElement>("input[role='combobox']");
  for (const el of comboboxes) {
    const id = el.id;
    if (!id || !isRequired(el, id)) continue;
    const options = await extractReactSelectOptions(id);
    fields.push({
      id,
      label: labelFor(id),
      type: "select",
      required: true,
      source: isProfileFieldId(id) ? "profile" : "question",
      options: options.length > 0 ? options : undefined,
    });
  }

  form
    .querySelectorAll<HTMLInputElement>("input[type='checkbox'][required]:not([disabled])")
    .forEach((el) => {
      if (!el.id) return;
      fields.push({
        id: el.id,
        label: labelFor(el.id) || "Consent",
        type: "checkbox",
        required: true,
        source: "profile",
      });
    });

  const resume = form.querySelector<HTMLInputElement>("input#resume[type='file']");
  if (resume) {
    fields.push({ id: "resume", label: "Resume/CV", type: "file", required: true, source: "profile" });
  }

  return fields;
}

function fieldValue(
  field: BotFormField,
  profileValues: Record<string, string>,
  answers: Record<string, string | string[]>
): string {
  if (field.source === "profile") {
    return profileValues[field.id] ?? "";
  }
  const a = answers[field.id];
  return Array.isArray(a) ? a.join(", ") : (a ?? "");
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
    try {
      if (field.type === "checkbox") {
        if (checkBox(field.id)) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.type === "file") {
        const resume = loadPageResume();
        if (resume?.dataBase64 && attachResumeFile(resume.dataBase64, resume.filename ?? "resume.pdf")) {
          filled.push(field.id);
        } else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.type === "select") {
        const str = fieldValue(field, profileValues, answers);
        if (str && (await fillReactSelect(field.id, str))) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      const value = fieldValue(field, profileValues, answers);
      if (value && fillNativeInput(field.id, value)) filled.push(field.id);
      else if (field.required) missingRequired.push(field.id);
    } catch (e) {
      if (field.required) missingRequired.push(field.id);
      console.warn(`[greenhouse] fill failed for ${field.id}`, e);
    }
  }

  return { filled, missingRequired, valid: missingRequired.length === 0 };
}

/** True when the field currently holds a value in the DOM (read-only check). */
function isFieldFilled(field: BotFormField): boolean {
  switch (field.type) {
    case "checkbox":
      return checkboxChecked(field.id);
    case "file":
      return fileInputHasValue(field.id);
    case "select":
    case "multiselect":
      return reactSelectHasValue(field.id);
    default:
      return nativeInputHasValue(field.id);
  }
}

/**
 * Validate the current form state: every required field must already hold a
 * value. This inspects the DOM only — it never fills anything.
 */
export function validateForm(fields: BotFormField[]): { valid: boolean; missing: string[] } {
  if (fields.length === 0) {
    return { valid: false, missing: [] };
  }
  const missing: string[] = [];
  for (const field of fields) {
    if (!field.required) continue;
    if (!isFieldFilled(field)) missing.push(field.id);
  }
  return { valid: missing.length === 0, missing };
}
