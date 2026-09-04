import { assertQuestionAnswers, findAnswerForField } from "../../../answers";
import { requestAnswers } from "../../../contentRequests";
import { loadPageAnswers, loadPageConfig, removePageAnswers } from "../../../pageSession";
import type { BotFormField } from "../../../types";
import type { BotSceneHandler } from "../../base";
import { clickWizardNext } from "../dom";
import {
  extractQuestionsForm,
  fillQuestionsForm,
  hasQuestionsStep,
  questionValidationErrors,
  validateQuestionsForm,
} from "../questionsForm";

const VALIDATE_DELAY_MS = 2000;
/** Fill, then re-ask ChatGPT when ADP rejects the answer format (e.g. "Invalid data."). */
const MAX_FILL_PASSES = 3;

function previousAnswerText(
  field: BotFormField,
  answers: Record<string, string | string[]>
): string {
  const raw = findAnswerForField(field, answers);
  if (raw == null) return "";
  return Array.isArray(raw) ? raw.join(", ") : String(raw);
}

/** ADP apply wizard — screening questions step. */
export class AdpApplyQuestionsScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 8;

  async make(): Promise<void> {
    if (!hasQuestionsStep()) return;

    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    for (let pass = 0; pass < MAX_FILL_PASSES; pass++) {
      let answers = { ...loadPageAnswers() };
      const fields = await extractQuestionsForm({ loadSelectOptions: true, onlyInvalid: true });
      if (fields.length === 0) {
        if (pass === 0) console.log("[bot] ADP questions — no invalid fields to fill");
        return;
      }

      const fieldErrors = questionValidationErrors();
      const feedback: Record<string, string> = {};
      const clearKeys: string[] = [];
      for (const field of fields) {
        const err = fieldErrors[field.id];
        if (!err) continue;
        const previous = previousAnswerText(field, answers).trim();
        if (!previous) continue;
        feedback[field.id] =
          `${err} Previous answer "${previous}" was rejected. Re-answer in a different format the field will accept (for numeric questions, digits only such as 5).`;
        clearKeys.push(field.id);
        if (field.label) clearKeys.push(field.label);
      }
      if (clearKeys.length > 0) {
        console.log("[bot] ADP invalid data — re-asking ChatGPT", feedback);
        removePageAnswers(clearKeys);
        for (const key of clearKeys) delete answers[key];
        answers = { ...loadPageAnswers() };
      }

      const questionFields = fields.filter(
        (field) =>
          field.source === "question" && answers[field.id] == null && answers[field.label] == null
      );
      if (questionFields.length > 0) {
        if (!config.qaPath) throw new Error("Q&A path missing — ADP form has questions to answer");
        answers = await requestAnswers(config.applicationId, questionFields, feedback);
        assertQuestionAnswers(questionFields, answers);
      }

      console.log(`[bot] ADP questions to fill (pass ${pass + 1})`, fields);
      await fillQuestionsForm(answers, config.profileDetail, fields);

      const remaining = await extractQuestionsForm({ onlyInvalid: true });
      if (remaining.length === 0) return;

      const remainingErrors = questionValidationErrors();
      const canRegen = remaining.some((field) => remainingErrors[field.id]);
      if (!canRegen) return;
    }
  }

  async validate(): Promise<boolean> {
    if (!hasQuestionsStep()) return false;
    const fields = await extractQuestionsForm({ loadSelectOptions: false });
    const { valid } = validateQuestionsForm(fields);
    return valid;
  }

  async next(): Promise<void> {
    if (!clickWizardNext()) throw new Error("ADP wizard Next button not found");
  }
}

export const adpApplyQuestionsScene = new AdpApplyQuestionsScene();
