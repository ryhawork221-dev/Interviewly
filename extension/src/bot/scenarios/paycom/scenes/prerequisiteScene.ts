import { assertQuestionAnswers } from "../../../answers";
import { requestAnswers } from "../../../contentRequests";
import { loadPageAnswers, loadPageConfig } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import { clickPrerequisiteNext, isPrerequisitePage } from "../dom";
import { extractForm, fillForm, validateForm } from "../form";

const VALIDATE_DELAY_MS = 800;

/** Minimum-requirements step ("Let's Get Started!") before the full application. */
export class PaycomPrerequisiteScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 20;

  async make(): Promise<void> {
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    let answers = { ...loadPageAnswers() };

    const fields = await extractForm({ onlyInvalid: true });
    if (fields.length === 0) {
      console.log("[bot] paycom prerequisite — no invalid fields to fill");
      return;
    }
    console.log("[bot] paycom prerequisite invalid fields", fields);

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
    if (!isPrerequisitePage()) return false;

    const fields = await extractForm();
    if (fields.length === 0) {
      console.log("[bot] paycom prerequisite — no required fields extracted yet");
      return false;
    }

    const { valid, missing } = validateForm(fields);
    if (!valid) {
      console.log("[bot] paycom prerequisite not yet valid — missing", missing);
      return false;
    }

    return true;
  }

  async next(): Promise<void> {
    if (!clickPrerequisiteNext()) {
      throw new Error("Paycom prerequisite Next button not found");
    }
  }
}

export const paycomPrerequisiteScene = new PaycomPrerequisiteScene();
