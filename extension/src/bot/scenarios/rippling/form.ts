import { findAnswerForField } from "../../answers";
import {
  type BotFillResult,
  type BotFormField,
  type BotProfileDetail,
} from "../../types";
import {
  type CustomQuestion,
  attachCoverLetterFile,
  coverLetterUploadComplete,
  customQuestionHasValue,
  customQuestionOptions,
  customQuestions,
  checkboxGroupOptions,
  fieldIdForInput,
  fieldIsFilled,
  fillCustomQuestion,
  fillLocation,
  fillSmsOptInNo,
  fillTextInputByDataInput,
  getForm,
  isCoverLetterRequired,
  isResumeRequired,
  isSmsOptInRequired,
  questionLabelForInput,
  radioGroupOptions,
  requiredInputs,
  resumeUploadComplete,
  smsOptInHasValue,
} from "./dom";
import {
  buildProfileValuesByDataInput,
  isProfileDataInput,
  RIPPLING_COVER_LETTER_FIELD,
  RIPPLING_PROFILE_FIELDS,
} from "./profileMap";
import { loadPageCoverLetter } from "../../pageSession";

const DATE_FORMAT_DESCRIPTION =
  'Answer must be a calendar date in exactly this format: mm/dd/yyyy (e.g. 07/01/2024). Never use N/A or other non-date text.';

function fieldType(input: HTMLInputElement): BotFormField["type"] {
  if (input.getAttribute("data-testid") === "input-resume") return "file";
  if (input.getAttribute("data-testid") === "input-cover_letter") return "file";
  if (input.closest('[data-testid="location"]')) return "select";
  return "text";
}

function fieldSource(input: HTMLInputElement, id: string): BotFormField["source"] {
  if (id === RIPPLING_PROFILE_FIELDS.resume) return "profile";
  if (id === RIPPLING_PROFILE_FIELDS.sms_opt_in) return "profile";
  if (id === RIPPLING_PROFILE_FIELDS.location) return "profile";
  const dataInput = input.getAttribute("data-input") ?? "";
  if (isProfileDataInput(dataInput)) return "profile";
  return "question";
}

function inputToField(input: HTMLInputElement): BotFormField {
  const id = fieldIdForInput(input);
  const label =
    id === RIPPLING_PROFILE_FIELDS.resume
      ? "Résumé"
      : id === RIPPLING_COVER_LETTER_FIELD
        ? "Cover letter"
        : id === RIPPLING_PROFILE_FIELDS.sms_opt_in
          ? "SMS opt-in"
          : questionLabelForInput(input) || id;

  return {
    id,
    label,
    type: fieldType(input),
    required: true,
    source: fieldSource(input, id),
  };
}

function findCustomQuestionById(id: string): CustomQuestion | null {
  const form = getForm();
  if (!form) return null;
  return customQuestions(form).find((q) => q.id === id) ?? null;
}

function fieldIsFilledForId(id: string): boolean {
  if (id === RIPPLING_PROFILE_FIELDS.resume) return resumeUploadComplete();
  if (id === RIPPLING_COVER_LETTER_FIELD) return coverLetterUploadComplete();
  if (id === RIPPLING_PROFILE_FIELDS.sms_opt_in) return smsOptInHasValue();

  const form = getForm();
  if (!form) return false;

  for (const input of requiredInputs(form)) {
    if (fieldIdForInput(input) === id) return fieldIsFilled(input);
  }

  const question = findCustomQuestionById(id);
  if (question) return customQuestionHasValue(question);

  return false;
}

function findInputByFieldId(id: string): HTMLInputElement | null {
  if (id === RIPPLING_PROFILE_FIELDS.resume) {
    return document.querySelector<HTMLInputElement>('input[data-testid="input-resume"]');
  }
  if (id === RIPPLING_COVER_LETTER_FIELD) {
    return document.querySelector<HTMLInputElement>('input[data-testid="input-cover_letter"]');
  }

  const form = getForm();
  if (!form) return null;

  for (const input of requiredInputs(form)) {
    if (fieldIdForInput(input) === id) return input;
  }
  return null;
}

function customQuestionFieldType(question: CustomQuestion): BotFormField["type"] {
  switch (question.control) {
    case "radio":
      return "radio";
    case "checkbox": {
      const options = checkboxGroupOptions(question.element);
      return options.length > 2 ? "multiselect" : "radio";
    }
    case "textarea":
      return "textarea";
    case "date":
      return "date";
    default:
      return "select";
  }
}

function customQuestionFieldOptions(question: CustomQuestion): string[] | undefined {
  if (question.control === "radio") {
    const options = radioGroupOptions(question.element);
    return options.length > 0 ? options : undefined;
  }
  if (question.control === "checkbox") {
    const options = checkboxGroupOptions(question.element);
    return options.length > 0 ? options : undefined;
  }
  return undefined;
}

