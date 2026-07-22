import type { BotSceneHandler } from "../../base";
import {
  clickDescriptionApply,
  ensureApplyPath,
  findDescriptionApplyButton,
  isJobDescriptionPage,
} from "../dom";

/** Job posting — validate Apply, then click it (or navigate to /apply). */
export class DayforceDescriptionScene implements BotSceneHandler {
  async make(): Promise<void> {}

  async validate(): Promise<boolean> {
    return findDescriptionApplyButton() != null || isJobDescriptionPage();
  }

  async next(): Promise<void> {
    if (clickDescriptionApply()) return;
    if (ensureApplyPath()) return;
    throw new Error("Dayforce Apply button missing and could not navigate to /apply");
  }
}

export const dayforceDescriptionScene = new DayforceDescriptionScene();
