import { DEFAULT_SCENES, type Scene } from "../../types";
import { looksUnreachable } from "../base";
import {
  isApplyFormPage,
  isAuth0SignUpPage,
  isClosedPage,
  isJobDescriptionPage,
  isQuickApplyConsentPage,
  isRegisterFormPage,
  isRegisterPage,
  isRegistrationDetailsPage,
  isSignInPage,
  isSuccessPage,
} from "./dom";
import { ULTIPRO_SCENES } from "./scenes/constants";

export function detectScene(): Scene {
  if (looksUnreachable()) return DEFAULT_SCENES.unreachable;
  // Unavailable, or unpublished detail with an X post link instead of Apply.
  if (isClosedPage()) return DEFAULT_SCENES.closed;
  // ApplicationSubmitted confirmation, or OpportunityDetail "You've already applied".
  if (isSuccessPage()) return DEFAULT_SCENES.success;
  // Auth0 create-account before login (recruiting2).
  if (isAuth0SignUpPage()) return ULTIPRO_SCENES.signUp;
  if (isSignInPage()) return ULTIPRO_SCENES.signIn;
  // Post-Auth0 "Almost there!" name / phone / privacy (AuthCode/Register).
  if (isRegistrationDetailsPage()) return ULTIPRO_SCENES.registrationDetails;
  // Consent, then register form — both live on Account/Register.
  if (isRegisterPage()) return ULTIPRO_SCENES.register;
  if (isRegisterFormPage()) return ULTIPRO_SCENES.registerForm;
  // Consent checkbox + Continue, still inside the Quick apply tab (no form yet).
  if (isQuickApplyConsentPage()) return ULTIPRO_SCENES.quickApplyConsent;
  // OpportunityApply before OpportunityDetail (both share opportunity-title).
  if (isApplyFormPage()) return ULTIPRO_SCENES.applyForm;
  if (isJobDescriptionPage()) return ULTIPRO_SCENES.description;
  return DEFAULT_SCENES.unknown;
}
