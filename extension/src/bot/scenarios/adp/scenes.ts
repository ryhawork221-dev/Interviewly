import { DEFAULT_SCENES, type Scene } from "../../types";
import { looksUnreachable } from "../base";
import {
  hasApplyWizard,
  hasChoose2faDialog,
  hasClosedAlert,
  hasLoginForm,
  hasPrivacyDialog,
  hasVerifyOtpDialog,
  isAdpSubmitSuccess,
  isWizardStep,
  matchesAdpRecruitmentUrl,
  urlMissingJobParams,
  hasApplyButton,
  hasCompleteApplicationButton,
} from "./dom";
import { hasPersonalInfoStep } from "./personalInfoForm";
import { hasQuestionsStep } from "./questionsForm";
import { hasVsidStep } from "./vsidForm";
import { ADP_SCENES, ADP_WIZARD_STEPS } from "./scenes/constants";

function hasResumeStep(): boolean {
  if (isWizardStep(ADP_WIZARD_STEPS.resume)) return true;
  return document.querySelector(".upload-resume-view") != null;
}

function hasReviewStep(): boolean {
  if (isWizardStep(ADP_WIZARD_STEPS.review)) return true;
  return (
    document.getElementById("selfReviewView") != null &&
    !document.querySelector(".self-attestation-view")
  );
}

function hasSelfAttestStep(): boolean {
  if (isWizardStep(ADP_WIZARD_STEPS.selfAttest)) return true;
  return document.querySelector(".self-attestation-view") != null;
}

/** Prefer the latest visible wizard step when ADP keeps prior steps in the DOM. */
function detectApplyWizardScene(): Scene | null {
  if (!hasApplyWizard()) return null;

  const steps: [Scene, () => boolean][] = [
    [ADP_SCENES.applySelfAttest, hasSelfAttestStep],
    [ADP_SCENES.applyReview, hasReviewStep],
    [ADP_SCENES.applyVsid, hasVsidStep],
    [ADP_SCENES.applyQuestions, hasQuestionsStep],
    [ADP_SCENES.applyResume, hasResumeStep],
    [ADP_SCENES.applyPersonalInfo, hasPersonalInfoStep],
  ];

  for (const [scene, check] of steps) {
    if (check()) return scene;
  }
  return null;
}

export function detectScene(): Scene {
  if (looksUnreachable()) return DEFAULT_SCENES.unreachable;

  if (isAdpSubmitSuccess()) return DEFAULT_SCENES.success;

  if (!matchesAdpRecruitmentUrl(location.href)) {
    return DEFAULT_SCENES.unknown;
  }

  if (urlMissingJobParams() || hasClosedAlert()) return DEFAULT_SCENES.closed;

  if (hasPrivacyDialog()) return ADP_SCENES.privacyPolicy;

  if (hasVerifyOtpDialog()) return ADP_SCENES.verifyOtp;
  if (hasChoose2faDialog()) return ADP_SCENES.choose2fa;
  if (hasLoginForm()) return ADP_SCENES.loginForm;

  const wizardScene = detectApplyWizardScene();
  if (wizardScene) return wizardScene;

  if (hasCompleteApplicationButton()) return ADP_SCENES.continueApplicant;

  if (hasApplyButton()) return ADP_SCENES.jobDescription;

  return DEFAULT_SCENES.unknown;
}
