import { assertQuestionAnswers, buildQuestionsPayload } from "../../../answers";
import { requestAnswers } from "../../../contentRequests";
import { loadPageAnswers, loadPageConfig, mergePageAnswers } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import { clickApply, fillProfileFields, getFormRoot } from "../dom";
import { extractForm, fillForm, validateForm } from "../form";

const VALIDATE_DELAY_MS = 2000;

/** Gem application form — extract, fill, validate, submit. */
export class GemFormScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 5;

  async make(): Promise<void> {
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    const root = getFormRoot();
    if (!root) throw new Error("Gem apply form not found");

    fillProfileFields(root, config.profileDetail);

    let answers = { ...loadPageAnswers() };

    const fields = await extractForm({ loadSelectOptions: true, onlyInvalid: true });
    if (fields.length === 0) {
      console.log("[bot] no invalid fields to fill");
      return;
    }
    console.log("[bot] invalid fields to fill", fields);

    const questionFields = fields.filter(
      (f) => f.source === "question" && answers[f.id] == null
    );
    if (questionFields.length > 0) {
      if (!config.qaPath) throw new Error("Q&A path missing — form has questions to answer");
      const raw = await requestAnswers(config.applicationId, buildQuestionsPayload(questionFields));
      answers = mergePageAnswers(raw);
      assertQuestionAnswers(questionFields, answers);
    }

    await fillForm(answers, config.profileDetail, fields);
  }

  async validate(): Promise<boolean> {
    const fields = await extractForm({ loadSelectOptions: false });
    if (fields.length === 0) {
      console.log("[bot] form not ready — no required fields extracted yet");
      return false;
    }
    const { valid, missing } = validateForm(fields);
    if (!valid) console.log("[bot] form not yet valid — missing", missing);
    return valid;
  }

  async next(): Promise<void> {
    clickApply();
  }
}

export const gemFormScene = new GemFormScene();
