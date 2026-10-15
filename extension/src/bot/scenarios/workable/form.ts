import { findAnswerForField, joinDescription, maxLengthDescription } from "../../answers";
import {
  type BotFillResult,
  type BotFormField,
  type BotProfileDetail,
} from "../../types";
import { loadPageCoverLetter, loadPageResume } from "../../pageSession";
import {
  type CustomQuestion,
  acceptGdpr,
  attachFileToQuestion,
  attachResumeFile,
  customQuestionHasValue,
  customQuestionMatchesAnswer,
  customQuestionNeedsFill,
  customQuestions,
  datePlaceholderForContainer,
  extractCheckboxOptions,
  extractRadioOptions,
  extractSelectOptions,
  fieldIsFilledByName,
  fillCheckboxGroup,
  fillDateInput,
  fillNumericInput,
  fillRadio,
  fillSelect,
  fillTextInput,
  fillTextInputByName,
  fillTextarea,
  gdprFieldLabel,
  gdprFieldContainer,
  getForm,
  isNumericQuestion,
  maxLengthForContainer,
  maxLengthForInputByName,
  questionFileUploadComplete,
  questionFileUploadPending,
  requiredProfileFieldNames,
  resumeUploadComplete,
} from "./dom";
import {
  buildProfileValuesByName,
  buildQuestionValuesByLabel,
  isConsentFieldName,
  isProfileFieldName,
  WORKABLE_CONSENT_FIELDS,
  WORKABLE_PROFILE_FIELDS,
} from "./profileMap";

function customQuestionFieldType(question: CustomQuestion): BotFormField["type"] {
  switch (question.control) {
    case "radio":
      return "radio";
    case "checkbox":
      return "multiselect";
    case "select":
      return "select";
    case "textarea":
      return "textarea";
    case "date":
      return "date";
    case "file":
      return "file";
    default:
      return isNumericQuestion(question.element, question.label) ? "number" : "text";
  }
}

const COVER_LETTER_FILE_DESCRIPTION =
  "Provide the full cover letter body as plain text (paragraphs separated by blank lines). It will be converted to PDF and uploaded.";
const DOCUMENT_FILE_DESCRIPTION =
  "Provide the full document body as plain text (paragraphs separated by blank lines). It will be converted to PDF and uploaded.";

function fileQuestionDescription(label: string): string {
  return /cover\s*letter/i.test(label) ? COVER_LETTER_FILE_DESCRIPTION : DOCUMENT_FILE_DESCRIPTION;
}

function dateFormatDescription(placeholder: string): string {
  return `Answer must be a calendar date in exactly this format: ${placeholder} (e.g. 12/31/2099). If documentation does not expire / is not applicable, use a far-future date. Never use N/A, Immediately, ASAP, or other non-date text.`;
}

function numberFormatDescription(label: string): string {
  if (
    /\b(salary|compensation|wage|hourly rate|pay rate|annual pay|current pay)\b/i.test(label) ||
    /annual salary|desired salary|expected salary|current salary/i.test(label)
  ) {
    return "Answer with a single annual salary as digits only, e.g. 150000. Do not include currency, commas, ranges, or N/A.";
  }
  return "Answer with digits only, e.g. 5 or 120000. Never use N/A, currency symbols, or placeholders.";
}

function findCustomQuestionById(id: string): CustomQuestion | null {
  const form = getForm();
  if (!form) return null;
  return customQuestions(form).find((q) => q.id === id) ?? null;
}

function profileFieldLabel(name: string): string {
  switch (name) {
    case WORKABLE_PROFILE_FIELDS.firstName:
      return "First name";
    case WORKABLE_PROFILE_FIELDS.lastName:
      return "Last name";
    case WORKABLE_PROFILE_FIELDS.email:
      return "Email";
    case WORKABLE_PROFILE_FIELDS.phone:
      return "Phone";
    case WORKABLE_PROFILE_FIELDS.address:
      return "Address";
    case WORKABLE_PROFILE_FIELDS.resume:
      return "Resume";
    case WORKABLE_CONSENT_FIELDS.gdpr:
      return "Privacy Notice consent";
    default:
      return name;
  }
}

