import { assertQuestionAnswers, buildQuestionsPayload } from "../../../answers";
import { requestAnswers } from "../../../contentRequests";
import { loadPageAnswers, loadPageConfig, loadPageResume, mergePageAnswers } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import {
  attachResumeFile,
  clickApply,
  coverLetterUploadComplete,
  coverLetterUploadPending,
  fillProfileFields,
  fillProfileLocation,
  fillSmsOptInNo,
  getForm,
  isApplyButtonEnabled,
  isCoverLetterRequired,
  resumeUploadComplete,
  resumeUploadPending,
} from "../dom";
import { extractForm, fillForm, validateForm } from "../form";

const VALIDATE_DELAY_MS = 2500;

/** Rippling application form — upload resume first, then fill and submit. */
export class RipplingFormScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 30;

  async make(): Promise<void> {
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    const form = getForm();
    if (!form) throw new Error("Rippling apply form not found");

    if (!resumeUploadComplete()) {
      const resume = loadPageResume();
      if (resume?.dataBase64) {
        attachResumeFile(resume.dataBase64, resume.filename ?? "resume.pdf");
      }
      return;
    }

    fillProfileFields(config.profileDetail);
    await fillProfileLocation(config.profileDetail);
    fillSmsOptInNo();

    let answers = { ...loadPageAnswers() };

    const fields = await extractForm({ onlyInvalid: true });
    if (fields.length === 0) {
      console.log("[bot] no invalid fields to fill");
      return;
    }
    console.log("[bot] invalid fields to fill", fields);

    const questionFields = fields.filter(
      (field) => field.source === "question" && answers[field.id] == null
    );
    if (questionFields.length > 0) {
      if (!config.qaPath) throw new Error("Q&A path missing — form has questions to answer");
      const raw = await requestAnswers(config.applicationId, buildQuestionsPayload(questionFields));
      answers = mergePageAnswers(raw);
      assertQuestionAnswers(questionFields, answers);
    }

    await fillForm(answers, config.profileDetail, fields);
  }

  async validate(): Promise<boolean> {
    if (resumeUploadPending()) {
      console.log("[bot] form not yet valid — resume upload in progress");
      return false;
    }
    if (!resumeUploadComplete()) {
      console.log("[bot] form not yet valid — resume upload pending");
      return false;
    }

    if (isCoverLetterRequired()) {
      if (coverLetterUploadPending()) {
        console.log("[bot] form not yet valid — cover letter upload in progress");
        return false;
      }
      if (!coverLetterUploadComplete()) {
        console.log("[bot] form not yet valid — cover letter upload pending");
        return false;
      }
    }

    const fields = await extractForm({ loadSelectOptions: false });
    if (fields.length === 0) {
      console.log("[bot] form not ready — no required fields extracted yet");
      return false;
    }

    const { valid, missing } = validateForm(fields);
    if (!valid) {
      console.log("[bot] form not yet valid — missing", missing);
      return false;
    }

    if (!isApplyButtonEnabled()) {
      console.log("[bot] form not yet valid — Apply button disabled");
      return false;
    }

    return true;
  }

  async next(): Promise<void> {
    if (!clickApply()) {
      throw new Error("Rippling Apply button not found or disabled");
    }
  }
}

export const ripplingFormScene = new RipplingFormScene();
