import type { BotSceneHandler } from "../../base";
import { clickWizardNext } from "../dom";

/** ADP apply wizard — Review step (no fill/validate). */
export class AdpApplyReviewScene implements BotSceneHandler {
  async make(): Promise<void> {}

  async validate(): Promise<boolean> {
    return document.getElementById("selfReviewView") != null;
  }

  async next(): Promise<void> {
    if (!clickWizardNext()) throw new Error("ADP wizard Next button not found");
  }
}

export const adpApplyReviewScene = new AdpApplyReviewScene();
