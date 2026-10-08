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
  isNumberField,
  resumeUploadComplete,
  resumeUploadPending,
  visibleFormFields,
} from "./dom";
import {
  isLocalQuestionLabel,
  isProfileAutocomplete,
  JOBVITE_RESUME_FIELD_ID,
  localAnswerForJobviteField,
} from "./profileMap";

function botFieldType(fieldRoot: Element): BotFormField["type"] {
  const kind = fieldKind(fieldRoot);
  if (kind === "select") return "select";
  if (kind === "textarea") return "textarea";
  if (kind === "radio") return "radio";
  if (kind === "checkbox") return "checkbox";
  if (isNumberField(fieldRoot)) return "number";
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

function fillLocalOrStored(fieldRoot: Element, value: string | string[]): boolean {
  const kind = fieldKind(fieldRoot);
  const scalar = String(Array.isArray(value) ? value[0] : value);
  if (kind === "select") return fillSelectField(fieldRoot, scalar);
  if (kind === "radio") return fillRadioField(fieldRoot, scalar);
  if (kind === "checkbox") return fillCheckboxField(fieldRoot, value);
  return fillTextField(fieldRoot, scalar);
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

    const kind = fieldKind(fieldRoot);
    if (kind === "static") continue;
    if (!fieldIsRequired(fieldRoot)) continue;

    const id = fieldId(fieldRoot);
    if (onlyInvalid && fieldIsFilled(fieldRoot)) continue;

    const label = fieldLabel(fieldRoot) || id;
    const autocomplete = fieldAutocomplete(fieldRoot);
    const local = isLocalQuestionLabel(label);
    const source: BotFormField["source"] =
      isProfileAutocomplete(autocomplete) || local ? "profile" : "question";

    fields.push({
      id,
      label,
      type: botFieldType(fieldRoot),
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
        const autocomplete = fieldAutocomplete(fieldRoot);
        if (isProfileAutocomplete(autocomplete)) {
          const ok = fillProfileField(fieldRoot, profileDetail);
          if (ok || fieldIsFilled(fieldRoot)) filled.push(field.id);
          else if (field.required) missingRequired.push(field.id);
          continue;
        }

        // Gender / race / veteran / disability embedded on personal-info step.
        const local = localAnswerForJobviteField(field);
        if (local != null && String(local).trim() !== "") {
          const ok = fillLocalOrStored(fieldRoot, local);
          if (ok || fieldIsFilled(fieldRoot)) filled.push(field.id);
          else if (field.required) missingRequired.push(field.id);
          continue;
        }

        if (field.required) missingRequired.push(field.id);
        continue;
      }

      const stored = findAnswerForField(field, answers);
      if (stored == null || String(stored).trim() === "") {
        if (field.required) missingRequired.push(field.id);
        continue;
      }

      const ok = fillLocalOrStored(fieldRoot, stored);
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
