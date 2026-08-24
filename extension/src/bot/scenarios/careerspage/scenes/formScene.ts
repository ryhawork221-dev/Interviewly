import { assertQuestionAnswers } from "../../../answers";
import { requestAnswers } from "../../../contentRequests";
import { WithheldError } from "../../../errors";
import { loadPageAnswers, loadPageConfig } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import {
  acceptTermsIfPresent,
  clickSubmit,
  submitButtonReady,
  termsAccepted,
} from "../dom";
import { extractForm, fillForm, validateForm } from "../form";

const VALIDATE_DELAY_MS = 2000;
const MAX_NEXT_ATTEMPTS = 3;

/** careers-page.com application form — extract, fill, validate, submit. */
export class CareersPageFormScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 5;

  private nextAttempts = 0;

  async make(): Promise<void> {
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    let answers = { ...loadPageAnswers() };

    const fields = await extractForm({ loadSelectOptions: true, onlyInvalid: true });
    if (fields.length === 0) {
      console.log("[bot] no invalid fields to fill");
      acceptTermsIfPresent();
      return;
    }
    console.log("[bot] invalid fields to fill", fields);

    const questionFields = fields.filter(
      (field) => field.source === "question" && answers[field.id] == null
    );
    if (questionFields.length > 0) {
      if (!config.qaPath) throw new Error("Q&A path missing — form has questions to answer");
      answers = await requestAnswers(config.applicationId, questionFields);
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

    if (!termsAccepted()) {
      console.log("[bot] form not yet valid — terms not accepted");
      return false;
    }

    if (!submitButtonReady()) {
      console.log("[bot] form not yet valid — submit button missing or disabled");
      return false;
    }

    return true;
  }

  async next(): Promise<void> {
    this.nextAttempts++;
    if (this.nextAttempts > MAX_NEXT_ATTEMPTS) {
      throw new WithheldError(`careers-page submit failed after ${MAX_NEXT_ATTEMPTS} attempts`);
    }
    if (!clickSubmit()) {
      throw new WithheldError("careers-page submit button not found");
    }
  }
}

export const careersPageFormScene = new CareersPageFormScene();
