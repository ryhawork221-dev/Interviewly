import { loadPageConfig, loadPageResume } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import {
  attachResumeFile,
  clickOcButton,
  formFooterButtonTest,
  hasResumeSection,
  isFooterButtonEnabled,
  isFormFieldRequired,
  resumePrefillSettled,
  resumeUploadComplete,
  resumeUploadPending,
  resumeUploadTriggersPrefill,
  waitForResumePrefill,
} from "../dom";
import { extractForm, fillForm, validateForm } from "../form";
import { SMARTRECRUITERS_PROFILE_FIELDS } from "../profileMap";

const VALIDATE_DELAY_MS = 2500;

/**
 * Easy Apply form — upload resume first so SmartRecruiters can prefill, then
 * fill only remaining empty required fields and click Next/Submit.
 */
export class SmartrecruitersFormScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 30;

  async make(): Promise<void> {
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    const resumeRequired = isFormFieldRequired(SMARTRECRUITERS_PROFILE_FIELDS.resume);

    if (hasResumeSection() && !resumeUploadComplete() && !resumeUploadPending()) {
      const resume = loadPageResume();
      if (resume?.dataBase64) {
        const target = resumeUploadTriggersPrefill() ? "easy-apply" : "form-resume";
        console.log(`[bot] uploading resume for SmartRecruiters (${target})`);
        const attached = await attachResumeFile(resume.dataBase64, resume.filename ?? "resume.pdf");
        if (!attached) return;
      }
    }

    if (resumeRequired && !resumeUploadComplete() && !resumeUploadPending()) {
      return;
    }

    if (resumeUploadPending()) {
      console.log("[bot] waiting for resume upload to finish");
      return;
    }

    // Wait for "prefilled using data from resume" before touching empty fields.
    if (
      hasResumeSection() &&
      resumeUploadComplete() &&
      resumeUploadTriggersPrefill() &&
      !resumePrefillSettled()
    ) {
      console.log("[bot] waiting for resume prefill toast");
      await waitForResumePrefill();
    }

    const fields = extractForm({ onlyInvalid: true }).filter(
      (f) => f.id !== SMARTRECRUITERS_PROFILE_FIELDS.resume
    );
    if (fields.length === 0) {
      console.log("[bot] no invalid fields to fill after resume prefill");
      return;
    }

    console.log("[bot] invalid fields to fill after resume prefill", fields);
    await fillForm({}, config.profileDetail, fields);
  }

  async validate(): Promise<boolean> {
    const resumeRequired = isFormFieldRequired(SMARTRECRUITERS_PROFILE_FIELDS.resume);

    if (resumeRequired || resumeUploadPending()) {
      if (resumeUploadPending()) {
        console.log("[bot] form not yet valid — resume upload in progress");
        return false;
      }
      if (resumeRequired && !resumeUploadComplete()) {
        console.log("[bot] form not yet valid — resume upload pending");
        return false;
      }
    }

    if (
      hasResumeSection() &&
      resumeUploadComplete() &&
      resumeUploadTriggersPrefill() &&
      !resumePrefillSettled()
    ) {
      console.log("[bot] form not yet valid — waiting for resume prefill");
      return false;
    }

    const fields = extractForm();
    if (fields.length === 0) {
      console.log("[bot] form not ready — no required fields extracted yet");
      return false;
    }

    const { valid, missing } = validateForm(fields);
    if (!valid) {
      console.log("[bot] form not yet valid — missing", missing);
      return false;
    }

    const footerButton = formFooterButtonTest();
    if (!footerButton || !isFooterButtonEnabled(footerButton)) {
      console.log("[bot] form not yet valid — footer button disabled or missing", footerButton);
      return false;
    }

    return true;
  }

  async next(): Promise<void> {
    const footerButton = formFooterButtonTest();
    if (!footerButton || !clickOcButton(footerButton)) {
      throw new Error("SmartRecruiters form footer button not found");
    }
  }
}

export const smartrecruitersFormScene = new SmartrecruitersFormScene();
