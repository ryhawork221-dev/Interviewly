import { findAnswerForField } from "../../answers";
import { loadPageResume } from "../../pageSession";
import type { BotFillResult, BotFormField, BotProfileDetail } from "../../types";
import {
  attachResumeFile,
  extractCheckboxOptions,
  extractRadioOptions,
  extractSelectOptions,
  fieldAutocomplete,
  fieldId,
  fieldIsFilled,
  fieldIsRequired,
  fieldKind,
  fieldLabel,
  fillCheckboxField,
  fillProfileField,
  fillRadioField,
  fillSelectField,
  fillTextField,
  findFieldById,
  hasResumeSection,
  resumeUploadComplete,
  resumeUploadPending,
  visibleFormFields,
} from "./dom";
import { isProfileAutocomplete, JOBVITE_RESUME_FIELD_ID } from "./profileMap";

function botFieldType(kind: ReturnType<typeof fieldKind>): BotFormField["type"] {
  if (kind === "select") return "select";
  if (kind === "textarea") return "textarea";
  if (kind === "radio") return "radio";
  if (kind === "checkbox") return "checkbox";
  return "text";
}

function fieldOptions(
  fieldRoot: Element,
  kind: ReturnType<typeof fieldKind>,
  loadSelectOptions: boolean
): string[] | undefined {
  if (!loadSelectOptions) return undefined;
  if (kind === "select") return extractSelectOptions(fieldRoot);
  if (kind === "radio") return extractRadioOptions(fieldRoot);
  if (kind === "checkbox") return extractCheckboxOptions(fieldRoot);
  return undefined;
}

/** Extract required personal-info fields (step 1). Resume included when present. */
export function extractForm(options: {
  onlyInvalid?: boolean;
  loadSelectOptions?: boolean;
} = {}): BotFormField[] {
  const onlyInvalid = options.onlyInvalid === true;
  const loadSelectOptions = options.loadSelectOptions !== false;
  const fields: BotFormField[] = [];

  if (hasResumeSection()) {
    if (!onlyInvalid || (!resumeUploadComplete() && !resumeUploadPending())) {
      fields.push({
        id: JOBVITE_RESUME_FIELD_ID,
        label: "Resume",
        type: "file",
        required: true,
        source: "profile",
      });
    }
  }

  for (const fieldRoot of visibleFormFields()) {
    // Skip EEO / prescreen fields that can appear in DOM during transitions.
    if (fieldRoot.closest(".jv-prescreen-element")) continue;
    const label = fieldLabel(fieldRoot).toLowerCase();
    if (/^gender\b|^ethnicity\b|^race\b|veteran/.test(label)) continue;

    const kind = fieldKind(fieldRoot);
    if (kind === "static") continue;
    if (!fieldIsRequired(fieldRoot)) continue;

    const id = fieldId(fieldRoot);
    if (onlyInvalid && fieldIsFilled(fieldRoot)) continue;

    const autocomplete = fieldAutocomplete(fieldRoot);
    const source: BotFormField["source"] = isProfileAutocomplete(autocomplete)
      ? "profile"
      : "question";

    fields.push({
      id,
      label: fieldLabel(fieldRoot) || id,
      type: botFieldType(kind),
      required: true,
      source,
      options: fieldOptions(fieldRoot, kind, loadSelectOptions),
    });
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

  for (const field of fields) {
    try {
      if (field.id === JOBVITE_RESUME_FIELD_ID) {
        if (resumeUploadComplete()) {
          filled.push(field.id);
        } else if (!resumeUploadPending()) {
          const resume = loadPageResume();
          if (
            resume?.dataBase64 &&
            (await attachResumeFile(resume.dataBase64, resume.filename ?? "resume.pdf"))
          ) {
            filled.push(field.id);
          } else if (field.required) {
            missingRequired.push(field.id);
          }
        }
        continue;
      }

      const fieldRoot = findFieldById(field.id);
      if (!fieldRoot) {
        if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.source === "profile") {
        const ok = fillProfileField(fieldRoot, profileDetail);
        if (ok || fieldIsFilled(fieldRoot)) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      const stored = findAnswerForField(field, answers);
      if (stored == null || String(stored).trim() === "") {
        if (field.required) missingRequired.push(field.id);
        continue;
      }

      const kind = fieldKind(fieldRoot);
      let ok = false;
      if (kind === "select") {
        ok = fillSelectField(fieldRoot, String(Array.isArray(stored) ? stored[0] : stored));
      } else if (kind === "radio") {
        ok = fillRadioField(fieldRoot, String(Array.isArray(stored) ? stored[0] : stored));
      } else if (kind === "checkbox") {
        ok = fillCheckboxField(fieldRoot, stored);
      } else {
        ok = fillTextField(fieldRoot, String(Array.isArray(stored) ? stored[0] : stored));
      }

      if (ok || fieldIsFilled(fieldRoot)) filled.push(field.id);
      else if (field.required) missingRequired.push(field.id);
    } catch (e) {
      if (field.required) missingRequired.push(field.id);
      console.warn(`[jobvite] fill failed for ${field.id}`, e);
    }
  }

  return { filled, missingRequired, valid: missingRequired.length === 0 };
}

export function validateForm(fields: BotFormField[]): { valid: boolean; missing: string[] } {
  if (fields.length === 0) return { valid: false, missing: [] };

  const missing: string[] = [];
  for (const field of fields) {
    if (!field.required) continue;

    if (field.id === JOBVITE_RESUME_FIELD_ID) {
      if (!resumeUploadComplete()) missing.push(field.id);
      continue;
    }

    const fieldRoot = findFieldById(field.id);
    if (!fieldRoot || !fieldIsFilled(fieldRoot)) missing.push(field.id);
  }

  return { valid: missing.length === 0, missing };
}
