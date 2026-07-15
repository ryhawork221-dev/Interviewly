import { DEFAULT_SCENES, type Scene } from "../../types";
import { looksUnreachable } from "../base";
import {
  hasApplyForm,
  hasApplyForPositionButton,
  isClosedPage,
  isSuccessPage,
} from "./dom";
import { CAREERSPAGE_SCENES } from "./scenes/constants";

export function detectScene(): Scene {
  if (looksUnreachable()) {
    return DEFAULT_SCENES.unreachable;
  }

  // Prefer form when the apply form is mounted — never report success over a live form.
  if (hasApplyForm()) {
    return CAREERSPAGE_SCENES.form;
  }

  if (isSuccessPage()) {
    return DEFAULT_SCENES.success;
  }

  if (isClosedPage()) {
    return DEFAULT_SCENES.closed;
  }

  if (hasApplyForPositionButton()) {
    return CAREERSPAGE_SCENES.description;
  }

  return DEFAULT_SCENES.unknown;
}
