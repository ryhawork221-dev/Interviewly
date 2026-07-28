import { loadPageConfig, loadPageResume } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import {
  attachResumeFile,
  clickOcButton,
  formFooterButtonTest,
  hasResumeSection,
  isFooterButtonEnabled,
  isFormFieldRequired,
  resumeUploadComplete,
  resumeUploadPending,
} from "../dom";
import { extractForm, fillForm, validateForm } from "../form";
import { SMARTRECRUITERS_PROFILE_FIELDS } from "../profileMap";

const VALIDATE_DELAY_MS = 2500;

/**
 * OneClick form — upload resume via `oc-resume-upload` (not Easy Apply), then
 * fill remaining empty required fields (including education/experience Add→Save)
 * and click Next/Submit.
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
        console.log("[bot] uploading resume for SmartRecruiters (form-resume)");
        const attached = await attachResumeFile(
          resume.dataBase64,
          resume.filename ?? "resume.pdf"
        );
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

    const fields = extractForm({ onlyInvalid: true }).filter(
      (f) => f.id !== SMARTRECRUITERS_PROFILE_FIELDS.resume
    );
    if (fields.length === 0) {
      console.log("[bot] no invalid fields to fill");
      return;
    }

    console.log("[bot] invalid fields to fill", fields);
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

    // Full extract (not onlyInvalid): empty onlyInvalid means "nothing left" and must
    // not be treated as failure; validateForm([]) returns valid:false for "not ready".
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
    if (!footerButton) {
      throw new Error("SmartRecruiters form footer button not found");
    }
    console.log(`[bot] clicking SmartRecruiters footer ${footerButton}`);
    if (!clickOcButton(footerButton)) {
      throw new Error(`SmartRecruiters footer button not clickable: ${footerButton}`);
    }
  }
}

export const smartrecruitersFormScene = new SmartrecruitersFormScene();
