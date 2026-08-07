import { DEFAULT_SCENES, type Scene } from "../../types";
import { looksUnreachable } from "../base";
import { hasCreateAccountForm, hasSignInForm, hasSignInSocialPage, hasForgotPasswordPage, hasResetPasswordPage, hasAlreadyAppliedPage, hasApplicationSubmittedPage, hasInvalidContentPage, hasUploadResumePage } from "./dom";
import { hasMyInformationPage } from "./myInfoForm";
import { hasMyExperiencePage } from "./myExpForm";
import { hasApplicationQuestionsPage } from "./questionsForm";
import { hasVoluntaryDisclosuresPage } from "./voluntaryDisclosuresForm";
import { hasSelfIdentifyPage } from "./selfIdentifyForm";
import { hasReviewPage } from "./scenes/reviewScene";
import { hasTakeAssessmentPage } from "./scenes/takeAssessmentScene";
import { isWorkdayAccountCreated } from "./session";
import { WORKDAY_SCENES } from "./scenes/constants";

export function detectScene(): Scene {
  const accountCreated = isWorkdayAccountCreated();
  const createForm = hasCreateAccountForm();
  const signInForm = hasSignInForm();
  const forgotPasswordPage = hasForgotPasswordPage();
  const resetPasswordPage = hasResetPasswordPage();
  const signInSocial = hasSignInSocialPage();
  const uploadResumePage = hasUploadResumePage();
  const myInformationPage = hasMyInformationPage();
  const myExperiencePage = hasMyExperiencePage();
  const applicationQuestionsPage = hasApplicationQuestionsPage();
  const voluntaryDisclosuresPage = hasVoluntaryDisclosuresPage();
  const selfIdentifyPage = hasSelfIdentifyPage();
  const takeAssessmentPage = hasTakeAssessmentPage();
  const reviewPage = hasReviewPage();
  const alreadyApplied = hasAlreadyAppliedPage();
  const applicationSubmitted = hasApplicationSubmittedPage();
  const invalidContent = hasInvalidContentPage();
  const completedApplication = /\/jobTasks\/completed\/application/i.test(location.pathname);

  console.log("[bot] workday detectScene", {
    url: location.href,
    accountCreated,
    createForm,
    signInForm,
    forgotPasswordPage,
    resetPasswordPage,
    signInSocial,
    uploadResumePage,
    myInformationPage,
    myExperiencePage,
    applicationQuestionsPage,
    voluntaryDisclosuresPage,
    selfIdentifyPage,
    takeAssessmentPage,
    reviewPage,
    alreadyApplied,
    applicationSubmitted,
    invalidContent,
    completedApplication,
  });

  if (looksUnreachable()) {
    console.log("[bot] workday detectScene → unreachable");
    return DEFAULT_SCENES.unreachable;
  }

  if (invalidContent) {
    console.log("[bot] workday detectScene → closed (invalid-content)");
    return DEFAULT_SCENES.closed;
  }

  if (completedApplication) {
    console.log("[bot] workday detectScene → success (application completed)");
    return DEFAULT_SCENES.success;
  }

  if (alreadyApplied) {
    console.log("[bot] workday detectScene → success (already applied)");
    return DEFAULT_SCENES.success;
  }

  if (applicationSubmitted) {
    console.log("[bot] workday detectScene → success (application submitted)");
    return DEFAULT_SCENES.success;
  }

  if (resetPasswordPage) {
    console.log("[bot] workday detectScene → resetPassword");
    return WORKDAY_SCENES.resetPassword;
  }

  if (forgotPasswordPage) {
    console.log("[bot] workday detectScene → forgotPassword");
    return WORKDAY_SCENES.forgotPassword;
  }

  if (accountCreated && signInForm) {
    console.log("[bot] workday detectScene → signIn (account already created)");
    return WORKDAY_SCENES.signIn;
  }

  if (createForm) {
    console.log("[bot] workday detectScene → createAccount");
    return WORKDAY_SCENES.createAccount;
  }

  if (signInSocial) {
    console.log("[bot] workday detectScene → signInSocial");
    return WORKDAY_SCENES.signInSocial;
  }

  if (signInForm) {
    console.log("[bot] workday detectScene → signIn");
    return WORKDAY_SCENES.signIn;
  }

  const applyFlowScene = detectApplyFlowScene();
  if (applyFlowScene) {
    console.log("[bot] workday detectScene →", applyFlowScene);
    return applyFlowScene;
  }

  console.log("[bot] workday detectScene → unknown");
  return DEFAULT_SCENES.unknown;
}

/** Prefer the latest visible apply step when Workday keeps prior steps in the DOM during SPA transitions. */
function detectApplyFlowScene(): Scene | null {
  const steps: [Scene, () => boolean][] = [
    [WORKDAY_SCENES.review, hasReviewPage],
    [WORKDAY_SCENES.takeAssessment, hasTakeAssessmentPage],
    [WORKDAY_SCENES.selfIdentify, hasSelfIdentifyPage],
    [WORKDAY_SCENES.voluntaryDisclosures, hasVoluntaryDisclosuresPage],
    [WORKDAY_SCENES.applicationQuestions, hasApplicationQuestionsPage],
    [WORKDAY_SCENES.myExperience, hasMyExperiencePage],
    [WORKDAY_SCENES.myInformation, hasMyInformationPage],
    [WORKDAY_SCENES.uploadResume, hasUploadResumePage],
  ];

  for (const [scene, check] of steps) {
    if (check()) return scene;
  }
  return null;
}
