import { DEFAULT_SCENES, type Scene } from "../../types";
import { looksUnreachable } from "../base";
import { hasApplyForm, isClosedPage, isSuccessPage } from "./dom";
import { APPLYTOJOB_SCENES } from "./scenes/constants";

export function detectScene(): Scene {
  if (looksUnreachable()) {
    return DEFAULT_SCENES.unreachable;
  }

  if (isSuccessPage()) {
    return DEFAULT_SCENES.success;
  }

  if (isClosedPage()) {
    return DEFAULT_SCENES.closed;
  }

  if (hasApplyForm()) {
    return APPLYTOJOB_SCENES.form;
  }

  return DEFAULT_SCENES.unknown;
}
