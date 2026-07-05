import type { BotSceneHandler } from "../../base";
import { clickQuickApplyOptionButton, hasQuickApplyOptionButton } from "../dom";

/** Apply options modal — choose Quick Apply (No Account). */
export class JobdivaChooseApplyModeScene implements BotSceneHandler {
  async make(): Promise<void> {}

  async validate(): Promise<boolean> {
    return hasQuickApplyOptionButton();
  }

  async next(): Promise<void> {
    if (!clickQuickApplyOptionButton()) {
      throw new Error("JobDiva Quick Apply (No Account) button not found");
    }
  }
}

export const jobdivaChooseApplyModeScene = new JobdivaChooseApplyModeScene();
