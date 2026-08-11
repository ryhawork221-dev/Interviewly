import {
  type BotFillResult,
  type BotFormField,
  type BotProfileDetail,
} from "../../types";
import {
  loadPageApplicationResume,
  loadPageCoverLetter,
  loadPageResume,
} from "../../pageSession";
import {
  attachCoverLetterFile,
  attachResumeFile,
  checkBox,
  checkCheckboxGroup,
  checkCurrentRole,
  checkboxChecked,
  coverLetterFieldInForm,
  extractReactSelectOptions,
  fileInputHasValue,
  fillNativeInput,
  fillReactSelectField,
  getForm,
  isRequired,
  isSearchableReactSelect,
  labelFor,
  nativeInputHasValue,
  reactSelectHasValue,
  questionFileFieldsInForm,
  resumeFieldInForm,
} from "./dom";
import {
  buildProfileFormValues,
  buildResumeFormValues,
  DEFAULT_EDUCATION_MONTH,
  employmentIndex,
  isEducationMonthFieldId,
  isEmploymentEndDateFieldId,
  isProfileFieldId,
} from "./profileMap";

const GREENHOUSE_COVER_LETTER_FIELD = "cover_letter";

function isResumeFileField(field: BotFormField): boolean {
  if (field.type !== "file") return false;
  if (field.id === "resume") return true;
  if (field.id === GREENHOUSE_COVER_LETTER_FIELD) return false;
  return /\bresume\b|\bcv\b/i.test(field.label);
}

const COVER_LETTER_FILE_DESCRIPTION =
  "Provide the full cover letter body as plain text (paragraphs separated by blank lines). It will be converted to PDF and uploaded.";

const DOCUMENT_FILE_DESCRIPTION =
  "Provide the full document body as plain text (paragraphs separated by blank lines). It will be converted to PDF and uploaded.";

function checkboxGroupLabel(fieldset: HTMLFieldSetElement): string {
  const text = fieldset.querySelector("legend")?.textContent ?? "";
  return text.replace(/\*/g, "").trim();
}

function checkboxOptionLabel(input: HTMLInputElement): string {
  const text = input.closest(".checkbox__wrapper")?.querySelector("label")?.textContent ?? "";
  return text.trim();
}

function groupedCheckboxFieldset(input: HTMLInputElement): HTMLFieldSetElement | null {
  const fieldset = input.closest("fieldset.checkbox");
  if (!(fieldset instanceof HTMLFieldSetElement)) return null;
  const options = fieldset.querySelectorAll<HTMLInputElement>("input[type='checkbox']:not([disabled])");
  return fieldset.id && options.length > 1 ? fieldset : null;
}

/** End-date employment fields are satisfied when "Current role" is checked. */
function employmentEndDateSatisfied(id: string): boolean {
  if (!isEmploymentEndDateFieldId(id)) return false;
  const index = employmentIndex(id);
  return index != null && checkboxChecked(`current-role-${index}`);
}

/** True when either employment end-date control for this entry is required. */
function employmentEndDateRequired(index: number): boolean {
  for (const id of [`end-date-month-${index}`, `end-date-year-${index}`]) {
    const el = document.getElementById(id);
    if (el && isRequired(el, id)) return true;
  }
  return false;
}

function controlDisabled(id: string): boolean {
  const el = document.getElementById(id);
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    return el.disabled;
  }
  const shell = el?.closest(".select-shell") ?? el?.closest(".select");
  const input = shell?.querySelector<HTMLInputElement>("input[role='combobox']");
  return Boolean(input?.disabled);
}

