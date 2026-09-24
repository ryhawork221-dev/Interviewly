import { findAnswerForField } from "../../answers";
import {
  type BotFillResult,
  type BotFormField,
  type BotProfileDetail,
} from "../../types";
import { loadPageCoverLetter, loadPageResume } from "../../pageSession";
import {
  type CustomQuestion,
  attachFileToQuestion,
  attachResumeFile,
  countryHasValue,
  customQuestionHasValue,
  customQuestions,
  educationIsFilled,
  experienceIsFilled,
  extractCheckboxOptions,
  extractRadioOptions,
  extractReactSelectOptions,
  extractSelectOptions,
  extractYesNoOptions,
  fieldIsFilledByName,
  fillCheckboxGroup,
  fillCountrySelect,
  fillCurrencyRange,
  fillRadio,
  fillReactSelect,
  fillSelectInContainer,
  fillTextInContainer,
  fillTextInputByName,
  fillTextareaInContainer,
  fillYesNo,
  getForm,
  isCountryRequired,
  isEducationRequired,
  isExperienceRequired,
  isNumericTextQuestion,
  questionPlaceholder,
  isResumeRequired,
  numericFillValue,
  questionFileUploadHasValue,
  requiredProfileFieldNames,
  resumeIsSatisfied,
  resumeUploadComplete,
} from "./dom";
import {
  RECRUITERFLOW_PROFILE_COUNTRY,
  RECRUITERFLOW_PROFILE_FIELDS,
  buildProfileValuesByName,
  isProfileInputName,
  profileLabelForName,
} from "./profileMap";

const EXPERIENCE_FIELD_ID = "candidate_profile.experience";
const EDUCATION_FIELD_ID = "candidate_profile.education";
const COUNTRY_FIELD_ID = RECRUITERFLOW_PROFILE_FIELDS.country;

const COVER_LETTER_FILE_DESCRIPTION =
  "Provide the full cover letter body as plain text (paragraphs separated by blank lines). It will be converted to PDF and uploaded.";
const DOCUMENT_FILE_DESCRIPTION =
  "Provide the full document body as plain text (paragraphs separated by blank lines). It will be converted to PDF and uploaded.";
const CURRENCY_RANGE_DESCRIPTION =
  "Answer with a numeric annual compensation range as min-max digits only, e.g. 120000-160000. Do not include currency symbols or commas.";

function customQuestionFieldType(question: CustomQuestion): BotFormField["type"] {
  switch (question.control) {
    case "radio":
    case "yesno":
      return "radio";
    case "checkbox":
    case "react-multiselect":
      return "multiselect";
    case "textarea":
      return "textarea";
    case "select":
    case "react-select":
      return "select";
    case "file":
      return "file";
    case "currency-range":
      return "text";
    default:
      return isNumericTextQuestion(question.element, question.label) ? "number" : "text";
  }
}

function fileQuestionDescription(label: string): string {
  return /cover\s*letter/i.test(label) ? COVER_LETTER_FILE_DESCRIPTION : DOCUMENT_FILE_DESCRIPTION;
}

