import { DEFAULT_SCENES, type Scene } from "../../types";
import { looksUnreachable } from "../base";
import { hasApplyFailed, hasApplySuccess, hasApplyForm, isClosedPage } from "./dom";
import { FRESHTEAM_SCENES } from "./scenes/constants";

export function detectScene(): Scene {
  if (looksUnreachable()) {
    return DEFAULT_SCENES.unreachable;
  }

  if (hasApplySuccess()) {
    return DEFAULT_SCENES.success;
  }

  if (hasApplyFailed()) {
    return FRESHTEAM_SCENES.failed;
  }

  if (isClosedPage()) {
    return DEFAULT_SCENES.closed;
  }

  if (hasApplyForm()) {
    return FRESHTEAM_SCENES.form;
  }

  return DEFAULT_SCENES.unknown;
}
