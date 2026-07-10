import { DEFAULT_SCENES, type Scene } from "../../types";
import { looksUnreachable } from "../base";
import { hasApplyForm, hasApplySuccess, hasApplicationSubmissionFailure, isClosedPage, isOverviewScene } from "./dom";
import { ASHBY_SCENES } from "./scenes/constants";

export function detectScene(): Scene {
  if (looksUnreachable()) return DEFAULT_SCENES.unreachable;
  if (hasApplySuccess()) return DEFAULT_SCENES.success;
  if (isClosedPage()) return DEFAULT_SCENES.closed;
  if (hasApplicationSubmissionFailure()) return ASHBY_SCENES.failed;
  if (isOverviewScene()) return ASHBY_SCENES.overview;
  if (hasApplyForm()) return ASHBY_SCENES.form;
  return DEFAULT_SCENES.unknown;
}
