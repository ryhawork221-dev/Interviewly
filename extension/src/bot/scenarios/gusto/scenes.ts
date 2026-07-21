import { DEFAULT_SCENES, type Scene } from "../../types";
import { looksUnreachable } from "../base";
import {
  hasApplyForm,
  isClosedPage,
  isJobDescriptionPage,
  isSuccessPage,
} from "./dom";
import { GUSTO_SCENES } from "./scenes/constants";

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
    return GUSTO_SCENES.form;
  }

  if (isJobDescriptionPage()) {
    return GUSTO_SCENES.description;
  }

  return DEFAULT_SCENES.unknown;
}