/** Extract ONLY required fields, classified as profile vs question. */
export async function extractForm(options: {
  onlyInvalid?: boolean;
  loadSelectOptions?: boolean;
  answers?: Record<string, string | string[]>;
} = {}): Promise<BotFormField[]> {
  const onlyInvalid = options.onlyInvalid === true;
  const loadSelectOptions = options.loadSelectOptions !== false;
  const answers = options.answers ?? {};
  const form = getForm();
  if (!form) return [];

  const fields: BotFormField[] = [];

  for (const name of requiredProfileFieldNames(form)) {
    if (onlyInvalid && fieldIsFilledByName(name)) continue;

    fields.push({
      id: name,
      label: profileFieldLabel(name),
      type: name === WORKABLE_PROFILE_FIELDS.resume ? "file" : "text",
      required: true,
      source: "profile",
      description:
        name === WORKABLE_PROFILE_FIELDS.resume
          ? undefined
          : maxLengthDescription(maxLengthForInputByName(name)),
    });
  }

  for (const question of customQuestions(form)) {
    if (onlyInvalid && !customQuestionNeedsFill(question, answers)) continue;

    let fieldOptions: string[] | undefined;
    if (loadSelectOptions) {
      if (question.control === "radio") {
        fieldOptions = extractRadioOptions(question.element);
      } else if (question.control === "checkbox") {
        fieldOptions = extractCheckboxOptions(question.element);
      } else if (question.control === "select") {
        fieldOptions = await extractSelectOptions(question.element);
      }
    }

    const maxLength =
      question.control === "text" || question.control === "textarea"
        ? maxLengthForContainer(question.element)
        : undefined;

    const type = customQuestionFieldType(question);
    fields.push({
      id: question.id,
      label: question.label,
      type,
      required: true,
      source: "question",
      options: fieldOptions?.length ? fieldOptions : undefined,
      description: joinDescription(
        question.control === "file"
          ? fileQuestionDescription(question.label)
          : question.control === "date"
            ? dateFormatDescription(datePlaceholderForContainer(question.element))
            : type === "number"
              ? numberFormatDescription(question.label)
              : undefined,
        maxLengthDescription(maxLength)
      ),
    });
  }

  if (gdprFieldContainer(form) && (!onlyInvalid || !fieldIsFilledByName(WORKABLE_CONSENT_FIELDS.gdpr))) {
    fields.push({
      id: WORKABLE_CONSENT_FIELDS.gdpr,
      label: gdprFieldLabel(form),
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
  const profileValues = buildProfileValuesByName(profileDetail);
  const questionProfileValues = buildQuestionValuesByLabel(profileDetail);

  for (const field of fields) {
    try {
      if (field.id === WORKABLE_PROFILE_FIELDS.resume) {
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

      if (isConsentFieldName(field.id)) {
        const ok = field.id === WORKABLE_CONSENT_FIELDS.gdpr && acceptGdpr();
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.source === "profile" && isProfileFieldName(field.id)) {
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

      const answer =
        findAnswerForField(field, answers) ??
        questionProfileValues[field.label] ??
        questionProfileValues[field.id] ??
        "";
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
        case "radio":
          ok = Boolean(value) && fillRadio(question.element, String(value));
          break;
        case "checkbox":
          ok = Boolean(value) && fillCheckboxGroup(question.element, value);
          break;
        case "select":
          ok = Boolean(value) && (await fillSelect(question.element, String(value)));
          break;
        case "textarea":
          ok = Boolean(value) && fillTextarea(question.element, String(value));
          break;
        case "date":
          ok = Boolean(value) && (await fillDateInput(question.element, String(value)));
          break;
        case "file":
          if (
            questionFileUploadComplete(question.element) ||
            questionFileUploadPending(question.element)
          ) {
            ok = true;
          } else {
            const blob = loadPageCoverLetter(field.id);
            const coverLetterLike = /cover\s*letter/i.test(field.label);
            if (blob?.dataBase64) {
              ok = attachFileToQuestion(
                question.element,
                blob.dataBase64,
                coverLetterLike ? "cover letter.pdf" : blob.filename ?? "document.pdf"
              );
            }
          }
          break;
        default:
          if (field.type === "number") {
            ok = Boolean(value) && (await fillNumericInput(question.element, String(value)));
          } else {
            ok = Boolean(value) && fillTextInput(question.element, String(value));
          }
      }

      if (ok) filled.push(field.id);
      else if (field.required) missingRequired.push(field.id);
    } catch (e) {
      if (field.required) missingRequired.push(field.id);
      console.warn(`[workable] fill failed for ${field.id}`, e);
    }
  }

  return { filled, missingRequired, valid: missingRequired.length === 0 };
}

export function validateForm(
  fields: BotFormField[],
  answers: Record<string, string | string[]> = {}
): { valid: boolean; missing: string[] } {
  if (fields.length === 0) return { valid: false, missing: [] };

  const missing: string[] = [];
  for (const field of fields) {
    if (!field.required) continue;

    if (field.source === "profile") {
      if (isConsentFieldName(field.id)) {
        if (!fieldIsFilledByName(field.id)) missing.push(field.id);
        continue;
      }
      if (isProfileFieldName(field.id) || field.id === WORKABLE_PROFILE_FIELDS.resume) {
        if (!fieldIsFilledByName(field.id)) missing.push(field.id);
        continue;
      }
    }

    const question = findCustomQuestionById(field.id);
    if (!question) {
      missing.push(field.id);
      continue;
    }

    const storedAnswer = answers[field.id] ?? answers[field.label] ?? null;
    if (customQuestionHasValue(question)) continue;
    if (storedAnswer != null) {
      if (!customQuestionMatchesAnswer(question, storedAnswer)) missing.push(field.id);
      continue;
    }

    missing.push(field.id);
  }

  return { valid: missing.length === 0, missing };
}
