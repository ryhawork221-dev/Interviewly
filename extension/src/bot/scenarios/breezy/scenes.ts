import { DEFAULT_SCENES, type Scene } from "../../types";
import { looksUnreachable } from "../base";
import {
  hasAlreadyAppliedError,
  hasApplyForm,
  isClosedPage,
  isJobDescriptionPage,
  isSuccessPage,
} from "./dom";
import { BREEZY_SCENES } from "./scenes/constants";

export function detectScene(): Scene {
  if (looksUnreachable()) {
    return DEFAULT_SCENES.unreachable;
  }

  if (isClosedPage()) {
    return DEFAULT_SCENES.closed;
  }

  // Duplicate apply error keeps the form mounted — treat as success (already applied).
  if (hasAlreadyAppliedError() || isSuccessPage()) {
    return DEFAULT_SCENES.success;
  }

  if (hasApplyForm()) {
    return BREEZY_SCENES.form;
  }

  if (isJobDescriptionPage()) {
    return BREEZY_SCENES.description;
  }

  return DEFAULT_SCENES.unknown;
}
