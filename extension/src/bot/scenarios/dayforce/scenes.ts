import { DEFAULT_SCENES, type Scene } from "../../types";
import { looksUnreachable } from "../base";
import {
  isCandidateInfoPage,
  isClosedPage,
  isFlowSelectionPage,
  isJobDescriptionPage,
  isPrivacyPolicyDialogOpen,
  isQuestionnairePage,
  isRecaptchaChallengeVisible,
  isSmsConsentDialogOpen,
  isSubmitPage,
  isSuccessPage,
  questionnaireSceneId,
} from "./dom";
import { DAYFORCE_SCENES } from "./scenes/constants";

export function detectScene(): Scene {
  if (looksUnreachable()) {
    return DEFAULT_SCENES.unreachable;
  }

  if (isClosedPage()) {
    return DEFAULT_SCENES.closed;
  }

  if (isSuccessPage()) {
    return DEFAULT_SCENES.success;
  }

  // Overlays can appear on top of other pages.
  if (isPrivacyPolicyDialogOpen()) {
    return DAYFORCE_SCENES.privacyPolicy;
  }

  if (isSmsConsentDialogOpen()) {
    return DAYFORCE_SCENES.smsConsent;
  }

  if (isRecaptchaChallengeVisible()) {
    return DAYFORCE_SCENES.recaptcha;
  }

  if (isSubmitPage()) {
    return DAYFORCE_SCENES.submit;
  }

  if (isQuestionnairePage()) {
    return questionnaireSceneId();
  }

  if (isCandidateInfoPage()) {
    return DAYFORCE_SCENES.candidateInfo;
  }

  if (isFlowSelectionPage()) {
    return DAYFORCE_SCENES.flowSelection;
  }

  if (isJobDescriptionPage()) {
    return DAYFORCE_SCENES.description;
  }

  return DEFAULT_SCENES.unknown;
}
