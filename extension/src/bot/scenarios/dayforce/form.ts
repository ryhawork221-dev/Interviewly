import {
  type BotFillResult,
  type BotFormField,
  type BotProfileDetail,
} from "../../types";
import {
  type DayforceQuestion,
  extractCheckboxOptions,
  extractQuestionSelectOptions,
  extractRadioOptions,
  fillQuestionCheckbox,
  fillQuestionRadio,
  fillQuestionSelect,
  fillQuestionText,
  questionHasValue,
  questionnaireQuestions,
} from "./dom";

function questionFieldType(question: DayforceQuestion): BotFormField["type"] {
  switch (question.control) {
    case "radio":
      return "radio";
    case "checkbox":
      return "multiselect";
    case "textarea":
      return "textarea";
    case "select":
      return "select";
    default:
      return "text";
  }
}

function findQuestionById(id: string): DayforceQuestion | null {
  return questionnaireQuestions().find((q) => q.id === id) ?? null;
}

/** Extract questionnaire questions on the current sub-page. */
export async function extractForm(options: {
  onlyInvalid?: boolean;
  loadSelectOptions?: boolean;
} = {}): Promise<BotFormField[]> {
  const onlyInvalid = options.onlyInvalid === true;
  const loadSelectOptions = options.loadSelectOptions !== false;
  const fields: BotFormField[] = [];

  for (const question of questionnaireQuestions()) {
    if (!question.required) continue;
    if (onlyInvalid && questionHasValue(question)) continue;

    let fieldOptions: string[] | undefined;
    if (loadSelectOptions) {
      if (question.control === "radio") {
        fieldOptions = extractRadioOptions(question.element);
      } else if (question.control === "checkbox") {
        fieldOptions = extractCheckboxOptions(question.element);
      } else if (question.control === "select") {
        fieldOptions = await extractQuestionSelectOptions(question.element);
      }
    }

    fields.push({
      id: question.id,
      label: question.label,
      type: questionFieldType(question),
      required: true,
      source: "question",
      options: fieldOptions?.length ? fieldOptions : undefined,
    });
  }

  return fields;
}

export async function fillForm(
  answers: Record<string, string | string[]>,
  _profileDetail: BotProfileDetail,
  fields: BotFormField[]
): Promise<BotFillResult> {
  const filled: string[] = [];
  const missingRequired: string[] = [];

  for (const field of fields) {
    try {
      const question = findQuestionById(field.id);
      if (!question) {
        if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (questionHasValue(question)) {
        filled.push(field.id);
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
          ok = Boolean(value) && fillQuestionRadio(question.element, String(value));
          break;
        case "checkbox":
          ok = Boolean(value) && fillQuestionCheckbox(question.element, value);
          break;
        case "select":
          ok = Boolean(value) && (await fillQuestionSelect(question.element, String(value)));
          break;
        case "textarea":
        case "text":
          ok = Boolean(value) && fillQuestionText(question.element, String(value));
          break;
      }

      if (ok) filled.push(field.id);
      else if (field.required) missingRequired.push(field.id);
    } catch (e) {
      if (field.required) missingRequired.push(field.id);
      console.warn(`[dayforce] fill failed for ${field.id}`, e);
    }
  }

  return { filled, missingRequired, valid: missingRequired.length === 0 };
}

export function validateForm(fields: BotFormField[]): { valid: boolean; missing: string[] } {
  const missing: string[] = [];
  for (const field of fields) {
    if (!field.required) continue;
    const question = findQuestionById(field.id);
    if (!question || !questionHasValue(question)) missing.push(field.id);
  }
  return { valid: missing.length === 0, missing };
}