/** Extract ONLY required fields, classified as profile vs question. */
export async function extractForm(options: {
  onlyInvalid?: boolean;
  /** When false, skip opening select menus to read options (use during validate). */
  loadSelectOptions?: boolean;
} = {}): Promise<BotFormField[]> {
  const onlyInvalid = options.onlyInvalid === true;
  const loadSelectOptions = options.loadSelectOptions !== false;
  const form = getForm();
  if (!form) return [];

  const fields: BotFormField[] = [];

  if (isResumeRequired()) {
    const resumeField: BotFormField = {
      id: RIPPLING_PROFILE_FIELDS.resume,
      label: "Résumé",
      type: "file",
      required: true,
      source: "profile",
    };
    if (!onlyInvalid || !resumeUploadComplete()) fields.push(resumeField);
  }

  if (isCoverLetterRequired()) {
    const coverField: BotFormField = {
      id: RIPPLING_COVER_LETTER_FIELD,
      label: "Cover letter",
      type: "file",
      required: true,
      source: "question",
      description:
        "Provide the full cover letter body as plain text (paragraphs separated by blank lines). It will be converted to PDF and uploaded.",
    };
    if (!onlyInvalid || !coverLetterUploadComplete()) fields.push(coverField);
  }

  for (const input of requiredInputs(form)) {
    if (input.getAttribute("data-testid") === "input-resume") continue;
    if (input.getAttribute("data-testid") === "input-cover_letter") continue;

    const field = inputToField(input);
    if (onlyInvalid && fieldIsFilled(input)) continue;
    fields.push(field);
  }

  for (const question of customQuestions(form)) {
    if (onlyInvalid && customQuestionHasValue(question)) continue;

    let fieldOptions: string[] | undefined;
    if (question.control !== "date" && question.control !== "textarea") {
      if (loadSelectOptions) {
        const optionsList = await customQuestionOptions(question);
        fieldOptions = optionsList.length > 0 ? optionsList : undefined;
      } else {
        fieldOptions = customQuestionFieldOptions(question);
      }
    }

    fields.push({
      id: question.id,
      label: question.label || question.id,
      type: customQuestionFieldType(question),
      required: true,
      source: "question",
      description: question.control === "date" ? DATE_FORMAT_DESCRIPTION : undefined,
      options: fieldOptions,
    });
  }

  if (isSmsOptInRequired()) {
    const smsField: BotFormField = {
      id: RIPPLING_PROFILE_FIELDS.sms_opt_in,
      label: "SMS opt-in",
      type: "radio",
      required: true,
      source: "profile",
      options: ["No - I do not consent to receiving text messages"],
    };
    if (!onlyInvalid || !smsOptInHasValue()) {
      fields.push(smsField);
    }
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
  const profileValues = buildProfileValuesByDataInput(profileDetail);

  for (const field of fields) {
    try {
      if (field.id === RIPPLING_PROFILE_FIELDS.resume) {
        if (resumeUploadComplete()) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.id === RIPPLING_COVER_LETTER_FIELD) {
        if (coverLetterUploadComplete()) {
          filled.push(field.id);
        } else {
          const blob = loadPageCoverLetter(field.id);
          if (blob?.dataBase64) {
            attachCoverLetterFile(blob.dataBase64, blob.filename ?? "cover letter.pdf");
          }
          if (coverLetterUploadComplete()) filled.push(field.id);
          else if (field.required) missingRequired.push(field.id);
        }
        continue;
      }

      if (field.id === RIPPLING_PROFILE_FIELDS.sms_opt_in) {
        if (fillSmsOptInNo()) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.id === RIPPLING_PROFILE_FIELDS.location) {
        const answer = answers[field.id];
        const searchText =
          typeof answer === "string" && answer.trim()
            ? answer.trim()
            : (profileValues[RIPPLING_PROFILE_FIELDS.location] ?? "");
        const ok = searchText && (await fillLocation(searchText));
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.type === "select" || field.type === "radio" || field.type === "multiselect") {
        const question = findCustomQuestionById(field.id);
        if (question) {
          const answer = findAnswerForField(field, answers) ?? "";
          const value =
            field.type === "multiselect"
              ? Array.isArray(answer)
                ? answer
                : answer
                  ? String(answer).split(",").map((s) => s.trim()).filter(Boolean)
                  : []
              : Array.isArray(answer)
                ? (answer[0] ?? "")
                : answer;
          const ok =
            (field.type === "multiselect"
              ? Array.isArray(value) && value.length > 0
              : Boolean(value)) && (await fillCustomQuestion(question, value));
          if (ok) filled.push(field.id);
          else if (field.required) missingRequired.push(field.id);
          continue;
        }
      }

      if (field.type === "textarea") {
        const question = findCustomQuestionById(field.id);
        if (question) {
          const answer = findAnswerForField(field, answers) ?? "";
          const value = Array.isArray(answer) ? answer.join("\n") : answer;
          const ok = value && (await fillCustomQuestion(question, value));
          if (ok) filled.push(field.id);
          else if (field.required) missingRequired.push(field.id);
          continue;
        }
      }

      if (field.type === "date") {
        const question = findCustomQuestionById(field.id);
        if (question) {
          const answer = findAnswerForField(field, answers) ?? "";
          const value = Array.isArray(answer) ? (answer[0] ?? "") : answer;
          const ok = value && (await fillCustomQuestion(question, value));
          if (ok) filled.push(field.id);
          else if (field.required) missingRequired.push(field.id);
          continue;
        }
      }

      const input = findInputByFieldId(field.id);
      if (!input) {
        if (field.required) missingRequired.push(field.id);
        continue;
      }

      let value = "";
      if (field.source === "profile") {
        value = profileValues[field.id] ?? "";
      } else {
        const answer = findAnswerForField(field, answers) ?? "";
        value = Array.isArray(answer) ? answer.join(", ") : answer;
      }

      if (value && fillTextInputByDataInput(field.id, value)) filled.push(field.id);
      else if (field.required) missingRequired.push(field.id);
    } catch (e) {
      if (field.required) missingRequired.push(field.id);
      console.warn(`[rippling] fill failed for ${field.id}`, e);
    }
  }

  return { filled, missingRequired, valid: missingRequired.length === 0 };
}

export function validateForm(fields: BotFormField[]): { valid: boolean; missing: string[] } {
  if (fields.length === 0) return { valid: false, missing: [] };

  const missing: string[] = [];
  for (const field of fields) {
    if (!field.required) continue;
    if (!fieldIsFilledForId(field.id)) missing.push(field.id);
  }

  return { valid: missing.length === 0, missing };
}
