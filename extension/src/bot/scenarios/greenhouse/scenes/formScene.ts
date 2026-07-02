import { sleep } from "@/bot/util";
import { buildQuestionsPayload } from "../../../answers";
import { requestAnswers } from "../../../contentRequests";
import { loadPageAnswers, loadPageConfig, mergePageAnswers } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import { clickSubmit } from "../dom";
import { extractForm, fillForm, validateForm } from "../form";

const VALIDATE_DELAY_MS = 2000;

/** Greenhouse application form — extract, fill, validate, submit. */
export class GreenhouseFormScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 5;

  async make(): Promise<void> {
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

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
    }

    await fillForm(answers, config.profileDetail, fields);
  }

  /** Ready to submit only when required fields exist and are filled in the DOM. */
  async validate(): Promise<boolean> {
    const delay = this.validateDelayMs ?? 0;
    if (delay > 0) await sleep(delay);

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
    clickSubmit();
  }
}

export const greenhouseFormScene = new GreenhouseFormScene();
