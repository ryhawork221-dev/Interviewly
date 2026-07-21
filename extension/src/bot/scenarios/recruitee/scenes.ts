import { DEFAULT_SCENES, type Scene } from "../../types";
import { looksUnreachable } from "../base";
import {
  hasApplyButton,
  hasApplyForm,
  isClosedPage,
  isJobDescriptionPage,
  isSuccessPage,
} from "./dom";
import { RECRUITEE_SCENES } from "./scenes/constants";

export function detectScene(): Scene {
  if (looksUnreachable()) {
    return DEFAULT_SCENES.unreachable;
  }

  if (isClosedPage()) {
    return DEFAULT_SCENES.closed;
  }

  // Success / already-applied banners are pre-rendered in hidden tab panels —
  // hasApplySuccess only counts visible ones.
  if (isSuccessPage()) {
    return DEFAULT_SCENES.success;
  }

  // Form lives in a hidden tab until Apply is clicked.
  if (hasApplyForm()) {
    return RECRUITEE_SCENES.form;
  }

  if (hasApplyButton() || isJobDescriptionPage()) {
    return RECRUITEE_SCENES.description;
  }

  return DEFAULT_SCENES.unknown;
}
