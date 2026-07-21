import type { BotSceneHandler } from "../../base";
import { goToApplyFromDescription, isJobDescriptionPage } from "../dom";

/**
 * Job posting page — navigate to `/applicants/new` when missing.
 */
export class GustoDescriptionScene implements BotSceneHandler {
  async make(): Promise<void> {}

  async validate(): Promise<boolean> {
    return isJobDescriptionPage();
  }

  async next(): Promise<void> {
    if (!goToApplyFromDescription()) {
      throw new Error("Gusto could not navigate to /applicants/new");
    }
  }
}

export const gustoDescriptionScene = new GustoDescriptionScene();
