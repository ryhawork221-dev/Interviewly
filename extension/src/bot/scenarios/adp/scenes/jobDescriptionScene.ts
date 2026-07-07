import type { BotSceneHandler } from "../../base";
import { clickApplyButton } from "../dom";

/** ADP job description — click Apply to open guest login. */
export class AdpJobDescriptionScene implements BotSceneHandler {
  async make(): Promise<void> {}

  async validate(): Promise<boolean> {
    return true;
  }

  async next(): Promise<void> {
    if (!clickApplyButton()) throw new Error("ADP Apply button not found");
  }
}

export const adpJobDescriptionScene = new AdpJobDescriptionScene();
