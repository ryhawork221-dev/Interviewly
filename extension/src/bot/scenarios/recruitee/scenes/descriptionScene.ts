import type { BotSceneHandler } from "../../base";
import {
  goToApplyFromDescription,
  hasApplyButton,
  isJobDescriptionPage,
} from "../dom";

/**
 * Job posting page — empty make; click Apply when present, else go to `/c/new`.
 */
export class RecruiteeDescriptionScene implements BotSceneHandler {
  async make(): Promise<void> {}

  async validate(): Promise<boolean> {
    return hasApplyButton() || isJobDescriptionPage();
  }

  async next(): Promise<void> {
    if (!goToApplyFromDescription()) {
      throw new Error("Recruitee Apply button missing and could not navigate to /c/new");
    }
  }
}

export const recruiteeDescriptionScene = new RecruiteeDescriptionScene();
