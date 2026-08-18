import { assertQuestionAnswers, findAnswerForField } from "../../../answers";
import { requestAnswers } from "../../../contentRequests";
import { loadPageAnswers, loadPageConfig, loadPageResume } from "../../../pageSession";
import type { BotFormField } from "../../../types";
import type { BotSceneHandler } from "../../base";
import {
  attachResumeFile,
  clickSubmit,
  fillProfileFields,
  fillProfileLocation,
  fillRequiredConsents,
  getForm,
  isSubmitButtonEnabled,
  resumeUploadComplete,
  resumeUploadPending,
} from "../dom";
import { extractForm, fillForm, validateForm } from "../form";

const VALIDATE_DELAY_MS = 2500;

function isAnswerMissing(field: BotFormField, answers: Record<string, string | string[]>): boolean {
  const value = findAnswerForField(field, answers);
  if (value == null) return true;
  if (Array.isArray(value)) return value.length === 0 || value.every((v) => !String(v).trim());
  return !String(value).trim();
}

/** Lever application form — upload resume first, then fill and submit. */
export class LeverFormScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 30;

  async make(): Promise<void> {
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    const form = getForm();
    if (!form) throw new Error("Lever apply form not found");

    if (!resumeUploadComplete()) {
      const resume = loadPageResume();
      if (resume?.dataBase64) {
        attachResumeFile(resume.dataBase64, resume.filename ?? "resume.pdf");
      }
      return;
    }

    fillProfileFields(config.profileDetail);
    await fillProfileLocation(config.profileDetail);
    fillRequiredConsents(form);

    let answers = { ...loadPageAnswers() };

    const fields = await extractForm({ onlyInvalid: true });
    if (fields.length === 0) {
      console.log("[bot] no invalid fields to fill");
      return;
    }
    console.log("[bot] invalid fields to fill", fields);

    const questionFields = fields.filter(
      (field) => field.source === "question" && isAnswerMissing(field, answers)
    );
    if (questionFields.length > 0) {
      if (!config.qaPath) throw new Error("Q&A path missing — form has questions to answer");
      answers = await requestAnswers(config.applicationId, questionFields);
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

    if (!isSubmitButtonEnabled()) {
      console.log("[bot] form not yet valid — submit button disabled");
      return false;
    }

    return true;
  }

  async next(): Promise<void> {
    if (!clickSubmit()) {
      throw new Error("Lever submit button not found or disabled");
    }
  }
}

export const leverFormScene = new LeverFormScene();
