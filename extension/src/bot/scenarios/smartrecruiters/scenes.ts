import { DEFAULT_SCENES, type Scene } from "../../types";
import { looksUnreachable } from "../base";
import {
  hasApplyForm,
  hasApplySuccess,
  hasJobDescriptionApply,
  hasPreliminaryQuestions,
  isClosedPage,
} from "./dom";
import { SMARTRECRUITERS_SCENES } from "./scenes/constants";

export function detectScene(): Scene {
  if (looksUnreachable()) return DEFAULT_SCENES.unreachable;
  if (hasApplySuccess()) return DEFAULT_SCENES.success;
  if (isClosedPage()) return DEFAULT_SCENES.closed;
  if (hasPreliminaryQuestions()) return SMARTRECRUITERS_SCENES.preliminaryQuestions;
  if (hasApplyForm()) return SMARTRECRUITERS_SCENES.form;
  if (hasJobDescriptionApply()) return SMARTRECRUITERS_SCENES.description;
  return DEFAULT_SCENES.unknown;
}
