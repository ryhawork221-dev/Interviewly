import type { BotFillResult, BotFormField } from "../../types";
import { loadPageResume } from "../../pageSession";
import {
  type UltiproQuestion,
  applicationQuestions,
  attachResumeFile,
  extractRadioOptions,
  fillQuestionRadio,
  fillQuestionText,
  getOpportunityApplyRoot,
  questionHasValue,
  resumeIsSatisfied,
  expandUkgAccordions,
} from "./dom";

const RESUME_FIELD_ID = "ultipro-resume";

function questionFieldType(question: UltiproQuestion): BotFormField["type"] {
  switch (question.control) {
    case "radio":
      return "radio";
    case "textarea":
      return "textarea";
    default:
      return "text";
  }
}

function findQuestionById(id: string): UltiproQuestion | null {
  return applicationQuestions().find((q) => q.id === id) ?? null;
}

/**
 * Extract required apply-form fields for ChatGPT / validation.
 * Contact / EEO / resume are filled by the scene; only application questions
 * (plus resume when missing) are returned — no template answers.
 */
export async function extractForm(options: {
  onlyInvalid?: boolean;
  loadSelectOptions?: boolean;
} = {}): Promise<BotFormField[]> {
  const onlyInvalid = options.onlyInvalid === true;
  const loadSelectOptions = options.loadSelectOptions !== false;
  if (!getOpportunityApplyRoot()) return [];

  await expandUkgAccordions();

  const fields: BotFormField[] = [];

  const resumeField: BotFormField = {
    id: RESUME_FIELD_ID,
    label: "Resume",
    type: "file",
    required: true,
    source: "profile",
  };
  if (!onlyInvalid || !resumeIsSatisfied()) fields.push(resumeField);

  for (const question of applicationQuestions()) {
    if (!question.required) continue;
    if (onlyInvalid && questionHasValue(question)) continue;

    let fieldOptions: string[] | undefined;
    if (loadSelectOptions && question.control === "radio") {
      fieldOptions = extractRadioOptions(question.element);
    }

    fields.push({
      id: question.id,
      label: question.label,
      type: questionFieldType(question),
      required: true,
      options: fieldOptions,
      source: "question",
    });
  }

  return fields;
}

export async function fillForm(
  answers: Record<string, string | string[]>,
  fields?: BotFormField[]
): Promise<BotFillResult> {
  const targetFields = fields ?? (await extractForm({ loadSelectOptions: false }));
  const filled: string[] = [];
  const missingRequired: string[] = [];

  for (const field of targetFields) {
    if (field.id === RESUME_FIELD_ID) {
      if (resumeIsSatisfied()) {
        filled.push(field.id);
        continue;
      }
      const resume = loadPageResume();
      if (resume?.dataBase64) {
        attachResumeFile(resume.dataBase64, resume.filename ?? "resume.pdf");
      }
      if (resumeIsSatisfied()) filled.push(field.id);
      else if (field.required) missingRequired.push(field.id);
      continue;
    }

    if (field.source !== "question") continue;

    const answer = answers[field.id];
    if (answer == null || (Array.isArray(answer) && answer.length === 0)) {
      if (field.required) missingRequired.push(field.id);
      continue;
    }

    const question = findQuestionById(field.id);
    if (!question) {
      if (field.required) missingRequired.push(field.id);
      continue;
    }

    const text = Array.isArray(answer) ? (answer[0] ?? "") : answer;
    const ok =
      question.control === "radio"
        ? fillQuestionRadio(question.element, text)
        : fillQuestionText(question.element, text);

    if (ok) filled.push(field.id);
    else if (field.required) missingRequired.push(field.id);
  }

  return {
    filled,
    missingRequired,
    valid: missingRequired.length === 0,
  };
}

export function validateForm(fields: BotFormField[]): {
  valid: boolean;
  missing: string[];
} {
  const missing: string[] = [];

  for (const field of fields) {
    if (!field.required) continue;
    if (field.id === RESUME_FIELD_ID) {
      if (!resumeIsSatisfied()) missing.push(field.id);
      continue;
    }
    if (field.source !== "question") continue;
    const question = findQuestionById(field.id);
    if (!question || !questionHasValue(question)) missing.push(field.id);
  }

  return { valid: missing.length === 0, missing };
}
