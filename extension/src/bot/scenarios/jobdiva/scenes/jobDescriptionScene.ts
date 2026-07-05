import type { BotSceneHandler } from "../../base";
import { clickApplyNowButton, hasApplyNowButton } from "../dom";

/** Job posting page — click Apply Now to open the apply flow. */
export class JobdivaJobDescriptionScene implements BotSceneHandler {
  async make(): Promise<void> {}

  async validate(): Promise<boolean> {
    return hasApplyNowButton();
  }

  async next(): Promise<void> {
    if (!clickApplyNowButton()) throw new Error("JobDiva Apply Now button not found");
  }
}

export const jobdivaJobDescriptionScene = new JobdivaJobDescriptionScene();
