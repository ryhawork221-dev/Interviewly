import { assertQuestionAnswers, buildQuestionsPayload } from "../../../answers";
import { requestAnswers } from "../../../contentRequests";
import { loadPageAnswers, loadPageConfig, mergePageAnswers } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import { clickWizardNext } from "../dom";
import {
  extractQuestionsForm,
  fillQuestionsForm,
  hasQuestionsStep,
  validateQuestionsForm,
} from "../questionsForm";

const VALIDATE_DELAY_MS = 2000;

/** ADP apply wizard — screening questions step. */
export class AdpApplyQuestionsScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 8;

  async make(): Promise<void> {
    if (!hasQuestionsStep()) return;

    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    let answers = { ...loadPageAnswers() };
    const fields = await extractQuestionsForm({ loadSelectOptions: true, onlyInvalid: true });
    if (fields.length === 0) return;

    const questionFields = fields.filter(
      (field) => field.source === "question" && answers[field.id] == null && answers[field.label] == null
    );
    if (questionFields.length > 0) {
      if (!config.qaPath) throw new Error("Q&A path missing — ADP form has questions to answer");
      const raw = await requestAnswers(config.applicationId, buildQuestionsPayload(questionFields));
      answers = mergePageAnswers(raw);
      assertQuestionAnswers(questionFields, answers);
    }

    await fillQuestionsForm(answers, config.profileDetail, fields);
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
