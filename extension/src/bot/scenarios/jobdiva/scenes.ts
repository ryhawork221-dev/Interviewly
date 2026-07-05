import { DEFAULT_SCENES, type Scene } from "../../types";
import { looksUnreachable } from "../base";
import {
  hasApplyNowButton,
  hasApplyOptionsModal,
  hasQuickApplyModal,
  hasQuickApplySuccess,
} from "./dom";
import { JOBDIVA_SCENES } from "./scenes/constants";

function bodyText(): string {
  return document.body?.innerText ?? "";
}

/** Job removed / posting no longer available. */
function isClosedPage(): boolean {
  const text = bodyText();
  return /this job is no longer available/i.test(text);
}

export function detectScene(): Scene {
  if (looksUnreachable()) {
    return DEFAULT_SCENES.unreachable;
  }

  if (isClosedPage()) {
    return DEFAULT_SCENES.closed;
  }

  if (hasQuickApplySuccess()) {
    return DEFAULT_SCENES.success;
  }

  if (hasQuickApplyModal()) {
    return JOBDIVA_SCENES.quickApply;
  }

  if (hasApplyOptionsModal()) {
    return JOBDIVA_SCENES.chooseApplyMode;
  }

  if (hasApplyNowButton()) {
    return JOBDIVA_SCENES.jobDescription;
  }

  return DEFAULT_SCENES.unknown;
}
