import type { BotSceneHandler } from "../../base";
import { clickApplyForPosition, hasApplyForPositionButton } from "../dom";

/** Job posting page — validate Apply for Position, then click through to /apply. */
export class CareersPageDescriptionScene implements BotSceneHandler {
  async make(): Promise<void> {}

  async validate(): Promise<boolean> {
    return hasApplyForPositionButton();
  }

  async next(): Promise<void> {
    if (!clickApplyForPosition()) {
      throw new Error("careers-page Apply for Position button not found");
    }
  }
}

export const careersPageDescriptionScene = new CareersPageDescriptionScene();
