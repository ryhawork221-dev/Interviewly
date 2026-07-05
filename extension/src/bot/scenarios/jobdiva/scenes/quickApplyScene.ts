import { assertQuestionAnswers, buildQuestionsPayload } from "../../../answers";
import { requestAnswers } from "../../../contentRequests";
import { loadPageAnswers, loadPageConfig, loadPageResume, mergePageAnswers } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import {
  attachQuickApplyResume,
  clickSubmitApplicationButton,
  extractQuickApplyQuestionFields,
  fillQuickApplyForm,
  fillQuickApplyQuestions,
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

    fillQuickApplyForm(config.profileDetail);

    let answers = { ...loadPageAnswers() };
    const questionFields = extractQuickApplyQuestionFields();
    const unanswered = questionFields.filter((f) => answers[f.id] == null);
    if (unanswered.length > 0) {
      if (!config.qaPath) throw new Error("Q&A path missing — quick apply has questions to answer");
      const raw = await requestAnswers(config.applicationId, buildQuestionsPayload(unanswered));
      answers = mergePageAnswers(raw);
      assertQuestionAnswers(unanswered, answers);
    }
    fillQuickApplyQuestions(answers);

    if (quickApplyResumeUploaded()) return;

    const resume = loadPageResume();
    if (!resume) throw new Error("Resume missing — cannot upload to JobDiva");
    if (!attachQuickApplyResume(resume.dataBase64, resume.filename)) {
      throw new Error("JobDiva resume file input not found");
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
