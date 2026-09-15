import { assertQuestionAnswers, findAnswerForField } from "../../../answers";
import { requestAnswers } from "../../../contentRequests";
import { WithheldError } from "../../../errors";
import { loadPageAnswers, loadPageConfig, loadPageResume } from "../../../pageSession";
import type { BotFormField } from "../../../types";
import type { BotSceneHandler } from "../../base";
import {
  attachQuickApplyResume,
  clickSubmitApplicationButton,
  extractQuickApplyQuestionFields,
  fillQuickApplyForm,
  fillQuickApplyQuestions,
  fillConsentCheckboxes,
  hasQuickApplyResumeFileInput,
  hasSubmitApplicationButton,
  quickApplyFormValid,
  quickApplyResumeUploaded,
  toIsoDateValue,
} from "../dom";

function storedAnswerText(value: string | string[]): string {
  return Array.isArray(value) ? value[0] ?? "" : String(value);
}

function questionNeedsAnswer(
  field: BotFormField,
  answers: Record<string, string | string[]>
): boolean {
  const existing = findAnswerForField(field, answers);
  if (existing == null) return true;
  const text = storedAnswerText(existing);
  if (!text.trim()) return true;
  if (field.type === "date") return toIsoDateValue(text) == null;
  return false;
}

const VALIDATE_DELAY_MS = 2000;

/** Quick Apply modal — fill identity fields, upload resume, submit. */
export class JobdivaQuickApplyScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 8;

  async make(): Promise<void> {
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    // Accordion "My Application" modals use Add-to-expand sections with no file input.
    if (!quickApplyResumeUploaded() && !hasQuickApplyResumeFileInput()) {
      throw new WithheldError("JobDiva quick apply has no resume file input");
    }

    fillQuickApplyForm(config.profileDetail);
    fillConsentCheckboxes();

    let answers = { ...loadPageAnswers() };
    const questionFields = extractQuickApplyQuestionFields();
    const unanswered = questionFields.filter((field) => questionNeedsAnswer(field, answers));
    if (unanswered.length > 0) {
      if (!config.qaPath) throw new Error("Q&A path missing — quick apply has questions to answer");
      const feedback: Record<string, string> = {};
      for (const field of unanswered) {
        if (field.type !== "date") continue;
        const existing = findAnswerForField(field, answers);
        if (existing == null) continue;
        const text = storedAnswerText(existing).trim();
        if (!text) continue;
        feedback[field.id] =
          `"${text}" is not a valid date for this field. Use yyyy-mm-dd (e.g. 2026-09-29), never phrases like two weeks or immediately.`;
      }
      answers = await requestAnswers(config.applicationId, unanswered, feedback);
      assertQuestionAnswers(unanswered, answers);
    }
    fillQuickApplyQuestions(answers);

    if (quickApplyResumeUploaded()) return;

    const resume = loadPageResume();
    if (!resume) throw new Error("Resume missing — cannot upload to JobDiva");
    if (!attachQuickApplyResume(resume.dataBase64, resume.filename)) {
      throw new WithheldError("JobDiva resume file input not found");
    }
  }

  async validate(): Promise<boolean> {
    return quickApplyFormValid() && hasSubmitApplicationButton();
  }

  async next(): Promise<void> {
    if (!clickSubmitApplicationButton()) {
      throw new Error("JobDiva Submit Application button not found or disabled");
    }
  }
}

export const jobdivaQuickApplyScene = new JobdivaQuickApplyScene();
