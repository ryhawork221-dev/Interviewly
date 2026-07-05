import { DEFAULT_SCENES, type Scene } from "../../types";
import { looksUnreachable } from "../base";
import { bodyText, hasApplyForm, hasApplySuccess } from "./dom";
import { GEM_SCENES } from "./scenes/constants";

function isSuccessPage(): boolean {
  if (hasApplySuccess()) return true;
  const text = bodyText();
  return (
    /congratulations!/i.test(text) ||
    /thank you for applying/i.test(text) ||
    /application (has been )?received/i.test(text) ||
    /successfully submitted/i.test(text)
  );
}

function isClosedPage(): boolean {
  const text = bodyText();
  return (
    /no longer accepting applications|this (job|posting) is closed|position (has been )?closed/i.test(
      text
    ) || /job (not found|no longer available)/i.test(text)
  );
}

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
    return GEM_SCENES.form;
  }

  return DEFAULT_SCENES.unknown;
}
