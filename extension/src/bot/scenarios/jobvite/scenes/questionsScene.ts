import { assertQuestionAnswers } from "../../../answers";
import { requestAnswers } from "../../../contentRequests";
import { loadPageAnswers, loadPageConfig } from "../../../pageSession";
import type { BotFormField } from "../../../types";
import type { BotSceneHandler } from "../../base";
import { clickVisiblePrimaryAction, findVisiblePrimaryAction, sleep } from "../dom";
import {
  extractQuestions,
  fillQuestions,
  isLocallyFilledQuestionField,
  needsChatGptAnswer,
  validateQuestions,
} from "../questions";

const VALIDATE_DELAY_MS = 2000;
const CONDITIONAL_PASSES = 4;
const CONDITIONAL_WAIT_MS = 500;

function asQuestionFields(fields: BotFormField[]): BotFormField[] {
  return fields.map((field) =>
    field.source === "profile" ? { ...field, source: "question" as const } : field
  );
}

/** Prescreen / questions step — answer required fields, then Send Application. */
export class JobviteQuestionsScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 10;

  async make(): Promise<void> {
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    let answers = { ...loadPageAnswers() };

    for (let pass = 0; pass < CONDITIONAL_PASSES; pass++) {
      let fields = extractQuestions({ onlyInvalid: true, answers, loadSelectOptions: true });
      if (fields.length === 0) {
        if (pass === 0) console.log("[bot] no invalid Jobvite questions to fill");
        return;
      }

      const localFields = fields.filter(isLocallyFilledQuestionField);
      if (localFields.length > 0) {
        await fillQuestions(answers, localFields);
        answers = { ...loadPageAnswers() };
        await sleep(CONDITIONAL_WAIT_MS);
        fields = extractQuestions({ onlyInvalid: true, answers, loadSelectOptions: true });
        if (fields.length === 0) return;
      }

      const questionFields = asQuestionFields(
        fields.filter((field) => needsChatGptAnswer(field, answers))
      );

      if (questionFields.length > 0) {
        if (!config.qaPath) throw new Error("Q&A path missing — form has questions to answer");
        answers = await requestAnswers(config.applicationId, questionFields);
        assertQuestionAnswers(questionFields, answers);
      }

      const chatgptIds = new Set(questionFields.map((field) => field.id));
      const fillFields = fields.map((field) =>
        chatgptIds.has(field.id) ? { ...field, source: "question" as const } : field
      );

      console.log(`[bot] Jobvite question fields to fill (pass ${pass + 1})`, fillFields);
      await fillQuestions(answers, fillFields);
      answers = { ...loadPageAnswers() };
      await sleep(CONDITIONAL_WAIT_MS);

      const remaining = extractQuestions({ onlyInvalid: true, answers });
      if (remaining.length === 0) return;

      const remainingIds = new Set(remaining.map((field) => field.id));
      const priorIds = new Set(fields.map((field) => field.id));
      const unlockedNew = remaining.some((field) => !priorIds.has(field.id));
      const madeProgress = fields.some((field) => !remainingIds.has(field.id));
      if (!unlockedNew && !madeProgress) return;
    }
  }

  async validate(): Promise<boolean> {
    const answers = loadPageAnswers();
    const fields = extractQuestions({ answers, loadSelectOptions: false });
    if (fields.length === 0) {
      // A prescreen can be entirely optional. Empty extract is valid once
      // Send Application is on the page; keep waiting only if the step isn't ready.
      if (!findVisiblePrimaryAction()) {
        console.log("[bot] questions not ready — no required fields extracted yet");
        return false;
      }
      return true;
    }

    const { valid, missing } = validateQuestions(fields, answers);
    if (!valid) {
      console.log("[bot] questions not yet valid — missing", missing);
      return false;
    }

    if (!findVisiblePrimaryAction()) {
      console.log("[bot] questions not yet valid — Send Application missing");
      return false;
    }

    return true;
  }

  async next(): Promise<void> {
    if (!clickVisiblePrimaryAction()) {
      throw new Error("Jobvite Send Application button not found");
    }
  }
}

export const jobviteQuestionsScene = new JobviteQuestionsScene();
