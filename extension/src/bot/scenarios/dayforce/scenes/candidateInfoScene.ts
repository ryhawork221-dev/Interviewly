import { assertQuestionAnswers } from "../../../answers";
import { requestAnswers } from "../../../contentRequests";
import { loadPageAnswers, loadPageConfig, loadPageResume } from "../../../pageSession";
import { WithheldError } from "../../../errors";
import type { BotSceneHandler } from "../../base";
import {
  attachCoverLetterFile,
  attachResumeFile,
  clickApplicationNext,
  coverLetterIsSatisfied,
  extractWorkHistoryReasonFields,
  fillCandidateInfoForm,
  fillWorkHistoryReasonFields,
  hasAdvancedPastCandidateInfo,
  isApplicationNextEnabled,
  isCandidateInfoPage,
  isCoverLetterRequired,
  isReferencesRequired,
  missingRequiredCandidateFields,
  resumeIsSatisfied,
  resumeUploading,
} from "../dom";

const VALIDATE_DELAY_MS = 2500;

/** Candidate Info step — upload resume, fill required fields, click Next. */
export class DayforceCandidateInfoScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 30;

  async make(): Promise<void> {
    // SPA may advance before the runner re-detects the scene.
    if (hasAdvancedPastCandidateInfo()) return;

    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    if (!isCandidateInfoPage()) {
      console.log("[bot] candidate info make skipped — page not present");
      return;
    }

    if (isReferencesRequired()) {
      throw new WithheldError("Dayforce application requires References");
    }

    if (!resumeIsSatisfied()) {
      if (resumeUploading()) return;
      const resume = loadPageResume();
      if (resume?.dataBase64) {
        attachResumeFile(resume.dataBase64, resume.filename ?? "resume.pdf");
      }
      return;
    }

    if (isCoverLetterRequired() && !coverLetterIsSatisfied()) {
      const resume = loadPageResume();
      if (resume?.dataBase64) {
        // Reuse resume bytes as cover letter when a dedicated file isn't available.
        attachCoverLetterFile(resume.dataBase64, resume.filename ?? "cover-letter.pdf");
      }
      return;
    }

    await fillCandidateInfoForm(config.profileDetail, config.applicationResume);

    // Reason For Leaving is required on work-history rows but not in resume data — ask ChatGPT.
    const reasonFields = extractWorkHistoryReasonFields({ onlyInvalid: true });
    if (reasonFields.length === 0) return;

    let answers = { ...loadPageAnswers() };
    const unanswered = reasonFields.filter((field) => answers[field.id] == null);
    if (unanswered.length > 0) {
      if (!config.qaPath) throw new Error("Q&A path missing — form has questions to answer");
      console.log("[bot] work-history reason-for-leaving fields", unanswered);
      answers = await requestAnswers(config.applicationId, unanswered);
      assertQuestionAnswers(unanswered, answers);
    }

    await fillWorkHistoryReasonFields(answers);
  }

  async validate(): Promise<boolean> {
    // Already on questionnaire/submit/success — treat as done so next() can no-op.
    if (hasAdvancedPastCandidateInfo()) return true;

    if (!isCandidateInfoPage()) {
      console.log("[bot] candidate info page not ready");
      return false;
    }

    if (isReferencesRequired()) {
      throw new WithheldError("Dayforce application requires References");
    }

    if (!resumeIsSatisfied()) {
      console.log("[bot] form not yet valid — resume upload pending");
      return false;
    }

    if (!coverLetterIsSatisfied()) {
      console.log("[bot] form not yet valid — cover letter upload pending");
      return false;
    }

    const missing = missingRequiredCandidateFields();
    if (missing.length > 0) {
      console.log("[bot] form not yet valid — missing", missing);
      return false;
    }

    if (!isApplicationNextEnabled()) {
      console.log("[bot] form not yet valid — Next button disabled/missing");
      return false;
    }

    return true;
  }

  async next(): Promise<void> {
    if (hasAdvancedPastCandidateInfo()) return;
    if (!clickApplicationNext()) {
      throw new Error("Dayforce application Next button not found or disabled");
    }
  }
}

export const dayforceCandidateInfoScene = new DayforceCandidateInfoScene();
