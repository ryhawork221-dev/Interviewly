import type { BotSceneHandler } from "../../base";
import {
  goToApplyFromDescription,
  hasDescriptionApplyLink,
  isJobDescriptionPage,
} from "../dom";

/**
 * Job posting page — click Apply when present, otherwise navigate to `/apply`.
 */
export class BreezyDescriptionScene implements BotSceneHandler {
  async make(): Promise<void> {}

  async validate(): Promise<boolean> {
    // Ready to advance when Apply link exists, or we're on the JD page (fallback navigate).
    return hasDescriptionApplyLink() || isJobDescriptionPage();
  }

  async next(): Promise<void> {
    if (!goToApplyFromDescription()) {
      throw new Error("Breezy Apply link missing and could not navigate to /apply");
    }
  }
}

export const breezyDescriptionScene = new BreezyDescriptionScene();
