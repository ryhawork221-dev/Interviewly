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

  // Apply error alert (e.g. maintenance) — treat as closed, do not retry.
  if (hasApplyFailed() || isClosedPage()) {
    return DEFAULT_SCENES.closed;
  }

  if (hasApplyForm()) {
    return FRESHTEAM_SCENES.form;
  }

  return DEFAULT_SCENES.unknown;
}
