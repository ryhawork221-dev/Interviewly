import { findAnswerForField } from "../../answers";
import { type BotFillResult, type BotFormField } from "../../types";
import {
  checkConsent,
  consentIsChecked,
  fillCheckboxQuestion,
  fillProfileScreeningQuestion,
  fillScreeningQuestion,
  hasConsentSection,
  isMultiselectContainer,
  isScreeningQuestionRendered,
  parseScreeningDefinition,
  profileScreeningQuestionMatches,
  questionHasValue,
  questionMatchesAnswer,
  questionTextMaxLength,
  sleep,
  type ScreeningQuestionDef,
} from "./dom";
import { isAutoAgreeQuestion, isProfileQuestionLabel, SMARTRECRUITERS_CONSENT_FIELDS } from "./profileMap";

function questionFieldType(question: ScreeningQuestionDef): BotFormField["type"] {
  if (question.type === "eeo") return "select";
  if (question.type === "radio") return "radio";
  if (question.type === "multiselect") return "multiselect";
  if (question.type === "select") return "select";
  if (question.type === "checkbox") return "checkbox";
  if (question.type === "textarea") return "textarea";
  if (question.element && isMultiselectContainer(question.element)) return "multiselect";
  if (question.options.length > 0) return "radio";
  return "text";
}

function questionFieldSource(question: ScreeningQuestionDef): BotFormField["source"] {
  return isProfileQuestionLabel(
    question.label,
    question.type,
    question.options,
    question.diversity === true
  )
    ? "profile"
    : "question";
}

/** Fields filled locally without ChatGPT (profile EEO, checkboxes, Agree selects, consent). */
export function isLocallyFilledQuestionField(field: BotFormField): boolean {
  if (field.source === "profile") return true;
  if (field.type === "checkbox") return true;
  if (isAutoAgreeQuestion(field.options ?? [])) return true;
  return false;
}

/**
 * After a local-fill pass, fields that still need an answer from ChatGPT.
 * Excludes pure UI controls (consent / checkboxes / Agree selects) that are never sent to GPT.
 * Includes profile-classified fields that failed local fill so they are not abandoned.
 */
export function needsChatGptAnswer(
  field: BotFormField,
  answers: Record<string, string | string[]>
): boolean {
  if (field.id === SMARTRECRUITERS_CONSENT_FIELDS.consent) return false;
  if (field.type === "checkbox") return false;
  if (isAutoAgreeQuestion(field.options ?? [])) return false;
  const stored = findAnswerForField(field, answers);
  return stored == null || String(stored).trim() === "";
}

function findQuestionById(id: string): ScreeningQuestionDef | null {
  return parseScreeningDefinition().find((q) => q.id === id) ?? null;
}

/** Extract required preliminary questions and consent checkbox. */
export function extractQuestions(options: {
  onlyInvalid?: boolean;
  answers?: Record<string, string | string[]>;
} = {}): BotFormField[] {
  const onlyInvalid = options.onlyInvalid === true;
  const answers = options.answers ?? {};
  const fields: BotFormField[] = [];

  for (const question of parseScreeningDefinition()) {
    // Conditional follow-ups are in the definition but not rendered until a parent answer.
    if (!isScreeningQuestionRendered(question)) continue;

    const source = questionFieldSource(question);
    if (!question.required && source !== "profile") continue;

    if (onlyInvalid) {
      if (source === "profile") {
        if (profileScreeningQuestionMatches(question)) continue;
      } else {
        const field: BotFormField = {
          id: question.id,
          label: question.label,
          type: questionFieldType(question),
          required: true,
          source,
          options: question.options.length > 0 ? question.options : undefined,
        };
        const stored = findAnswerForField(field, answers);
        if (stored != null && String(stored).trim() !== "" && questionMatchesAnswer(question, stored)) {
          continue;
        }
        if ((stored == null || String(stored).trim() === "") && questionHasValue(question)) continue;
      }
    }

    const fieldType = questionFieldType(question);
    const maxLength =
      fieldType === "text" || fieldType === "textarea"
        ? questionTextMaxLength(question.element, question.id)
        : undefined;

    fields.push({
      id: question.id,
      label: question.label,
      type: fieldType,
      required: question.required || source === "profile",
      source,
      options: question.options.length > 0 ? question.options : undefined,
      ...(maxLength != null ? { maxLength } : {}),
    });
  }

  if (!onlyInvalid || (hasConsentSection() && !consentIsChecked())) {
    fields.push({
      id: SMARTRECRUITERS_CONSENT_FIELDS.consent,
      label: "Consent",
      type: "checkbox",
      required: true,
      source: "profile",
    });
  }

  return fields;
}

