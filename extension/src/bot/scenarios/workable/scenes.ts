import { DEFAULT_SCENES, type Scene } from "../../types";
import { looksUnreachable } from "../base";
import { hasApplyForm, hasApplySuccess, hasJobDescriptionApply, isClosedPage } from "./dom";
import { WORKABLE_SCENES } from "./scenes/constants";

export function detectScene(): Scene {
  if (looksUnreachable()) return DEFAULT_SCENES.unreachable;
  if (hasApplySuccess()) return DEFAULT_SCENES.success;
  if (isClosedPage()) return DEFAULT_SCENES.closed;
  if (hasApplyForm()) return WORKABLE_SCENES.form;
  if (hasJobDescriptionApply()) return WORKABLE_SCENES.description;
  return DEFAULT_SCENES.unknown;
}
