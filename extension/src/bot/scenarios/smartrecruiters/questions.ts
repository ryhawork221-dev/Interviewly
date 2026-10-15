import { findAnswerForField, joinDescription, maxLengthDescription } from "../../answers";
import { type BotFillResult, type BotFormField } from "../../types";
import {
  checkConsent,
  compoundSubFieldHasValue,
  compoundSubFieldId,
  compoundSubFieldMatchesAnswer,
  compoundSubFieldHost,
  consentIsChecked,
  controlPlaceholder,
  fillCheckboxQuestion,
  fillCompoundSubField,
  fillProfileScreeningQuestion,
  fillScreeningQuestion,
  hasConsentSection,
  isCompoundQuestion,
  isMultiselectContainer,
  isNumericScreeningQuestion,
  isScreeningQuestionRendered,
  numericQuestionUnits,
  parseCompoundSubFieldId,
  parseScreeningDefinition,
  profileScreeningQuestionMatches,
  questionHasValue,
  questionMatchesAnswer,
  questionPlaceholder,
  questionTextMaxLength,
  sleep,
  type ScreeningQuestionDef,
  type ScreeningSubField,
} from "./dom";
import { isAutoAgreeQuestion, isProfileQuestionLabel, SMARTRECRUITERS_CONSENT_FIELDS } from "./profileMap";

function questionFieldType(question: ScreeningQuestionDef): BotFormField["type"] {
  if (question.type === "eeo") return "select";
  if (question.type === "radio") return "radio";
  if (question.type === "multiselect") return "multiselect";
  if (question.type === "select") return "select";
  if (question.type === "checkbox") return "checkbox";
  if (question.type === "textarea") return "textarea";
  if (isNumericScreeningQuestion(question)) return "number";
  if (question.element && isMultiselectContainer(question.element)) return "multiselect";
  if (question.options.length > 0) return "radio";
  return "text";
}

function subFieldType(sub: ScreeningSubField): BotFormField["type"] {
  if (sub.type === "radio") return "radio";
  if (sub.type === "select" || sub.type === "multiselect") return "select";
  if (sub.type === "textarea") return "textarea";
  if (sub.type === "checkbox") return "checkbox";
  if (sub.options.length > 0) return "select";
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

function placeholderDescription(placeholder: string | undefined): string | undefined {
  const text = placeholder?.trim();
  if (!text) return undefined;
  return `Placeholder: "${text}"`;
}

function findSubField(question: ScreeningQuestionDef, subName: string): ScreeningSubField | null {
  return question.subFields?.find((s) => s.name === subName) ?? null;
}

/** Expand a compound question into one BotFormField per sub-control. */
function compoundBotFields(
  question: ScreeningQuestionDef,
  source: BotFormField["source"]
): BotFormField[] {
  return (question.subFields ?? []).map((sub) => {
    const host = compoundSubFieldHost(question.element, question.id, sub.name);
    const placeholder = controlPlaceholder(host) || sub.label;
    const type = subFieldType(sub);
    return {
      id: compoundSubFieldId(question.id, sub.name),
      label: `${question.label}: ${sub.label}`,
      description: joinDescription(
        placeholderDescription(placeholder),
        type === "text" || type === "textarea" ? maxLengthDescription(4000) : undefined
      ),
      type,
      required: sub.required || question.required,
      source,
      options: sub.options.length > 0 ? sub.options : undefined,
    };
  });
}

function compoundSubFieldFilled(
  question: ScreeningQuestionDef,
  sub: ScreeningSubField,
  answers: Record<string, string | string[]>
): boolean {
  const fieldId = compoundSubFieldId(question.id, sub.name);
  const stored = answers[fieldId];
  const value = stored == null ? "" : String(Array.isArray(stored) ? stored[0] : stored).trim();
  const container = question.element;

  if (value && compoundSubFieldMatchesAnswer(container, question.id, sub, value)) return true;
  if (!value && compoundSubFieldHasValue(container, question.id, sub)) return true;
  return false;
}

function toBotField(question: ScreeningQuestionDef, source: BotFormField["source"]): BotFormField {
  const fieldType = questionFieldType(question);
  const maxLength =
    fieldType === "text" || fieldType === "textarea"
      ? questionTextMaxLength(question.element, question.id)
      : undefined;
  const placeholder = questionPlaceholder(question);
  const units = fieldType === "number" ? numericQuestionUnits(question) : "";
  const description = joinDescription(
    placeholderDescription(placeholder),
    units ? `Amount in ${units}; answer with the number only.` : undefined,
    maxLengthDescription(maxLength)
  );

  return {
    id: question.id,
    label: question.label,
    description,
    type: fieldType,
    required: question.required,
    source,
    options: question.options.length > 0 ? question.options : undefined,
  };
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
  const compound = parseCompoundSubFieldId(id);
  const questionId = compound?.questionId ?? id;
  return parseScreeningDefinition().find((q) => q.id === questionId) ?? null;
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

    if (isCompoundQuestion(question)) {
      if (!question.required && source !== "profile") continue;
      for (const field of compoundBotFields(question, source)) {
        const parsed = parseCompoundSubFieldId(field.id);
        const sub = parsed ? findSubField(question, parsed.subName) : null;
        if (!sub) continue;
        if (onlyInvalid && compoundSubFieldFilled(question, sub, answers)) continue;
        fields.push(field);
      }
      continue;
    }

    if (!question.required && source !== "profile") continue;

    if (onlyInvalid) {
      if (source === "profile") {
        if (profileScreeningQuestionMatches(question)) continue;
        // Optional diversity selects are not blocking once any choice is selected.
        if (!question.required && questionHasValue(question)) continue;
      } else {
        const field = toBotField(question, source);
        const stored = findAnswerForField(field, answers);
        if (stored != null && String(stored).trim() !== "" && questionMatchesAnswer(question, stored)) {
          continue;
        }
        if ((stored == null || String(stored).trim() === "") && questionHasValue(question)) continue;
      }
    }

    fields.push(toBotField(question, source));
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

      const compound = parseCompoundSubFieldId(field.id);
      const question = findQuestionById(field.id);
      if (!question || !isScreeningQuestionRendered(question)) {
        // Parent may still need to unlock this conditional field.
        if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (compound && isCompoundQuestion(question)) {
        const sub = findSubField(question, compound.subName);
        const answer = findAnswerForField(field, answers) ?? "";
        const value = String(Array.isArray(answer) ? answer[0] : answer).trim();
        const ok =
          sub && value
            ? await fillCompoundSubField(question.element, question.id, sub, value)
            : false;
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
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

    const compound = parseCompoundSubFieldId(field.id);
    const question = findQuestionById(field.id);
    if (!question || !isScreeningQuestionRendered(question)) {
      missing.push(field.id);
      continue;
    }

    if (compound && isCompoundQuestion(question)) {
      const sub = findSubField(question, compound.subName);
      if (!sub || !compoundSubFieldFilled(question, sub, answers)) missing.push(field.id);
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
