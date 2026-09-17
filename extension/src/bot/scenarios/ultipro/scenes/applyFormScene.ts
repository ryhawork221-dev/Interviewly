import { assertQuestionAnswers } from "../../../answers";
import { requestAnswers } from "../../../contentRequests";
import { loadPageAnswers, loadPageConfig, loadPageResume } from "../../../pageSession";
import { sleep } from "../../../util";
import type { BotSceneHandler } from "../../base";
import {
  attachResumeFile,
  clickAttachmentsChangedModalYes,
  clickSubmitApplication,
  contactInformationComplete,
  countryQuestionsComplete,
  expandUkgAccordions,
  fillApplicationMetaFields,
  fillContactInformation,
  fillCountryQuestions,
  finalizeUploadedResume,
  getOpportunityApplyRoot,
  hasAttachmentsChangedModal,
  isSubmitApplicationLoading,
  isSubmitButtonEnabled,
  metaFieldsComplete,
  resumeIsSatisfied,
  resumeUploading,
} from "../dom";
import { extractForm, fillForm, validateForm } from "../form";

const VALIDATE_DELAY_MS = 2500;
const ATTACHMENTS_MODAL_POLL_MS = 250;
const SUBMIT_LOADING_TIMEOUT_MS = 15_000;

/** Wait while Submit spins; confirm attachments modal if it appears. Reload if stuck. */
async function waitForSubmitLoadingOrReload(): Promise<void> {
  const deadline = Date.now() + SUBMIT_LOADING_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await sleep(ATTACHMENTS_MODAL_POLL_MS);
    if (hasAttachmentsChangedModal()) {
      console.log("[bot] Ultipro apply form — confirming attachments modal after submit");
      if (!clickAttachmentsChangedModalYes()) {
        throw new Error("Ultipro attachments modal Yes button not found");
      }
      return;
    }
    if (!isSubmitApplicationLoading()) return;
  }
  if (isSubmitApplicationLoading()) {
    console.log("[bot] Ultipro apply form — submit loading timeout, reloading");
    location.reload();
  }
}

/** OpportunityApply / Quick apply — resume, contact, questions, EEO, Submit. */
export class UltiproApplyFormScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 40;

  async make(): Promise<void> {
    // Post-submit attachments modal — next() confirms Yes; do not refill.
    if (hasAttachmentsChangedModal()) return;
    // Submit already executing — wait for transition; do not refill.
    if (isSubmitApplicationLoading()) return;

    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    if (!getOpportunityApplyRoot()) {
      throw new Error("Ultipro apply form not found");
    }

    if (!resumeIsSatisfied()) {
      if (!resumeUploading()) {
        const resume = loadPageResume();
        if (!resume?.dataBase64) throw new Error("Resume missing for Ultipro apply form");
        const attached = attachResumeFile(
          resume.dataBase64,
          resume.filename ?? "resume.pdf"
        );
        if (!attached) throw new Error("Failed to attach resume on Ultipro apply form");
      }
      return;
    }

    finalizeUploadedResume();
    await expandUkgAccordions();

    await fillContactInformation(config.profileDetail);
    await fillApplicationMetaFields();
    await fillCountryQuestions();

    let answers = { ...loadPageAnswers() };

    const fields = await extractForm({ onlyInvalid: true, loadSelectOptions: true });
    const questionFields = fields.filter(
      (field) => field.source === "question" && answers[field.id] == null
    );

    if (questionFields.length > 0) {
      if (!config.qaPath) {
        throw new Error("Q&A path missing — Ultipro form has questions to answer");
      }
      answers = await requestAnswers(config.applicationId, questionFields);
      assertQuestionAnswers(questionFields, answers);
    }

    if (fields.some((f) => f.source === "question")) {
      await fillForm(answers, fields.filter((f) => f.source === "question"));
    }

    // Race / address state can appear after prior fills.
    await fillContactInformation(config.profileDetail);
    await fillCountryQuestions();
  }

  async validate(): Promise<boolean> {
    if (hasAttachmentsChangedModal()) return true;
    // Already submitting — next() no-ops; runner waits for scene change.
    if (isSubmitApplicationLoading()) {
      console.log("[bot] Ultipro apply form — submit loading");
      return true;
    }

    if (resumeUploading()) {
      console.log("[bot] Ultipro apply form — resume still uploading");
      return false;
    }

    if (!resumeIsSatisfied()) {
      console.log("[bot] Ultipro apply form — resume not uploaded");
      return false;
    }

    finalizeUploadedResume();

    if (!contactInformationComplete()) {
      console.log("[bot] Ultipro apply form — contact incomplete");
      return false;
    }

    if (!metaFieldsComplete()) {
      console.log("[bot] Ultipro apply form — applicant source incomplete");
      return false;
    }

    if (!countryQuestionsComplete()) {
      console.log("[bot] Ultipro apply form — voluntary self-ID incomplete");
      return false;
    }

    const fields = await extractForm({ loadSelectOptions: false });
    const { valid, missing } = validateForm(fields);
    if (!valid) {
      console.log("[bot] Ultipro apply form — missing", missing);
      return false;
    }

    if (!isSubmitButtonEnabled()) {
      console.log("[bot] Ultipro apply form — submit disabled");
      return false;
    }

    return true;
  }

  async next(): Promise<void> {
    if (hasAttachmentsChangedModal()) {
      console.log("[bot] Ultipro apply form — confirming attachments modal");
      if (!clickAttachmentsChangedModalYes()) {
        throw new Error("Ultipro attachments modal Yes button not found");
      }
      return;
    }

    if (isSubmitApplicationLoading()) {
      console.log("[bot] Ultipro apply form — submit already in progress");
      await waitForSubmitLoadingOrReload();
      return;
    }

    if (!clickSubmitApplication()) {
      throw new Error("Ultipro Submit button not found or disabled");
    }

    // Wait for spinner / attachments modal; reload if Submit stays loading 15s.
    await waitForSubmitLoadingOrReload();
  }
}

export const ultiproApplyFormScene = new UltiproApplyFormScene();
