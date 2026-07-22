import { DEFAULT_SCENES, type Scene } from "../../types";
import { looksUnreachable } from "../base";
import { hasApplyForm, isClosedPage, isSuccessPage } from "./dom";
import { RECRUITERFLOW_SCENES } from "./scenes/constants";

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

  if (hasApplyForm()) {
    return RECRUITERFLOW_SCENES.form;
  }

  return DEFAULT_SCENES.unknown;
}