/** True when the field currently holds a value in the DOM (read-only check). */
export function isFieldFilled(field: BotFormField): boolean {
  if (employmentEndDateSatisfied(field.id) || controlDisabled(field.id)) return true;

  switch (field.type) {
    case "checkbox":
      return checkboxChecked(field.id);
    case "file":
      return fileInputHasValue(field.id);
    case "select":
      return reactSelectHasValue(field.id);
    case "multiselect":
      return checkboxChecked(field.id);
    default:
      return nativeInputHasValue(field.id);
  }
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

  form
    .querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input.input__single-line, textarea")
    .forEach((el) => {
      const id = el.id;
      if (!id || el.disabled || !isRequired(el, id)) return;
      if (onlyInvalid && (nativeInputHasValue(id) || employmentEndDateSatisfied(id))) return;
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
    if (!id || el.disabled || !isRequired(el, id)) continue;
    if (onlyInvalid && (reactSelectHasValue(id) || employmentEndDateSatisfied(id))) continue;
    let selectOptions: string[] | undefined;
    if (loadSelectOptions && !isSearchableReactSelect(id)) {
      const options = await extractReactSelectOptions(id);
      selectOptions = options.length > 0 ? options : undefined;
    }
    fields.push({
      id,
      label: labelFor(id),
      type: "select",
      required: true,
      source: isProfileFieldId(id) ? "profile" : "question",
      options: selectOptions,
    });
  }

  form.querySelectorAll<HTMLFieldSetElement>("fieldset.checkbox[aria-required='true']").forEach((fieldset) => {
    const id = fieldset.id;
    if (!id) return;
    if (onlyInvalid && checkboxChecked(id)) return;

    const inputs = Array.from(
      fieldset.querySelectorAll<HTMLInputElement>("input[type='checkbox']:not([disabled])")
    );
    if (inputs.length <= 1) return;

    const options = inputs.map(checkboxOptionLabel).filter(Boolean);
    fields.push({
      id,
      label: checkboxGroupLabel(fieldset) || inputs[0]?.getAttribute("description") || "Checkbox question",
      type: "multiselect",
      required: true,
      source: isProfileFieldId(id) ? "profile" : "question",
      options: options.length > 0 ? options : undefined,
    });
  });

  form
    .querySelectorAll<HTMLInputElement>("input[type='checkbox'][required]:not([disabled])")
    .forEach((el) => {
      if (groupedCheckboxFieldset(el)) return;
      if (!el.id) return;
      if (onlyInvalid && checkboxChecked(el.id)) return;
      fields.push({
        id: el.id,
        label: labelFor(el.id) || "Consent",
        type: "checkbox",
        required: true,
        source: "profile",
      });
    });

  if (resumeFieldInForm(form)) {
    if (!onlyInvalid || !fileInputHasValue("resume")) {
      fields.push({ id: "resume", label: "Resume/CV", type: "file", required: true, source: "profile" });
    }
  }

  for (const fileField of questionFileFieldsInForm(form)) {
    if (onlyInvalid && fileInputHasValue(fileField.id)) continue;
    const resumeLike = /\bresume\b|\bcv\b/i.test(fileField.label);
    fields.push({
      id: fileField.id,
      label: fileField.label,
      type: "file",
      required: true,
      source: resumeLike ? "profile" : "question",
      description: resumeLike ? undefined : DOCUMENT_FILE_DESCRIPTION,
    });
  }

  if (coverLetterFieldInForm(form)) {
    if (!onlyInvalid || !fileInputHasValue(GREENHOUSE_COVER_LETTER_FIELD)) {
      fields.push({
        id: GREENHOUSE_COVER_LETTER_FIELD,
        label: "Cover Letter",
        type: "file",
        required: true,
        source: "question",
        description: COVER_LETTER_FILE_DESCRIPTION,
      });
    }
  }

  return fields;
}

function fieldValue(
  field: BotFormField,
  profileValues: Record<string, string>,
  answers: Record<string, string | string[]>
): string {
  if (field.source === "profile") {
    const fromProfile = profileValues[field.id] ?? "";
    if (fromProfile) return fromProfile;
    // Resume often omits month; Greenhouse education month selects are still required.
    if (isEducationMonthFieldId(field.id)) return DEFAULT_EDUCATION_MONTH;
    return "";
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
  const profileValues = {
    ...buildProfileFormValues(profileDetail),
    ...buildResumeFormValues(loadPageApplicationResume() ?? {}),
  };

  // Only check "Current role" when end dates are required (satisfies / disables them).
  for (const [id, value] of Object.entries(profileValues)) {
    if (!value || !id.startsWith("current-role-")) continue;
    const index = employmentIndex(id);
    if (index == null || !employmentEndDateRequired(index)) continue;
    checkCurrentRole(index);
  }

  for (const field of fields) {
    try {
      if (employmentEndDateSatisfied(field.id) || controlDisabled(field.id)) {
        filled.push(field.id);
        continue;
      }

      if (field.type === "checkbox") {
        if (checkBox(field.id)) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.type === "multiselect") {
        const answer = field.source === "profile" ? profileValues[field.id] : answers[field.id];
        if (answer && checkCheckboxGroup(field.id, answer)) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.type === "file") {
        if (fileInputHasValue(field.id)) {
          filled.push(field.id);
          continue;
        }

        if (isResumeFileField(field)) {
          const resume = loadPageResume();
          if (
            resume?.dataBase64 &&
            attachResumeFile(resume.dataBase64, resume.filename ?? "resume.pdf", field.id)
          ) {
            filled.push(field.id);
          } else if (field.required) {
            missingRequired.push(field.id);
          }
          continue;
        }

        // Cover letter + other document uploads (e.g. transcripts): ChatGPT text → PDF blob.
        const blob = loadPageCoverLetter(field.id);
        const filename = blob?.filename ?? (field.id === GREENHOUSE_COVER_LETTER_FIELD
          ? "cover letter.pdf"
          : "document.pdf");
        const attached =
          blob?.dataBase64 &&
          (field.id === GREENHOUSE_COVER_LETTER_FIELD
            ? attachCoverLetterFile(blob.dataBase64, filename)
            : attachResumeFile(blob.dataBase64, filename, field.id));
        if (attached) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.type === "select") {
        const str = fieldValue(field, profileValues, answers);
        const ok = str && (await fillReactSelectField(field.id, str));
        if (ok) filled.push(field.id);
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
