import {
  type BotFillResult,
  type BotFormField,
  type BotProfileDetail,
} from "../../types";
import { loadPageResume } from "../../pageSession";
import {
  type CustomQuestion,
  attachResumeFile,
  checkSingleCheckbox,
  customQuestionHasValue,
  customQuestions,
  extractCheckboxOptions,
  extractRadioOptions,
  extractSelectOptions,
  fieldIsFilledByName,
  fillCheckboxGroup,
  fillRadio,
  fillSelectInContainer,
  fillTextInContainer,
  fillTextInputByName,
  fillTextareaInContainer,
  getForm,
  isResumeRequired,
  isSingleCheckboxQuestion,
  requiredProfileFieldNames,
  resumeIsSatisfied,
  resumeUploadComplete,
} from "./dom";
import {
  buildProfileValuesByName,
  isProfileInputName,
  profileLabelForName,
  RECRUITEE_PROFILE_FIELDS,
  templateAnswerForQuestion,
} from "./profileMap";

function customQuestionFieldType(question: CustomQuestion): BotFormField["type"] {
  switch (question.control) {
    case "radio":
      return "radio";
    case "checkbox":
      return "multiselect";
    case "textarea":
      return "textarea";
    case "select":
      return "select";
    case "video":
      return "file";
    default:
      return "text";
  }
}

function findCustomQuestionById(id: string): CustomQuestion | null {
  const form = getForm();
  if (!form) return null;
  return customQuestions(form).find((q) => q.id === id) ?? null;
}

/** Apply local/template answers (location, region) before ChatGPT. */
export function applyTemplateAnswers(
  fields: BotFormField[],
  profileDetail: BotProfileDetail,
  answers: Record<string, string | string[]>
): Record<string, string | string[]> {
  const next = { ...answers };
  for (const field of fields) {
    if (field.source !== "question") continue;
    if (next[field.id] != null) continue;
    const templated = templateAnswerForQuestion(field, profileDetail);
    if (templated != null) next[field.id] = templated;
  }
  return next;
}

/** Extract ONLY required fields, classified as profile vs question. */
export async function extractForm(options: {
  onlyInvalid?: boolean;
  loadSelectOptions?: boolean;
} = {}): Promise<BotFormField[]> {
  const onlyInvalid = options.onlyInvalid === true;
  const loadSelectOptions = options.loadSelectOptions !== false;
  const form = getForm();
  if (!form) return [];

  const fields: BotFormField[] = [];

  if (isResumeRequired()) {
    const resumeField: BotFormField = {
      id: RECRUITEE_PROFILE_FIELDS.resume,
      label: "CV or resume",
      type: "file",
      required: true,
      source: "profile",
    };
    if (!onlyInvalid || !resumeIsSatisfied()) fields.push(resumeField);
  }

  for (const name of requiredProfileFieldNames(form)) {
    const field: BotFormField = {
      id: name,
      label: profileLabelForName(name),
      type: name === RECRUITEE_PROFILE_FIELDS.email ? "email" : "text",
      required: true,
      source: "profile",
    };

    if (onlyInvalid && fieldIsFilledByName(name)) continue;
    fields.push(field);
  }

  for (const question of customQuestions(form)) {
    if (onlyInvalid && customQuestionHasValue(question)) continue;

    const autoCheck = isSingleCheckboxQuestion(question);

    let fieldOptions: string[] | undefined;
    if (loadSelectOptions && !autoCheck) {
      if (question.control === "radio") {
        fieldOptions = extractRadioOptions(question.element);
      } else if (question.control === "checkbox") {
        fieldOptions = extractCheckboxOptions(question.element);
      } else if (question.control === "select") {
        fieldOptions = extractSelectOptions(question.element);
      }
    }

    fields.push({
      id: question.id,
      label: question.label,
      type: customQuestionFieldType(question),
      required: true,
      // Single required checkboxes (Legal Agreements) are filled locally — not ChatGPT.
      source: autoCheck ? "profile" : "question",
      options: fieldOptions?.length ? fieldOptions : undefined,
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
  const profileValues = buildProfileValuesByName(profileDetail);

  for (const field of fields) {
    try {
      if (field.id === RECRUITEE_PROFILE_FIELDS.resume) {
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

      if (field.source === "profile" && isProfileInputName(field.id)) {
        const value = profileValues[field.id] ?? "";
        const ok = value && fillTextInputByName(field.id, value);
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      const question = findCustomQuestionById(field.id);
      if (!question) {
        if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (question.control === "video") {
        if (customQuestionHasValue(question)) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (isSingleCheckboxQuestion(question)) {
        const ok = checkSingleCheckbox(question.element);
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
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
      switch (question.control) {
        case "radio":
          ok = Boolean(value) && fillRadio(question.element, String(value));
          break;
        case "checkbox":
          ok = Boolean(value) && fillCheckboxGroup(question.element, value);
          break;
        case "textarea":
          ok = Boolean(value) && fillTextareaInContainer(question.element, String(value));
          break;
        case "select":
          ok = Boolean(value) && fillSelectInContainer(question.element, String(value));
          break;
        default:
          ok = Boolean(value) && fillTextInContainer(question.element, String(value));
      }

      if (ok) filled.push(field.id);
      else if (field.required) missingRequired.push(field.id);
    } catch (e) {
      if (field.required) missingRequired.push(field.id);
      console.warn(`[recruitee] fill failed for ${field.id}`, e);
    }
  }

  return { filled, missingRequired, valid: missingRequired.length === 0 };
}

export function validateForm(fields: BotFormField[]): { valid: boolean; missing: string[] } {
  if (fields.length === 0) return { valid: false, missing: [] };

  const missing: string[] = [];
  for (const field of fields) {
    if (!field.required) continue;

    if (
      field.source === "profile" &&
      (isProfileInputName(field.id) || field.id === RECRUITEE_PROFILE_FIELDS.resume)
    ) {
      if (field.id === RECRUITEE_PROFILE_FIELDS.resume) {
        if (!resumeIsSatisfied()) missing.push(field.id);
      } else if (!fieldIsFilledByName(field.id)) {
        missing.push(field.id);
      }
      continue;
    }

    const question = findCustomQuestionById(field.id);
    if (!question || !customQuestionHasValue(question)) missing.push(field.id);
  }

  return { valid: missing.length === 0, missing };
}
