import { assertQuestionAnswers } from "../../../answers";
import { requestAnswers } from "../../../contentRequests";
import { loadPageAnswers, loadPageConfig } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import {
  clickApplicationNext,
  disabilityNoOptionSelected,
  eeoQuestionnaireComplete,
  fillDisabilityNoOption,
  fillEeoQuestionnaire,
  fillVeteranNotProtectedOption,
  hasAdvancedPastQuestionnaire,
  hasDisabilityQuestionnaireForm,
  hasEeoQuestionnaireForm,
  hasVeteranQuestionnaireForm,
  isApplicationNextEnabled,
  isQuestionnairePage,
  questionnaireProgressText,
  sleep,
  veteranNotProtectedOptionSelected,
} from "../dom";
import { extractForm, fillForm, validateForm } from "../form";

const VALIDATE_DELAY_MS = 2000;
/** Parent answers can unlock follow-up comment fields that must be filled next. */
const CONDITIONAL_PASSES = 5;
const CONDITIONAL_WAIT_MS = 600;

/**
 * Questionnaire step (may span multiple sub-pages, e.g. "Questionnaire 1 of 4").
 * Same scene handler re-runs after Next until Submit/other scenes take over.
 */
export class DayforceQuestionnaireScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 30;

  async make(): Promise<void> {
    if (hasAdvancedPastQuestionnaire()) return;

    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    if (!isQuestionnairePage()) {
      console.log("[bot] questionnaire make skipped — page not present");
      return;
    }

    // OFCCP disability form — always select "No disability" (not ChatGPT).
    if (hasDisabilityQuestionnaireForm()) {
      fillDisabilityNoOption();
    }

    // VEVRAA veteran form — prefer "not a protected veteran", else last option.
    if (hasVeteranQuestionnaireForm()) {
      fillVeteranNotProtectedOption();
    }

    // EEO form — race White / gender Male (else last option).
    if (hasEeoQuestionnaireForm()) {
      await fillEeoQuestionnaire();
    }

    let answers = { ...loadPageAnswers() };

    for (let pass = 0; pass < CONDITIONAL_PASSES; pass++) {
      const fields = await extractForm({ onlyInvalid: true, loadSelectOptions: true });
      if (fields.length === 0) {
        if (pass === 0) {
          console.log(
            "[bot] no invalid questionnaire fields to fill",
            questionnaireProgressText() || "(no progress)"
          );
        }
        return;
      }

      console.log(
        `[bot] questionnaire fields to fill (pass ${pass + 1})`,
        questionnaireProgressText(),
        fields
      );

      const questionFields = fields.filter(
        (field) => field.source === "question" && answers[field.id] == null
      );
      if (questionFields.length > 0) {
        if (!config.qaPath) throw new Error("Q&A path missing — form has questions to answer");
        answers = await requestAnswers(config.applicationId, questionFields);
        assertQuestionAnswers(questionFields, answers);
      }

      await fillForm(answers, config.profileDetail, fields);
      answers = { ...loadPageAnswers() };

      // Wait for conditional follow-ups (e.g. Yes → "Enter Additional Comments Here").
      await sleep(CONDITIONAL_WAIT_MS);

      const remaining = await extractForm({ onlyInvalid: true, loadSelectOptions: false });
      if (remaining.length === 0) return;

      const remainingIds = new Set(remaining.map((field) => field.id));
      const priorIds = new Set(fields.map((field) => field.id));
      const unlockedNew = remaining.some((field) => !priorIds.has(field.id));
      const madeProgress = fields.some((field) => !remainingIds.has(field.id));
      if (!unlockedNew && !madeProgress) return;
    }
  }

  async validate(): Promise<boolean> {
    if (hasAdvancedPastQuestionnaire()) return true;

    if (!isQuestionnairePage()) {
      console.log("[bot] questionnaire page not ready");
      return false;
    }

    if (hasDisabilityQuestionnaireForm() && !disabilityNoOptionSelected()) {
      console.log("[bot] questionnaire not yet valid — disability option not selected");
      return false;
    }

    if (hasVeteranQuestionnaireForm() && !veteranNotProtectedOptionSelected()) {
      console.log("[bot] questionnaire not yet valid — veteran option not selected");
      return false;
    }

    if (hasEeoQuestionnaireForm() && !eeoQuestionnaireComplete()) {
      console.log("[bot] questionnaire not yet valid — EEO race/gender not selected");
      return false;
    }

    const fields = await extractForm({ loadSelectOptions: false });
    if (fields.length === 0) {
      // Empty / OFCCP/EEO-only page with Next enabled — allow advance.
      if (isApplicationNextEnabled()) return true;
      console.log("[bot] questionnaire not ready — no questions extracted yet");
      return false;
    }

    const { valid, missing } = validateForm(fields);
    if (!valid) {
      console.log("[bot] questionnaire not yet valid — missing", missing);
      return false;
    }

    if (!isApplicationNextEnabled()) {
      console.log("[bot] questionnaire not yet valid — Next button disabled/missing");
      return false;
    }

    return true;
  }

  async next(): Promise<void> {
    if (hasAdvancedPastQuestionnaire()) return;
    if (!clickApplicationNext()) {
      throw new Error("Dayforce questionnaire Next button not found or disabled");
    }
  }
}

export const dayforceQuestionnaireScene = new DayforceQuestionnaireScene();
