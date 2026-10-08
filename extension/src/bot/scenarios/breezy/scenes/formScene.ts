import { WithheldError } from "../../../errors";
import { assertQuestionAnswers } from "../../../answers";
import { requestAnswers } from "../../../contentRequests";
import { loadPageAnswers, loadPageConfig, loadPageResume } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import {
  attachResumeFile,
  clickContinue,
  clickSubmit,
  consentSectionComplete,
  eeocSectionComplete,
  ensureSalaryPeriodDefault,
  fillConsentSection,
  fillEeocSection,
  fillProfileFields,
  fillWorkAndEducationFromResume,
  getForm,
  isContinueButtonEnabled,
  isSubmitButtonEnabled,
  requiredFileQuestionLabels,
  requiredVideoQuestionLabels,
  resumeIsSatisfied,
} from "../dom";
import { extractForm, fillForm, validateForm, applyTemplateAnswers } from "../form";

const VALIDATE_DELAY_MS = 2500;

/** Breezy application form — upload resume first, fill required fields, submit. */
export class BreezyFormScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 30;

  async make(): Promise<void> {
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    const form = getForm();
    if (!form) throw new Error("Breezy apply form not found");

    if (!resumeIsSatisfied()) {
      const resume = loadPageResume();
      if (resume?.dataBase64) {
        attachResumeFile(resume.dataBase64, resume.filename ?? "resume.pdf");
      }
      return;
    }

    fillProfileFields(config.profileDetail);
    await fillWorkAndEducationFromResume(config.applicationResume);

    // Don't click Continue in the same cycle we just checked EEOC/consent —
    // Angular needs a digest before nextSection() will accept them.
    const eeocReady = eeocSectionComplete();
    const consentReady = consentSectionComplete();
    fillEeocSection();
    fillConsentSection();

    const fileLabels = requiredFileQuestionLabels(form);
    if (fileLabels.length > 0) {
      throw new WithheldError(
        `Breezy form requires a file upload (cannot auto-fill): ${fileLabels[0]}`
      );
    }

    const videoLabels = requiredVideoQuestionLabels(form);
    if (videoLabels.length > 0) {
      throw new WithheldError(
        `Breezy form requires a video response (cannot auto-fill): ${videoLabels[0]}`
      );
    }

    let answers = { ...loadPageAnswers() };

    const fields = await extractForm({ onlyInvalid: true, loadSelectOptions: true });
    if (fields.length === 0) {
      console.log("[bot] no invalid fields to fill");
      ensureSalaryPeriodDefault();
      fillEeocSection();
      fillConsentSection();
      // Multi-step: Continue is visible and Submit is hidden until the last section.
      if (eeocReady && consentReady && isContinueButtonEnabled()) {
        console.log("[bot] current section complete — clicking Continue");
        clickContinue();
      }
      return;
    }
    console.log("[bot] invalid fields to fill", fields);

    answers = applyTemplateAnswers(fields, config.profileDetail, answers);

    const questionFields = fields.filter(
      (field) =>
        field.source === "question" &&
        field.type !== "file" &&
        answers[field.id] == null
    );
    if (questionFields.length > 0) {
      if (!config.qaPath) throw new Error("Q&A path missing — form has questions to answer");
      answers = await requestAnswers(config.applicationId, questionFields);
      assertQuestionAnswers(questionFields, answers);
    }

    await fillForm(answers, config.profileDetail, fields);
    ensureSalaryPeriodDefault();
    fillEeocSection();
    fillConsentSection();
  }

  async validate(): Promise<boolean> {
    if (!resumeIsSatisfied()) {
      console.log("[bot] form not yet valid — resume upload pending");
      return false;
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

    if (!eeocSectionComplete()) {
      console.log("[bot] form not yet valid — EEOC incomplete");
      return false;
    }

    if (!consentSectionComplete()) {
      console.log("[bot] form not yet valid — consent incomplete");
      return false;
    }

    // Stay in this scene and click Continue from make() until Submit is showing.
    if (isContinueButtonEnabled()) {
      console.log("[bot] form not yet valid — next section available");
      return false;
    }

    if (!isSubmitButtonEnabled()) {
      console.log("[bot] form not yet valid — submit button disabled");
      return false;
    }

    return true;
  }

  async next(): Promise<void> {
    if (isContinueButtonEnabled()) {
      if (!clickContinue()) {
        throw new Error("Breezy Continue button not found or disabled");
      }
      return;
    }
    if (!clickSubmit()) {
      throw new Error("Breezy Submit Application button not found or disabled");
    }
  }
}

export const breezyFormScene = new BreezyFormScene();
