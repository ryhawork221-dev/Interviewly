import { DEFAULT_SCENES, type Scene } from "../../types";
import { looksUnreachable } from "../base";
import { hasApplyButton, hasApplyForm, isClosedPage, isSuccessPage } from "./dom";
import { BAMBOOHR_SCENES } from "./scenes/constants";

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
    return BAMBOOHR_SCENES.form;
  }

  if (hasApplyButton()) {
    return BAMBOOHR_SCENES.description;
  }

  return DEFAULT_SCENES.unknown;
}