function findCustomQuestionById(id: string): CustomQuestion | null {
  const form = getForm();
  if (!form) return null;
  return customQuestions(form).find((q) => q.id === id) ?? null;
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
      id: RECRUITERFLOW_PROFILE_FIELDS.resume,
      label: "Resume",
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
      type:
        name === RECRUITERFLOW_PROFILE_FIELDS.email
          ? "email"
          : name === RECRUITERFLOW_PROFILE_FIELDS.phone
            ? "tel"
            : name === RECRUITERFLOW_PROFILE_FIELDS.linkedin
              ? "url"
              : "text",
      required: true,
      source: "profile",
    };

    if (onlyInvalid && fieldIsFilledByName(name)) continue;
    fields.push(field);
  }

  if (isCountryRequired()) {
    const countryField: BotFormField = {
      id: COUNTRY_FIELD_ID,
      label: "Country",
      type: "select",
      required: true,
      source: "profile",
      options: [RECRUITERFLOW_PROFILE_COUNTRY],
    };
    if (!onlyInvalid || !countryHasValue()) fields.push(countryField);
  }

  if (isExperienceRequired()) {
    const experienceField: BotFormField = {
      id: EXPERIENCE_FIELD_ID,
      label: "Experience",
      type: "text",
      required: true,
      source: "profile",
    };
    if (!onlyInvalid || !experienceIsFilled()) fields.push(experienceField);
  }

  if (isEducationRequired()) {
    const educationField: BotFormField = {
      id: EDUCATION_FIELD_ID,
      label: "Education",
      type: "text",
      required: true,
      source: "profile",
    };
    if (!onlyInvalid || !educationIsFilled()) fields.push(educationField);
  }

  for (const question of customQuestions(form)) {
    if (onlyInvalid && customQuestionHasValue(question)) continue;

    let fieldOptions: string[] | undefined;
    if (loadSelectOptions) {
      if (question.control === "radio") {
        fieldOptions = extractRadioOptions(question.element);
      } else if (question.control === "yesno") {
        fieldOptions = extractYesNoOptions(question.element);
      } else if (question.control === "checkbox") {
        fieldOptions = extractCheckboxOptions(question.element);
      } else if (question.control === "select") {
        fieldOptions = extractSelectOptions(question.element);
      } else if (
        question.control === "react-select" ||
        question.control === "react-multiselect"
      ) {
        fieldOptions = await extractReactSelectOptions(question.element);
      }
    }

    fields.push({
      id: question.id,
      label: question.label,
      type: customQuestionFieldType(question),
      required: true,
      source: "question",
      description:
        question.control === "file"
          ? fileQuestionDescription(question.label)
          : question.control === "currency-range"
            ? CURRENCY_RANGE_DESCRIPTION
            : question.control === "text" || question.control === "textarea"
              ? questionPlaceholder(question.element) || undefined
              : undefined,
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
      if (field.id === RECRUITERFLOW_PROFILE_FIELDS.resume) {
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

      if (field.id === COUNTRY_FIELD_ID) {
        const ok = await fillCountrySelect(RECRUITERFLOW_PROFILE_COUNTRY);
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.id === EXPERIENCE_FIELD_ID) {
        if (experienceIsFilled()) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.id === EDUCATION_FIELD_ID) {
        if (educationIsFilled()) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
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

      const answer = findAnswerForField(field, answers) ?? answers[field.id] ?? "";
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
        case "yesno":
          ok = Boolean(value) && (await fillYesNo(question.element, String(value)));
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
        case "react-select":
          ok = Boolean(value) && (await fillReactSelect(question.element, String(value), false));
          break;
        case "react-multiselect":
          ok = Boolean(value) && (await fillReactSelect(question.element, value, true));
          break;
        case "file":
          if (questionFileUploadHasValue(question.element)) {
            ok = true;
          } else {
            const blob = loadPageCoverLetter(field.id);
            const resume = loadPageResume();
            const coverLetterLike = /cover\s*letter/i.test(field.label);
            if (blob?.dataBase64) {
              attachFileToQuestion(
                question.element,
                blob.dataBase64,
                blob.filename ?? (coverLetterLike ? "cover letter.pdf" : "document.pdf")
              );
            } else if (!coverLetterLike && resume?.dataBase64) {
              attachFileToQuestion(
                question.element,
                resume.dataBase64,
                resume.filename ?? "resume.pdf"
              );
            }
            ok = questionFileUploadHasValue(question.element);
          }
          break;
        case "currency-range":
          ok = await fillCurrencyRange(question.element, answer);
          break;
        default: {
          const text =
            field.type === "number" ? numericFillValue(String(value)) : String(value);
          ok = Boolean(text) && fillTextInContainer(question.element, text);
        }
      }

      if (ok) filled.push(field.id);
      else if (field.required) missingRequired.push(field.id);
    } catch (e) {
      if (field.required) missingRequired.push(field.id);
      console.warn(`[recruiterflow] fill failed for ${field.id}`, e);
    }
  }

  return { filled, missingRequired, valid: missingRequired.length === 0 };
}

export function validateForm(fields: BotFormField[]): { valid: boolean; missing: string[] } {
  if (fields.length === 0) return { valid: false, missing: [] };

  const missing: string[] = [];
  for (const field of fields) {
    if (!field.required) continue;

    if (field.id === RECRUITERFLOW_PROFILE_FIELDS.resume) {
      if (!resumeIsSatisfied()) missing.push(field.id);
      continue;
    }

    if (field.id === COUNTRY_FIELD_ID) {
      if (!countryHasValue()) missing.push(field.id);
      continue;
    }

    if (field.id === EXPERIENCE_FIELD_ID) {
      if (!experienceIsFilled()) missing.push(field.id);
      continue;
    }

    if (field.id === EDUCATION_FIELD_ID) {
      if (!educationIsFilled()) missing.push(field.id);
      continue;
    }

    if (field.source === "profile" && isProfileInputName(field.id)) {
      if (!fieldIsFilledByName(field.id)) missing.push(field.id);
      continue;
    }

    const question = findCustomQuestionById(field.id);
    if (!question || !customQuestionHasValue(question)) missing.push(field.id);
  }

  return { valid: missing.length === 0, missing };
}
