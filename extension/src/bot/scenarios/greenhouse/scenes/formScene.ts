import { buildQuestionsPayload } from "../../../answers";
import { requestAnswers } from "../../../contentRequests";
import { loadPageAnswers, loadPageConfig, mergePageAnswers } from "../../../pageSession";
import type { BotFormField } from "../../../types";
import type { BotSceneHandler } from "../../base";
import { clickSubmit } from "../dom";
import { extractForm, fillForm, validateForm } from "../form";

const VALIDATE_DELAY_MS = 1500;

/** Greenhouse application form — extract, fill, validate, submit. */
export class GreenhouseFormScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 5;

  /** Fields extracted during make(), reused by validate() without re-extracting. */
  private fields: BotFormField[] = [];

  async make(): Promise<void> {
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    let answers = { ...loadPageAnswers() };

    const fields = await extractForm();
    this.fields = fields;
    console.log("[bot] extracted form fields", fields);

    const questionFields = fields.filter(
      (f) => f.source === "question" && answers[f.id] == null
    );
    if (questionFields.length > 0) {
      if (!config.qaPath) throw new Error("Q&A path missing — form has questions to answer");
      const raw = await requestAnswers(config.applicationId, buildQuestionsPayload(questionFields));
      answers = mergePageAnswers(raw);
    }

    await fillForm(answers, config.profileDetail, fields);
  }

  /** Ready to submit only when every required field already holds a value. */
  async validate(): Promise<boolean> {
    const { valid, missing } = validateForm(this.fields);
    if (!valid) console.log("[bot] form not yet valid — missing", missing);
    return valid;
  }

  async next(): Promise<void> {
    clickSubmit();
  }
}

export const greenhouseFormScene = new GreenhouseFormScene();
