import { buildQuestionsPayload, assertQuestionAnswers } from "../../../answers";
import { requestAnswers } from "../../../contentRequests";
import { loadPageAnswers, loadPageConfig, mergePageAnswers, removePageAnswers } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import {
  clearFieldsWithErrors,
  clickSubmitApplication,
  fillProfileFields,
  getForm,
  hasRecaptcha,
  recaptchaTokenPresent,
  removeFieldErrorNodes,
} from "../dom";
import { extractForm, fillForm, validateForm } from "../form";

const VALIDATE_DELAY_MS = 2000;

/** ApplyToJob application form — extract, fill, wait for captcha, submit. */
export class ApplyToJobFormScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 60;

  async make(): Promise<void> {
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    const form = getForm();
    if (!form) throw new Error("ApplyToJob form not found");

    fillProfileFields(config.profileDetail);

    let answers = { ...loadPageAnswers() };

    const fieldErrors = clearFieldsWithErrors();
    if (Object.keys(fieldErrors).length > 0) {
      console.log("[bot] clearing fields with validation errors", fieldErrors);
      removeFieldErrorNodes();
      removePageAnswers(Object.keys(fieldErrors));
      for (const id of Object.keys(fieldErrors)) delete answers[id];
    }

    const fields = await extractForm({ loadSelectOptions: true, onlyInvalid: true });
    if (fields.length === 0) {
      console.log("[bot] no invalid fields to fill");
      return;
    }
    console.log("[bot] invalid fields to fill", fields);

    const questionFields = fields.filter(
      (field) => field.source === "question" && answers[field.id] == null
    );
    if (questionFields.length > 0) {
      if (!config.qaPath) throw new Error("Q&A path missing — form has questions to answer");
      const feedback = Object.fromEntries(
        questionFields
          .filter((field) => fieldErrors[field.id])
          .map((field) => [field.id, fieldErrors[field.id] as string])
      );
      const raw = await requestAnswers(
        config.applicationId,
        buildQuestionsPayload(questionFields, feedback)
      );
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
    if (!valid) {
      console.log("[bot] form not yet valid — missing", missing);
      return false;
    }

    if (hasRecaptcha() && !recaptchaTokenPresent()) {
      console.log("[bot] form not yet valid — recaptcha token missing");
      return false;
    }

    return true;
  }

  async next(): Promise<void> {
    clickSubmitApplication();
  }
}

export const applyToJobFormScene = new ApplyToJobFormScene();
