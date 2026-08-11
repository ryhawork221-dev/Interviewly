import { assertQuestionAnswers } from "../../../answers";
import { requestAnswers } from "../../../contentRequests";
import { loadPageAnswers, loadPageConfig } from "../../../pageSession";
import { sleep } from "../../../util";
import type { BotSceneHandler } from "../../base";
import {
  clickSubmitApplication,
  hasRecaptcha,
  hasSubmitApplicationButton,
  recaptchaTokenPresent,
} from "../dom";
import { extractForm, fillForm, validateForm } from "../form";

const VALIDATE_DELAY_MS = 2000;
/** Wait for BambooHR to mount conditional / dependent sub-fields after a fill. */
const SUBFIELD_REVEAL_DELAY_MS = 500;
/** Max extract→answer→fill cycles when answers reveal follow-up fields. */
const MAX_FILL_PASSES = 5;

/** BambooHR application form — extract, fill, wait for captcha, submit. */
export class BamboohrFormScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 60;

  async make(): Promise<void> {
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    let answers = { ...loadPageAnswers() };
    const knownIds = new Set(Object.keys(answers));

    // Multiple passes: answering a field can reveal dependent sub-fields (Other→specify,
    // Yes→details, cascading questions, validation-only follow-ups, etc.).
    for (let pass = 0; pass < MAX_FILL_PASSES; pass++) {
      const fields = await extractForm({ loadSelectOptions: true, onlyInvalid: true });
      if (fields.length === 0) {
        if (pass === 0) console.log("[bot] no invalid fields to fill");
        return;
      }
      console.log(`[bot] invalid fields to fill (pass ${pass + 1})`, fields);

      const questionFields = fields.filter(
        (field) => field.source === "question" && answers[field.id] == null
      );
      if (questionFields.length > 0) {
        if (!config.qaPath) throw new Error("Q&A path missing — form has questions to answer");
        answers = await requestAnswers(config.applicationId, questionFields);
        assertQuestionAnswers(questionFields, answers);
        for (const field of questionFields) knownIds.add(field.id);
      }

      await fillForm(answers, config.profileDetail, fields);
      await sleep(SUBFIELD_REVEAL_DELAY_MS);

      const remaining = await extractForm({ loadSelectOptions: false, onlyInvalid: true });
      if (remaining.length === 0) return;

      const newQuestions = remaining.filter(
        (field) => field.source === "question" && !knownIds.has(field.id) && answers[field.id] == null
      );
      if (newQuestions.length > 0) {
        console.log("[bot] newly appeared sub-fields", newQuestions);
        for (const field of newQuestions) knownIds.add(field.id);
        continue;
      }

      const stillMissingAnswers = remaining.filter(
        (field) => field.source === "question" && answers[field.id] == null
      );
      if (stillMissingAnswers.length > 0) {
        // Invalid fields we somehow lack answers for — continue to request them.
        console.log("[bot] unanswered invalid fields remain", stillMissingAnswers);
        continue;
      }

      // Remaining invalid fields already have answers — retry fill on the next pass.
      console.log("[bot] retrying fill for still-invalid fields with answers", remaining);
    }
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
      throw new Error("BambooHR Submit Application button not found");
    }
  }
}

export const bamboohrFormScene = new BamboohrFormScene();
