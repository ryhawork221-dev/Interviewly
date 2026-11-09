import { findAnswerForField } from "../../answers";
import {
  type BotFillResult,
  type BotFormField,
  type BotProfileDetail,
} from "../../types";
import { loadPageApplicationResume, loadPageCoverLetter, loadPageResume } from "../../pageSession";
import {
  type CustomQuestion,
  attachFileToQuestion,
  attachResumeFile,
  customQuestionHasValue,
  customQuestions,
  extractCheckboxOptions,
  extractRadioOptions,
  extractQuestionSelectOptions,
  fieldIsFilledByName,
  fillCardTextInput,
  fillCheckboxGroup,
  fillOpportunityLocation,
  fillQuestionSelect,
  fillRadio,
  fillSelectByName,
  fillTextarea,
  fillTextInputByName,
  getForm,
  isResumeRequired,
  questionFileUploadHasValue,
  requiredConsentCheckboxes,
  consentFieldIsFilled,
  consentLabel,
  fillRequiredConsents,
  requiredProfileFieldNames,
  resumeUploadComplete,
} from "./dom";
import { buildProfileValuesByName, isConsentFieldName, isEeoInputName, isProfileInputName, isUrlProfileField, LEVER_PROFILE_FIELDS, profileUrlValueFor, urlFieldKind } from "./profileMap";

const COVER_LETTER_FILE_DESCRIPTION =
  "Provide the full cover letter body as plain text (paragraphs separated by blank lines). It will be converted to PDF and uploaded.";

