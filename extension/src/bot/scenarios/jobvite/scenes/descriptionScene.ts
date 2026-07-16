import type { BotSceneHandler } from "../../base";
import { clickJobDescriptionApply, hasJobDescriptionApply } from "../dom";

/** Job posting page — click Apply to open the /apply form. */
export class JobviteDescriptionScene implements BotSceneHandler {
  async make(): Promise<void> {}

  async validate(): Promise<boolean> {
    return hasJobDescriptionApply();
  }

  async next(): Promise<void> {
    if (!clickJobDescriptionApply()) {
      throw new Error("Jobvite Apply link not found");
    }
  }
}

export const jobviteDescriptionScene = new JobviteDescriptionScene();
