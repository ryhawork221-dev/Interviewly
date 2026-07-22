import { DEFAULT_SCENES, type Scene } from "../../types";
import { looksUnreachable } from "../base";
import {
  hasEmailSentDialog,
  hasForgotPasswordDialog,
  hasQuickApplyDialog,
  hasSignInDialog,
  hasSignupDialog,
  isApplicationPage,
  isCandidateHomePage,
  isClosedPage,
  isJobDescriptionPage,
  isPrerequisitePage,
  isResetPasswordPage,
  isSuccessPage,
} from "./dom";
import { PAYCOM_SCENES } from "./scenes/constants";

export function detectScene(): Scene {
  if (looksUnreachable()) return DEFAULT_SCENES.unreachable;
  if (isClosedPage()) return DEFAULT_SCENES.closed;
  if (isSuccessPage()) return DEFAULT_SCENES.success;
  if (isResetPasswordPage()) return PAYCOM_SCENES.resetPassword;
  // Auth / apply dialogs sit over the job page — prefer them over description.
  if (hasEmailSentDialog()) return PAYCOM_SCENES.emailSent;
  if (hasForgotPasswordDialog()) return PAYCOM_SCENES.forgotPassword;
  if (hasSignInDialog()) return PAYCOM_SCENES.signIn;
  if (hasQuickApplyDialog()) return PAYCOM_SCENES.quickApply;
  if (hasSignupDialog()) return PAYCOM_SCENES.signup;
  if (isPrerequisitePage()) return PAYCOM_SCENES.prerequisite;
  if (isApplicationPage()) return PAYCOM_SCENES.application;
  if (isCandidateHomePage()) return PAYCOM_SCENES.candidateHome;
  if (isJobDescriptionPage()) return PAYCOM_SCENES.description;
  return DEFAULT_SCENES.unknown;
}
