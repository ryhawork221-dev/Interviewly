import { DEFAULT_SCENES, type Scene } from "../../types";
import { looksUnreachable } from "../base";
import { hasApplyForm, hasApplySuccess, hasTurnstileCaptcha, isClosedPage } from "./dom";
import { DOVER_SCENES } from "./scenes/constants";

export function detectScene(): Scene {
  if (looksUnreachable()) return DEFAULT_SCENES.unreachable;
  if (hasApplySuccess()) return DEFAULT_SCENES.success;
  if (isClosedPage()) return DEFAULT_SCENES.closed;
  if (hasTurnstileCaptcha()) return DOVER_SCENES.captcha;
  if (hasApplyForm()) return DOVER_SCENES.form;
  return DEFAULT_SCENES.unknown;
}
