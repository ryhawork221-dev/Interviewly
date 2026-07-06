import type { BotSceneHandler } from "../../base";
import { clickApplyButton, hasApplyButton } from "../dom";

/** Job posting page — validate Apply button, then click it to open the form. */
export class BamboohrDescriptionScene implements BotSceneHandler {
  async make(): Promise<void> {}

  async validate(): Promise<boolean> {
    return hasApplyButton();
  }

  async next(): Promise<void> {
    if (!clickApplyButton()) throw new Error("BambooHR Apply button not found");
  }
}

export const bamboohrDescriptionScene = new BamboohrDescriptionScene();
