import { DEFAULT_SCENES, type Scene } from "../../types";
import { looksUnreachable } from "../base";
import { hasApplyForm, hasApplySuccess, hasTurnstileCaptcha, isClosedPage } from "./dom";
import { RIPPLING_SCENES } from "./scenes/constants";

function isSuccessPage(): boolean {
  return hasApplySuccess();
}

export function detectScene(): Scene {
  if (looksUnreachable()) return DEFAULT_SCENES.unreachable;
  if (isSuccessPage()) return DEFAULT_SCENES.success;
  if (isClosedPage()) return DEFAULT_SCENES.closed;
  if (hasTurnstileCaptcha()) return RIPPLING_SCENES.captcha;
  if (hasApplyForm()) return RIPPLING_SCENES.form;
  return DEFAULT_SCENES.unknown;
}
