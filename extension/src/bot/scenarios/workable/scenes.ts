import { DEFAULT_SCENES, type Scene } from "../../types";
import { looksUnreachable } from "../base";
import {
  hasApplyForm,
  hasApplySuccess,
  hasJobDescriptionApply,
  hasTurnstileCaptcha,
  isClosedPage,
  isSubmitPending,
} from "./dom";
import { WORKABLE_SCENES } from "./scenes/constants";

export function detectScene(): Scene {
  if (looksUnreachable()) return DEFAULT_SCENES.unreachable;
  if (hasApplySuccess()) return DEFAULT_SCENES.success;
  if (isClosedPage()) return DEFAULT_SCENES.closed;
  // Widget sits on the form always — only claim captcha after submit ("Submitting…").
  if (isSubmitPending() && hasTurnstileCaptcha()) return WORKABLE_SCENES.captcha;
  if (hasApplyForm()) return WORKABLE_SCENES.form;
  if (hasJobDescriptionApply()) return WORKABLE_SCENES.description;
  return DEFAULT_SCENES.unknown;
}
