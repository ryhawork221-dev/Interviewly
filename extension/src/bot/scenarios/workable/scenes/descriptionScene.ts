import type { BotSceneHandler } from "../../base";
import { clickJobDescriptionApply, dismissCookieConsent, hasJobDescriptionApply } from "../dom";

/** Job posting page — click Apply to open the application form. */
export class WorkableDescriptionScene implements BotSceneHandler {
  async make(): Promise<void> {
    dismissCookieConsent();
  }

  async validate(): Promise<boolean> {
    dismissCookieConsent();
    return hasJobDescriptionApply();
  }

  async next(): Promise<void> {
    if (!clickJobDescriptionApply()) throw new Error("Workable Apply button not found");
  }
}

export const workableDescriptionScene = new WorkableDescriptionScene();
