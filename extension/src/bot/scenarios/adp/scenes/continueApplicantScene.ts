import type { BotSceneHandler } from "../../base";
import { clickCompleteApplicationButton, completeApplicationButtonEnabled } from "../dom";

/** ADP returning applicant — click Complete Your Application on job description. */
export class AdpContinueApplicantScene implements BotSceneHandler {
  async make(): Promise<void> {}

  async validate(): Promise<boolean> {
    return completeApplicationButtonEnabled();
  }

  async next(): Promise<void> {
    if (!clickCompleteApplicationButton()) {
      throw new Error("ADP Complete Your Application button not found or disabled");
    }
  }
}

export const adpContinueApplicantScene = new AdpContinueApplicantScene();
