import { assertQuestionAnswers, buildQuestionsPayload } from "../../../answers";
import { requestAnswers } from "../../../contentRequests";
import { loadPageAnswers, loadPageConfig, mergePageAnswers } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import { clickAutomationButton, dismissWorkdayErrorHeadings } from "../dom";
import {
  extractQuestionsForm,
  fillQuestionsForm,
  hasApplicationQuestionsPage,
  validateQuestionsForm,
} from "../questionsForm";

const VALIDATE_DELAY_MS = 2000;

/** Workday application questions (primary/secondary) — extract, ChatGPT, fill, continue. */
export class WorkdayApplicationQuestionsScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 8;

  async make(): Promise<void> {
    if (!hasApplicationQuestionsPage()) return;

    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    let answers = { ...loadPageAnswers() };

    const fields = await extractQuestionsForm({ loadSelectOptions: true, onlyInvalid: true });
    if (fields.length === 0) {
      console.log("[bot] workday applicationQuestions make — no invalid fields");
      return;
    }
    console.log("[bot] workday applicationQuestions make — fields to fill", fields);

    const unanswered = fields.filter((f) => answers[f.id] == null);
    if (unanswered.length > 0) {
      if (!config.qaPath) throw new Error("Q&A path missing — application questions need answers");
      const raw = await requestAnswers(
        config.applicationId,
        buildQuestionsPayload(unanswered)
      );
      answers = mergePageAnswers(raw);
      assertQuestionAnswers(unanswered, answers);
    }

    await fillQuestionsForm(answers, fields);
  }

  async validate(): Promise<boolean> {
    await dismissWorkdayErrorHeadings();
    const { valid, missing } = await validateQuestionsForm();
    if (!valid) console.log("[bot] workday applicationQuestions validate — missing", missing);
    return valid;
  }

  async next(): Promise<void> {
    console.log("[bot] workday applicationQuestions next — clicking Save and Continue");
    if (!clickAutomationButton("pageFooterNextButton")) {
      throw new Error("Workday Save and Continue button not found");
    }
  }
}

export const workdayApplicationQuestionsScene = new WorkdayApplicationQuestionsScene();