export async function fillQuestions(
  answers: Record<string, string | string[]>,
  fields: BotFormField[]
): Promise<BotFillResult> {
  const filled: string[] = [];
  const missingRequired: string[] = [];

  for (const field of fields) {
    try {
      if (field.id === SMARTRECRUITERS_CONSENT_FIELDS.consent) {
        const ok = checkConsent();
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      const question = findQuestionById(field.id);
      if (!question || !isScreeningQuestionRendered(question)) {
        // Parent may still need to unlock this conditional field.
        if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (question.type === "checkbox") {
        const ok = fillCheckboxQuestion(question.element, question.id);
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (isAutoAgreeQuestion(question.options)) {
        const ok = await fillScreeningQuestion(question, "Agree");
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.source === "profile") {
        let ok = await fillProfileScreeningQuestion(question);
        if (!ok) {
          const answer = findAnswerForField(field, answers) ?? "";
          if (Array.isArray(answer)) {
            for (const item of answer) {
              if (!item) continue;
              await fillScreeningQuestion(question, String(item));
            }
            ok = questionMatchesAnswer(question, answer);
          } else if (String(answer).trim()) {
            ok = await fillScreeningQuestion(question, String(answer));
          }
        }
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      const answer = findAnswerForField(field, answers) ?? "";

      let ok = false;
      if (Array.isArray(answer)) {
        if (questionMatchesAnswer(question, answer)) {
          ok = true;
        } else {
          for (const item of answer) {
            if (!item) continue;
            await fillScreeningQuestion(question, String(item));
          }
          ok = questionMatchesAnswer(question, answer);
        }
      } else {
        const value = String(answer);
        ok = value ? await fillScreeningQuestion(question, value) : false;
      }
      if (ok) {
        filled.push(field.id);
        // Give conditional follow-up questions time to mount after parent answers.
        await sleep(400);
      } else if (field.required) {
        missingRequired.push(field.id);
      }
    } catch (e) {
      if (field.required) missingRequired.push(field.id);
      console.warn(`[smartrecruiters] question fill failed for ${field.id}`, e);
    }
  }

  return { filled, missingRequired, valid: missingRequired.length === 0 };
}

export function validateQuestions(
  fields: BotFormField[],
  answers: Record<string, string | string[]> = {}
): { valid: boolean; missing: string[] } {
  if (fields.length === 0) return { valid: false, missing: [] };

  const missing: string[] = [];
  for (const field of fields) {
    if (!field.required) continue;

    if (field.id === SMARTRECRUITERS_CONSENT_FIELDS.consent) {
      if (!consentIsChecked()) missing.push(field.id);
      continue;
    }

    const question = findQuestionById(field.id);
    if (!question || !isScreeningQuestionRendered(question)) {
      missing.push(field.id);
      continue;
    }

    if (field.source === "profile") {
      if (!profileScreeningQuestionMatches(question)) missing.push(field.id);
      continue;
    }

    if (isAutoAgreeQuestion(question.options)) {
      if (!questionHasValue(question)) missing.push(field.id);
      continue;
    }

    if (question.type === "checkbox") {
      if (!questionHasValue(question)) missing.push(field.id);
      continue;
    }

    const stored = findAnswerForField(field, answers);
    if (stored != null && String(stored).trim() !== "") {
      if (!questionMatchesAnswer(question, stored)) missing.push(field.id);
      continue;
    }

    if (!questionHasValue(question)) missing.push(field.id);
  }

  return { valid: missing.length === 0, missing };
}
