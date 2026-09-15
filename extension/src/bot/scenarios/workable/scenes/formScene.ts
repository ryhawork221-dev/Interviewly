import { assertQuestionAnswers, findAnswerForField } from "../../../answers";
import { WithheldError } from "../../../errors";
import { requestAnswers, requestRealMouseClick } from "../../../contentRequests";
import { loadPageAnswers, loadPageConfig, loadPageResume } from "../../../pageSession";
import { sleep } from "../../../util";
import type { BotFormField } from "../../../types";
import type { BotSceneHandler } from "../../base";
import {
  attachResumeFile,
  acceptGdpr,
  clickSubmit,
  dismissCookieConsent,
  fillProfileFields,
  getForm,
  hasApplySuccess,
  hasRequiredAvatar,
  hasResumeField,
  hasTurnstileCaptcha,
  isSubmitButtonEnabled,
  isSubmitPending,
  resumeUploadComplete,
  resumeUploadPending,
  turnstileClickPoint,
} from "../dom";
import { extractForm, fillForm, validateForm } from "../form";

const VALIDATE_DELAY_MS = 2500;

function storedAnswerText(value: string | string[]): string {
  return Array.isArray(value) ? value[0] ?? "" : String(value);
}

function questionNeedsAnswer(
  field: BotFormField,
  answers: Record<string, string | string[]>
): boolean {
  if (field.source !== "question") return false;
  const existing = findAnswerForField(field, answers);
  if (existing == null) return true;
  const text = storedAnswerText(existing);
  if (!text.trim()) return true;
  // Re-ask date fields when a prior non-date answer (e.g. N/A) blocked fill.
  if (field.type === "date") {
    return !/^\d{1,4}[./-]\d{1,2}[./-]\d{1,4}$/.test(text.trim());
  }
  // Re-ask numeric/salary fields when a prior N/A (or other non-number) blocked fill.
  if (field.type === "number") {
    return !/\d/.test(text.replace(/[^0-9.]/g, ""));
  }
  return false;
}

/** Workable application form — upload resume first (when present), then fill and submit. */
export class WorkableFormScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 30;

  async make(): Promise<void> {
    dismissCookieConsent();
    if (hasApplySuccess()) return;

    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    const form = getForm();
    if (!form) {
      // Submit often tears down the form before the success modal mounts.
      if (hasApplySuccess()) return;
      console.log("[bot] workable apply form missing — waiting for success");
      return;
    }

    if (hasRequiredAvatar(form)) {
      throw new WithheldError("Workable application requires a photo upload");
    }

    if (hasResumeField() && !resumeUploadComplete()) {
      const resume = loadPageResume();
      if (resume?.dataBase64) {
        attachResumeFile(resume.dataBase64, resume.filename ?? "resume.pdf");
      }
      return;
    }

    fillProfileFields(config.profileDetail);
    acceptGdpr();

    let answers = { ...loadPageAnswers() };

    const fields = await extractForm({ onlyInvalid: true, answers });
    if (fields.length === 0) {
      console.log("[bot] no invalid fields to fill");
      return;
    }
    console.log("[bot] invalid fields to fill", fields);

    const questionFields = fields.filter((field) => questionNeedsAnswer(field, answers));
    if (questionFields.length > 0) {
      if (!config.qaPath) throw new Error("Q&A path missing — form has questions to answer");
      const feedback: Record<string, string> = {};
      for (const field of questionFields) {
        if (field.type !== "number" && field.type !== "date") continue;
        const existing = findAnswerForField(field, answers);
        if (existing == null) continue;
        const text = storedAnswerText(existing).trim();
        if (!text) continue;
        if (field.type === "number") {
          feedback[field.id] =
            `"${text}" is not a valid number for this field. Answer with digits only (e.g. 150000), never N/A.`;
        } else {
          feedback[field.id] =
            `"${text}" is not a valid date for this field. Use the required calendar format, never N/A.`;
        }
      }
      answers = await requestAnswers(config.applicationId, questionFields, feedback);
      assertQuestionAnswers(questionFields, answers);
    }

    await fillForm(answers, config.profileDetail, fields);
  }

  async validate(): Promise<boolean> {
    if (hasApplySuccess()) return true;

    if (hasResumeField()) {
      if (resumeUploadPending()) {
        console.log("[bot] form not yet valid — resume upload in progress");
        return false;
      }
      if (!resumeUploadComplete()) {
        console.log("[bot] form not yet valid — resume upload pending");
        return false;
      }
    }

    if (!getForm()) {
      // Form tore down mid-submit — wait for success scene detection.
      console.log("[bot] form not yet valid — apply form gone");
      return false;
    }

    const answers = loadPageAnswers();
    const fields = await extractForm({ loadSelectOptions: false, answers });
    if (fields.length === 0) {
      console.log("[bot] form not ready — no required fields extracted yet");
      return false;
    }

    const { valid, missing } = validateForm(fields, answers);
    if (!valid) {
      console.log("[bot] form not yet valid — missing", missing);
      return false;
    }

    if (isSubmitPending()) return true;

    if (!isSubmitButtonEnabled()) {
      if (hasTurnstileCaptcha()) {
        console.log("[bot] form valid — submit blocked by turnstile");
        return true;
      }
      console.log("[bot] form not yet valid — submit button disabled");
      return false;
    }

    return true;
  }

  async next(): Promise<void> {
    if (hasApplySuccess()) return;

    // Captcha may gate the submit button. Click it before submit; the captcha
    // scene handles the post-submit "Submitting…" widget.
    if (hasTurnstileCaptcha() && !isSubmitButtonEnabled() && !isSubmitPending()) {
      const point = turnstileClickPoint();
      if (!point) throw new Error("Turnstile click point not found");
      console.log("[bot] turnstile trusted click (pre-submit)", point);
      await requestRealMouseClick(point.x, point.y);

      const deadline = Date.now() + 5000;
      while (Date.now() < deadline) {
        if (hasApplySuccess() || isSubmitPending() || isSubmitButtonEnabled()) break;
        await sleep(200);
      }
    }

    if (hasApplySuccess() || isSubmitPending()) return;

    if (!clickSubmit()) {
      throw new Error("Workable submit button not found or disabled");
    }
  }
}

export const workableFormScene = new WorkableFormScene();
