import { assertQuestionAnswers, findAnswerForField } from "../../../answers";
import { requestAnswers } from "../../../contentRequests";
import { loadPageAnswers, loadPageConfig } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import { clickOcButton, isFooterButtonEnabled, sleep } from "../dom";
import { extractQuestions, fillQuestions, isLocallyFilledQuestionField, validateQuestions } from "../questions";

const VALIDATE_DELAY_MS = 2000;
/** Parent answers can unlock nested follow-up questions that must be filled next. */
const CONDITIONAL_PASSES = 5;
const CONDITIONAL_WAIT_MS = 600;

/** Preliminary questions — answer required screening questions, check consent, submit. */
export class SmartrecruitersPreliminaryQuestionsScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 10;

  async make(): Promise<void> {
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    let answers = { ...loadPageAnswers() };

    for (let pass = 0; pass < CONDITIONAL_PASSES; pass++) {
      let fields = extractQuestions({ onlyInvalid: true, answers });
      if (fields.length === 0) {
        if (pass === 0) console.log("[bot] no invalid preliminary questions to fill");
        return;
      }

      const localFields = fields.filter(isLocallyFilledQuestionField);
      if (localFields.length > 0) {
        await fillQuestions(answers, localFields);
        answers = { ...loadPageAnswers() };
        await sleep(CONDITIONAL_WAIT_MS);
        continue;
      }

      const questionFields = fields.filter((field) => {
        if (isLocallyFilledQuestionField(field)) return false;
        const stored = findAnswerForField(field, answers);
        return stored == null || String(stored).trim() === "";
      });

      if (questionFields.length > 0) {
        if (!config.qaPath) throw new Error("Q&A path missing — form has questions to answer");
        answers = await requestAnswers(config.applicationId, questionFields);
        assertQuestionAnswers(questionFields, answers);
      }

      console.log(`[bot] preliminary fields to fill (pass ${pass + 1})`, fields);
      await fillQuestions(answers, fields);
      answers = { ...loadPageAnswers() };

      // Wait for conditional sub-questions that mount after parent answers (e.g. relocate follow-ups).
      await sleep(CONDITIONAL_WAIT_MS);

      const remaining = extractQuestions({ onlyInvalid: true, answers });
      if (remaining.length === 0) return;

      const remainingIds = new Set(remaining.map((field) => field.id));
      const priorIds = new Set(fields.map((field) => field.id));
      const unlockedNew = remaining.some((field) => !priorIds.has(field.id));
      const madeProgress = fields.some((field) => !remainingIds.has(field.id));
      if (!unlockedNew && !madeProgress) {
        // Same unresolved set — let validate/retry handle leftover failures.
        return;
      }
    }
  }

  async validate(): Promise<boolean> {
    const answers = loadPageAnswers();
    const fields = extractQuestions({ answers });
    if (fields.length === 0) {
      console.log("[bot] preliminary questions not ready — no required fields extracted yet");
      return false;
    }

    const { valid, missing } = validateQuestions(fields, answers);
    if (!valid) {
      console.log("[bot] preliminary questions not yet valid — missing", missing);
      return false;
    }

    if (!isFooterButtonEnabled("footer-submit")) {
      console.log("[bot] preliminary questions not yet valid — Submit button disabled");
      return false;
    }

    return true;
  }

  async next(): Promise<void> {
    if (!clickOcButton("footer-submit")) {
      throw new Error("SmartRecruiters Submit button not found");
    }
  }
}

export const smartrecruitersPreliminaryQuestionsScene =
  new SmartrecruitersPreliminaryQuestionsScene();
