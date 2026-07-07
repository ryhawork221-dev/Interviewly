import { DEFAULT_SCENES, type Scene } from "../../types";
import { looksUnreachable } from "../base";
import { hasApplyForm, hasApplySuccess, isClosedPage } from "./dom";
import { LEVER_SCENES } from "./scenes/constants";

export function detectScene(): Scene {
  if (looksUnreachable()) return DEFAULT_SCENES.unreachable;
  if (hasApplySuccess()) return DEFAULT_SCENES.success;
  if (isClosedPage()) return DEFAULT_SCENES.closed;
  if (hasApplyForm()) return LEVER_SCENES.form;
  return DEFAULT_SCENES.unknown;
}
