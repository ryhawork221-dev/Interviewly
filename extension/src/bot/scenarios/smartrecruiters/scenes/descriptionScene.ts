import type { BotSceneHandler } from "../../base";
import { clickJobDescriptionApply, hasJobDescriptionApply } from "../dom";

/** Job posting page — click Apply inside #st-apply to open the application form. */
export class SmartrecruitersDescriptionScene implements BotSceneHandler {
  async make(): Promise<void> {}

  async validate(): Promise<boolean> {
    return hasJobDescriptionApply();
  }

  async next(): Promise<void> {
    if (!clickJobDescriptionApply()) {
      throw new Error("SmartRecruiters Apply link not found");
    }
  }
}

export const smartrecruitersDescriptionScene = new SmartrecruitersDescriptionScene();
