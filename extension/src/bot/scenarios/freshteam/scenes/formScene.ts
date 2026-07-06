import { assertQuestionAnswers, buildQuestionsPayload } from "../../../answers";
import { requestAnswers } from "../../../contentRequests";
import { loadPageAnswers, loadPageConfig, mergePageAnswers } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import {
  clickSubmitApplication,
  fillProfileFields,
  getForm,
  hasRecaptcha,
  hasSubmitApplicationButton,
  recaptchaTokenPresent,
} from "../dom";
import { extractForm, fillForm, validateForm } from "../form";

const VALIDATE_DELAY_MS = 2000;

/** Freshteam application form — extract, fill, wait for captcha, submit. */
export class FreshteamFormScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 60;

  async make(): Promise<void> {
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    const form = getForm();
    if (!form) throw new Error("Freshteam form not found");

    fillProfileFields(config.profileDetail);

    let answers = { ...loadPageAnswers() };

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
    if (!valid) {
      console.log("[bot] form not yet valid — missing", missing);
      return false;
    }

    if (hasRecaptcha() && !recaptchaTokenPresent()) {
      console.log("[bot] form not yet valid — recaptcha token missing");
      return false;
    }

    if (!hasSubmitApplicationButton()) {
      console.log("[bot] form not yet valid — submit button missing");
      return false;
    }

    return true;
  }

  async next(): Promise<void> {
    if (!clickSubmitApplication()) {
      throw new Error("Freshteam Submit Application button not found");
    }
  }
}

export const freshteamFormScene = new FreshteamFormScene();
