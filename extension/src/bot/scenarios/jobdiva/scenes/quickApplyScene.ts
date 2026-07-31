import { assertQuestionAnswers } from "../../../answers";
import { requestAnswers } from "../../../contentRequests";
import { WithheldError } from "../../../errors";
import { loadPageAnswers, loadPageConfig, loadPageResume } from "../../../pageSession";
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
} from "../dom";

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
    const unanswered = questionFields.filter((f) => answers[f.id] == null);
    if (unanswered.length > 0) {
      if (!config.qaPath) throw new Error("Q&A path missing — quick apply has questions to answer");
      answers = await requestAnswers(config.applicationId, unanswered);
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
