import { assertQuestionAnswers } from "../../../answers";
import { requestAnswers } from "../../../contentRequests";
import { loadPageAnswers, loadPageConfig, loadPageResume } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import {
  attachResumeFile,
  checkDataPolicy,
  clickSubmit,
  dataPolicyIsChecked,
  fillEducationFromResume,
  fillExperienceFromResume,
  fillProfileFields,
  getForm,
  isDataPolicyPresent,
  isSubmitButtonEnabled,
  resumeIsSatisfied,
} from "../dom";
import { extractForm, fillForm, validateForm } from "../form";

const VALIDATE_DELAY_MS = 2500;

/** Recruiterflow application form — upload resume, fill required fields, submit. */
export class RecruiterflowFormScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 30;

  async make(): Promise<void> {
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    const form = getForm();
    if (!form) throw new Error("Recruiterflow apply form not found");

    if (!resumeIsSatisfied()) {
      const resume = loadPageResume();
      if (resume?.dataBase64) {
        attachResumeFile(resume.dataBase64, resume.filename ?? "resume.pdf");
      }
      return;
    }

    await fillProfileFields(config.profileDetail);
    fillExperienceFromResume(config.applicationResume);
    fillEducationFromResume(config.applicationResume);
    checkDataPolicy();

    let answers = { ...loadPageAnswers() };

    const fields = await extractForm({ onlyInvalid: true, loadSelectOptions: true });
    if (fields.length === 0) {
      console.log("[bot] no invalid fields to fill");
      checkDataPolicy();
      return;
    }
    console.log("[bot] invalid fields to fill", fields);

    const questionFields = fields.filter(
      (field) => field.source === "question" && answers[field.id] == null
    );
    if (questionFields.length > 0) {
      if (!config.qaPath) throw new Error("Q&A path missing — form has questions to answer");
      answers = await requestAnswers(config.applicationId, questionFields);
      assertQuestionAnswers(questionFields, answers);
    }

    await fillForm(answers, config.profileDetail, fields);
    checkDataPolicy();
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

    if (isDataPolicyPresent() && !dataPolicyIsChecked()) {
      console.log("[bot] form not yet valid — data policy unchecked");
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
      throw new Error("Recruiterflow Submit application button not found or disabled");
    }
  }
}

export const recruiterflowFormScene = new RecruiterflowFormScene();