function customQuestionFieldType(question: CustomQuestion): BotFormField["type"] {
  switch (question.control) {
    case "radio":
      return "radio";
    case "checkbox":
      return "multiselect";
    case "select":
      return "select";
    case "file":
      return "file";
    case "textarea":
      return "textarea";
    default:
      return "text";
  }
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
      id: LEVER_PROFILE_FIELDS.resume,
      label: "Resume/CV",
      type: "file",
      required: true,
      source: "profile",
    };
    if (!onlyInvalid || !resumeUploadComplete()) fields.push(resumeField);
  }

  for (const name of requiredProfileFieldNames(form)) {
    if (name === LEVER_PROFILE_FIELDS.resume) continue;

    const urlKind = urlFieldKind(name);
    const label =
      name === LEVER_PROFILE_FIELDS.name
        ? "Full name"
        : name === LEVER_PROFILE_FIELDS.email
          ? "Email"
          : name === LEVER_PROFILE_FIELDS.phone
            ? "Phone"
            : name === LEVER_PROFILE_FIELDS.location
              ? "Current location"
              : name === LEVER_PROFILE_FIELDS.opportunityLocation
                ? "Which location are you applying for?"
                : name === LEVER_PROFILE_FIELDS.org
                  ? "Current company"
                  : urlKind === "linkedin"
                    ? "LinkedIn URL"
                    : urlKind === "portfolio"
                      ? "Portfolio URL"
                      : urlKind === "github"
                        ? "GitHub URL"
                        : urlKind === "address"
                          ? "Address URL"
                          : name;

    const field: BotFormField = {
      id: name,
      label,
      type: name === LEVER_PROFILE_FIELDS.opportunityLocation ? "select" : "text",
      required: true,
      source: "profile",
    };

    if (onlyInvalid && fieldIsFilledByName(name)) continue;
    fields.push(field);
  }

  const questions = customQuestions(form);
  const labelTotals = new Map<string, number>();
  for (const question of questions) {
    labelTotals.set(question.label, (labelTotals.get(question.label) ?? 0) + 1);
  }
  const labelIndex = new Map<string, number>();

  for (const question of questions) {
    if (onlyInvalid && customQuestionHasValue(question)) continue;

    let fieldOptions: string[] | undefined;
    if (loadSelectOptions) {
      if (question.control === "radio") {
        fieldOptions = extractRadioOptions(question.element);
      } else if (question.control === "checkbox") {
        fieldOptions = extractCheckboxOptions(question.element);
      } else if (question.control === "select") {
        fieldOptions = extractQuestionSelectOptions(question.element);
      }
    }

    const total = labelTotals.get(question.label) ?? 1;
    let description: string | undefined =
      question.control === "file" && question.fileKind === "cover-letter"
        ? COVER_LETTER_FILE_DESCRIPTION
        : undefined;
    if (total > 1) {
      const n = (labelIndex.get(question.label) ?? 0) + 1;
      labelIndex.set(question.label, n);
      const repeatHint = `Repeated field ${n} of ${total} with this label — answer this specific entry using the field id as the JSON key.`;
      description = description ? `${description} ${repeatHint}` : repeatHint;
    }

    fields.push({
      id: question.id,
      label: question.label,
      type: customQuestionFieldType(question),
      required: true,
      source:
        question.control === "file" && question.fileKind === "cover-letter"
          ? "question"
          : question.control === "file"
            ? "profile"
            : "question",
      description,
      options: fieldOptions?.length ? fieldOptions : undefined,
    });
  }

  for (const input of requiredConsentCheckboxes(form)) {
    const id = input.name;
    if (onlyInvalid && consentFieldIsFilled(id)) continue;
    fields.push({
      id,
      label: consentLabel(input),
      type: "checkbox",
      required: true,
      source: "profile",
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
  const profileValues = buildProfileValuesByName(profileDetail, loadPageApplicationResume());

  for (const field of fields) {
    try {
      if (field.id === LEVER_PROFILE_FIELDS.resume) {
        if (resumeUploadComplete()) {
          filled.push(field.id);
        } else {
          const resume = loadPageResume();
          if (resume?.dataBase64 && attachResumeFile(resume.dataBase64, resume.filename ?? "resume.pdf")) {
            filled.push(field.id);
          } else if (field.required) {
            missingRequired.push(field.id);
          }
        }
        continue;
      }

      if (field.source === "profile" && isConsentFieldName(field.id)) {
        const form = getForm();
        if (form) fillRequiredConsents(form);
        if (consentFieldIsFilled(field.id)) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.source === "profile" && isEeoInputName(field.id)) {
        const value = profileValues[field.id] ?? "";
        const ok = value && fillSelectByName(field.id, value);
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.id === LEVER_PROFILE_FIELDS.opportunityLocation) {
        if (fillOpportunityLocation(profileDetail)) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.source === "profile" && isProfileInputName(field.id)) {
        if (field.id === LEVER_PROFILE_FIELDS.location) {
          if (fieldIsFilledByName(field.id)) filled.push(field.id);
          else if (field.required) missingRequired.push(field.id);
          continue;
        }

        const value = isUrlProfileField(field.id)
          ? profileUrlValueFor(field.id, profileDetail)
          : (profileValues[field.id] ?? "");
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

      let ok = false;
      switch (question.control) {
        case "file":
          if (questionFileUploadHasValue(question.element)) {
            ok = true;
          } else if (question.fileKind === "cover-letter") {
            const blob = loadPageCoverLetter(field.id);
            if (blob?.dataBase64) {
              attachFileToQuestion(
                question.element,
                blob.dataBase64,
                blob.filename ?? "cover letter.pdf"
              );
            }
            ok = questionFileUploadHasValue(question.element);
          } else {
            const resume = loadPageResume();
            if (resume?.dataBase64) {
              attachFileToQuestion(
                question.element,
                resume.dataBase64,
                resume.filename ?? "resume.pdf"
              );
            }
            ok = questionFileUploadHasValue(question.element);
          }
          break;
        case "radio":
          ok = Boolean(value) && fillRadio(question.element, String(value));
          break;
        case "checkbox":
          ok = Boolean(value) && fillCheckboxGroup(question.element, value);
          break;
        case "select":
          ok = Boolean(value) && fillQuestionSelect(question.element, String(value));
          break;
        case "textarea":
          ok = Boolean(value) && fillTextarea(question.element, String(value));
          break;
        default:
          ok = Boolean(value) && fillCardTextInput(question.element, String(value));
      }

      if (ok) filled.push(field.id);
      else if (field.required) missingRequired.push(field.id);
    } catch (e) {
      if (field.required) missingRequired.push(field.id);
      console.warn(`[lever] fill failed for ${field.id}`, e);
    }
  }

  return { filled, missingRequired, valid: missingRequired.length === 0 };
}

export function validateForm(fields: BotFormField[]): { valid: boolean; missing: string[] } {
  if (fields.length === 0) return { valid: false, missing: [] };

  const missing: string[] = [];
  for (const field of fields) {
    if (!field.required) continue;

    if (field.source === "profile" && isConsentFieldName(field.id)) {
      if (!consentFieldIsFilled(field.id)) missing.push(field.id);
      continue;
    }

    if (
      field.source === "profile" &&
      (isProfileInputName(field.id) ||
        field.id === LEVER_PROFILE_FIELDS.resume ||
        field.id === LEVER_PROFILE_FIELDS.opportunityLocation)
    ) {
      if (!fieldIsFilledByName(field.id)) missing.push(field.id);
      continue;
    }

    const question = findCustomQuestionById(field.id);
    if (!question || !customQuestionHasValue(question)) missing.push(field.id);
  }

  return { valid: missing.length === 0, missing };
}
