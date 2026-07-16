import { DEFAULT_SCENES, type Scene } from "../../types";
import { looksUnreachable } from "../base";
import {
  hasApplySuccess,
  hasConsentForm,
  hasEeoStep,
  hasJobDescriptionApply,
  hasPersonalInfoStep,
  hasQuestionsStep,
  isClosedPage,
} from "./dom";
import { JOBVITE_SCENES } from "./scenes/constants";

export function detectScene(): Scene {
  if (looksUnreachable()) return DEFAULT_SCENES.unreachable;
  if (hasApplySuccess()) return DEFAULT_SCENES.success;
  if (isClosedPage()) return DEFAULT_SCENES.closed;
  if (hasEeoStep()) return JOBVITE_SCENES.eeo;
  if (hasQuestionsStep()) return JOBVITE_SCENES.questions;
  if (hasPersonalInfoStep()) return JOBVITE_SCENES.personalInfo;
  if (hasConsentForm()) return JOBVITE_SCENES.consent;
  if (hasJobDescriptionApply()) return JOBVITE_SCENES.description;
  return DEFAULT_SCENES.unknown;
}
