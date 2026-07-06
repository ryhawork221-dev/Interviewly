import { assertQuestionAnswers, buildQuestionsPayload } from "../../../answers";
import { requestAnswers } from "../../../contentRequests";
import { loadPageAnswers, loadPageConfig, mergePageAnswers } from "../../../pageSession";
import { sleep } from "../../../util";
import type { BotSceneHandler } from "../../base";
import { clickSubmit, getFormRoot, hasFormCorrectionAlert } from "../dom";
import { extractForm, fillForm, fillProfileFields, validateForm } from "../form";

const VALIDATE_DELAY_MS = 2000;
/** Fields sync into the form state asynchronously; pause before submitting. */
const PRE_SUBMIT_DELAY_MS = 1000;

/** Ashby application form — fill profile fields, answer questions, submit. */
export class AshbyFormScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 5;

  async make(): Promise<void> {
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    const root = getFormRoot();
    if (!root) throw new Error("Ashby apply form not found");

    await fillProfileFields(root, config.profileDetail);

    let answers = { ...loadPageAnswers() };

    const fields = await extractForm({ onlyInvalid: true });
    const invalidQuestionFields = fields.filter((f) => f.source === "question");
    const unansweredFields = invalidQuestionFields.filter((f) => answers[f.id] == null);

    if (fields.length === 0) {
      console.log("[bot] no invalid fields to fill");
      return;
    }
    if (unansweredFields.length > 0) {
      console.log("[bot] unanswered question fields", unansweredFields);
      if (!config.qaPath) throw new Error("Q&A path missing — form has questions to answer");
      const raw = await requestAnswers(config.applicationId, buildQuestionsPayload(unansweredFields));
      answers = mergePageAnswers(raw);
      assertQuestionAnswers(unansweredFields, answers);
    }

    console.log("[bot] invalid question fields to fill", invalidQuestionFields);
    await fillForm(answers, config.profileDetail, invalidQuestionFields);
  }

  /** Ready to submit only when required fields exist and are filled in the DOM. */
  async validate(): Promise<boolean> {
    const fields = await extractForm({ loadComboboxOptions: false });
    if (fields.length === 0) {
      console.log("[bot] form not ready — no required fields extracted yet");
      return false;
    }

    const { valid, missing } = validateForm(fields);
    if (!valid) console.log("[bot] form not yet valid — missing", missing);
    return valid;
  }

  async next(): Promise<void> {
    await sleep(PRE_SUBMIT_DELAY_MS);

    if (hasFormCorrectionAlert()) {
      console.log("[bot] form correction alert — reloading page");
      location.reload();
      return;
    }

    clickSubmit();
  }
}

export const ashbyFormScene = new AshbyFormScene();

