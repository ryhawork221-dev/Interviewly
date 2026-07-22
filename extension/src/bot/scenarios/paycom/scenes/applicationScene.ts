import { assertQuestionAnswers } from "../../../answers";
import { requestAnswers } from "../../../contentRequests";
import {
  loadPageAnswers,
  loadPageConfig,
  loadPageCoverLetter,
  loadPageResume,
} from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import {
  clickApplicationSubmit,
  clickApplyManually,
  clickAttachResumeOnly,
  coverLetterUploadComplete,
  ensureAuthorizationAcknowledge,
  getApplicationSubmitButton,
  hasNewResumeUploadedDialog,
  hasStartApplicationDialog,
  isApplicationPage,
  isSuccessPage,
  resumeUploadComplete,
} from "../dom";
import {
  applicationReadyForAcknowledge,
  ensureAuthorizationSignature,
  ensureResumeUploaded,
  ensureTaxCreditSignature,
  extractApplicationQuestions,
  fillApplicationFormAfterResume,
  fillApplicationQuestions,
  fillTaxCreditQuestionnaire,
  validateApplicationQuestions,
  validateStaticApplicationSections,
} from "../applicationForm";

const VALIDATE_DELAY_MS = 1200;
const COVER_LETTER_FIELD_ID = "personal-information-cover-letter-field";

/** Full multi-section Paycom application (Personal Information → Authorization). */
export class PaycomApplicationScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 40;

  async make(): Promise<void> {
    // Submit already landed on confirmation / remount — do not re-fill.
    if (isSuccessPage()) {
      console.log("[bot] paycom application — success page detected, skipping fill");
      return;
    }

    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    // Dismiss "Start Application" chooser before filling the form.
    if (hasStartApplicationDialog()) {
      if (clickApplyManually()) {
        console.log("[bot] paycom application — clicked Apply Manually");
      } else {
        console.log(
          "[bot] paycom application — Start Application dialog present, Apply Manually missing"
        );
      }
      return;
    }

    // Dismiss confirm dialog if present (does not gate resume completion).
    if (hasNewResumeUploadedDialog()) {
      if (clickAttachResumeOnly()) {
        console.log("[bot] paycom application — clicked attach resume only");
      } else {
        console.log(
          "[bot] paycom application — New Resume dialog present, attach-only button missing"
        );
      }
      return;
    }

    const resume = loadPageResume() ?? config.resume;

    // Await Document Upload resume card before filling the rest of the form.
    if (!ensureResumeUploaded(resume) || !resumeUploadComplete()) {
      console.log("[bot] paycom application — waiting for resume upload");
      return;
    }

    // Profile / opt-outs / voluntary (signatures come after tax)
    fillApplicationFormAfterResume({
      profile: config.profileDetail,
      applicationResume: config.applicationResume ?? {},
    });

    // Custom questions + cover letter via ChatGPT
    let answers = { ...loadPageAnswers() };
    const fields = await extractApplicationQuestions({ onlyInvalid: true });
    if (fields.length > 0) {
      console.log("[bot] paycom application invalid questions", fields);

      const questionFields = fields.filter(
        (field) =>
          field.source === "question" &&
          field.id !== COVER_LETTER_FIELD_ID &&
          answers[field.id] == null
      );
      if (questionFields.length > 0) {
        if (!config.qaPath) throw new Error("Q&A path missing — form has questions to answer");
        answers = await requestAnswers(config.applicationId, questionFields);
        assertQuestionAnswers(questionFields, answers);
      }

      // Cover letter: request text → PDF blob when missing, then attach to file input
      const needsCover = fields.some((f) => f.id === COVER_LETTER_FIELD_ID);
      if (needsCover && !loadPageCoverLetter(COVER_LETTER_FIELD_ID)) {
        if (!config.qaPath) throw new Error("Q&A path missing — cover letter required");
        answers = await requestAnswers(
          config.applicationId,
          fields.filter((f) => f.id === COVER_LETTER_FIELD_ID)
        );
      }

      const coverBlob = loadPageCoverLetter(COVER_LETTER_FIELD_ID);
      if (needsCover && !coverBlob?.dataBase64 && !coverLetterUploadComplete()) {
        console.log("[bot] paycom application — cover letter PDF blob missing after ChatGPT");
      }

      await fillApplicationQuestions(answers, fields, coverBlob);
    } else {
      console.log("[bot] paycom application — no invalid questions to fill");
    }

    // Tax Credit Questionnaire, then tax signature, then main authorization signature.
    await fillTaxCreditQuestionnaire(config.profileDetail);
    const taxSigOk = ensureTaxCreditSignature(config.profileDetail);
    if (taxSigOk) {
      console.log("[bot] paycom application — tax credit signature filled");
    } else {
      console.log("[bot] paycom application — waiting for tax credit signature");
      return;
    }
    if (ensureAuthorizationSignature(config.profileDetail)) {
      console.log("[bot] paycom application — authorization signature filled");
    } else {
      console.log("[bot] paycom application — waiting for authorization signature");
      return;
    }

    // Last step before submit: disclosure acknowledge.
    const allQuestions = await extractApplicationQuestions();
    const questionsOk =
      allQuestions.length === 0 || validateApplicationQuestions(allQuestions).valid;
    if (
      questionsOk &&
      applicationReadyForAcknowledge({ profile: config.profileDetail, resume })
    ) {
      if (ensureAuthorizationAcknowledge()) {
        console.log(
          "[bot] paycom application — checked disclosure acknowledge (ready to submit)"
        );
      }
    }
  }

  async validate(): Promise<boolean> {
    if (isSuccessPage()) return true;
    if (!isApplicationPage()) return false;

    if (hasStartApplicationDialog()) {
      console.log("[bot] paycom application not yet valid — Start Application dialog open");
      return false;
    }

    if (hasNewResumeUploadedDialog()) {
      console.log("[bot] paycom application not yet valid — New Resume dialog open");
      return false;
    }

    const config = loadPageConfig();
    if (!config) return false;

    const resume = loadPageResume() ?? config.resume;
    if (!resumeUploadComplete() && resume?.dataBase64) {
      console.log("[bot] paycom application not yet valid — resume pending");
      return false;
    }

    const staticResult = validateStaticApplicationSections({
      profile: config.profileDetail,
      resume,
    });
    if (!staticResult.valid) {
      console.log("[bot] paycom application not yet valid — missing", staticResult.missing);
      return false;
    }

    const fields = await extractApplicationQuestions();
    if (fields.length > 0) {
      const { valid, missing } = validateApplicationQuestions(fields);
      if (!valid) {
        console.log("[bot] paycom application questions not yet valid — missing", missing);
        return false;
      }
    }

    // Acknowledge must be checked before Submit.
    if (!ensureAuthorizationAcknowledge()) {
      console.log("[bot] paycom application not yet valid — disclosure acknowledge pending");
      return false;
    }

    const submit = getApplicationSubmitButton();
    if (!submit || submit.disabled) {
      console.log("[bot] paycom application not yet valid — Submit disabled/missing");
      return false;
    }

    return true;
  }

  async next(): Promise<void> {
    if (isSuccessPage()) {
      return;
    }
    // Final gate: acknowledge then Submit.
    if (!ensureAuthorizationAcknowledge()) {
      throw new Error("Paycom disclosure acknowledge not checked");
    }
    if (!clickApplicationSubmit()) {
      throw new Error("Paycom Submit button not found or disabled");
    }
    console.log("[bot] paycom application — submitted");
  }
}

export const paycomApplicationScene = new PaycomApplicationScene();
