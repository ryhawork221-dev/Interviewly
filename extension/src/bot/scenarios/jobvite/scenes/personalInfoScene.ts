import { assertQuestionAnswers } from "../../../answers";
import { requestAnswers } from "../../../contentRequests";
import { loadPageAnswers, loadPageConfig, loadPageResume } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import {
  attachResumeFile,
  clickVisiblePrimaryAction,
  findVisiblePrimaryAction,
  hasResumeSection,
  resumeUploadComplete,
  resumeUploadPending,
} from "../dom";
import { extractForm, fillForm, validateForm } from "../form";
import { JOBVITE_RESUME_FIELD_ID } from "../profileMap";

const VALIDATE_DELAY_MS = 2500;

/**
 * Personal information step — upload resume, fill required fields (profile +
 * ChatGPT for non-profile like Desired Salary), then Next / Send Application.
 */
export class JobvitePersonalInfoScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 30;

  async make(): Promise<void> {
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    if (hasResumeSection() && !resumeUploadComplete() && !resumeUploadPending()) {
      const resume = loadPageResume();
      if (resume?.dataBase64) {
        console.log("[bot] uploading resume for Jobvite");
        const attached = await attachResumeFile(resume.dataBase64, resume.filename ?? "resume.pdf");
        if (!attached) return;
      }
    }

    if (hasResumeSection() && !resumeUploadComplete() && !resumeUploadPending()) {
      return;
    }

    if (resumeUploadPending()) {
      console.log("[bot] waiting for Jobvite resume upload to finish");
      return;
    }

    let answers = { ...loadPageAnswers() };

    const fields = extractForm({ onlyInvalid: true, loadSelectOptions: true }).filter(
      (f) => f.id !== JOBVITE_RESUME_FIELD_ID
    );
    if (fields.length === 0) {
      console.log("[bot] no invalid Jobvite personal-info fields to fill");
      return;
    }

    const questionFields = fields.filter(
      (f) => f.source === "question" && answers[f.id] == null
    );
    if (questionFields.length > 0) {
      if (!config.qaPath) throw new Error("Q&A path missing — form has questions to answer");
      answers = await requestAnswers(config.applicationId, questionFields);
      assertQuestionAnswers(questionFields, answers);
    }

    console.log("[bot] Jobvite personal-info fields to fill", fields);
    await fillForm(answers, config.profileDetail, fields);
  }

  async validate(): Promise<boolean> {
    // Resume panel is often ng-hide after a successful upload — still require it when present.
    const resumeHost = document.querySelector("#attachResume");
    if (resumeHost) {
      if (resumeUploadPending()) {
        console.log("[bot] personal info not yet valid — resume upload in progress");
        return false;
      }
      if (!resumeUploadComplete()) {
        console.log("[bot] personal info not yet valid — resume upload pending");
        return false;
      }
    }

    const fields = extractForm({ loadSelectOptions: false });
    if (fields.length === 0) {
      // Jobvite hides satisfied fields with ng-hide; empty extract means nothing left visible.
      if (!findVisiblePrimaryAction()) {
        console.log("[bot] personal info not ready — no required fields extracted yet");
        return false;
      }
      return true;
    }

    const { valid, missing } = validateForm(fields);
    if (!valid) {
      console.log("[bot] personal info not yet valid — missing", missing);
      return false;
    }

    if (!findVisiblePrimaryAction()) {
      console.log("[bot] personal info not yet valid — primary action missing");
      return false;
    }

    return true;
  }

  async next(): Promise<void> {
    if (!clickVisiblePrimaryAction()) {
      throw new Error("Jobvite personal info Next/Send button not found");
    }
  }
}

export const jobvitePersonalInfoScene = new JobvitePersonalInfoScene();
