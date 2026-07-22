import type { BotSceneHandler } from "../../base";
import { clickJobDescriptionCta, isJobDescriptionPage } from "../dom";
import { savePaycomJobUrl } from "../session";

/** Job posting page — click Quick Apply, Apply, or Track Application. */
export class PaycomDescriptionScene implements BotSceneHandler {
  async make(): Promise<void> {
    savePaycomJobUrl();
  }

  async validate(): Promise<boolean> {
    return isJobDescriptionPage();
  }

  async next(): Promise<void> {
    savePaycomJobUrl();
    if (!clickJobDescriptionCta()) {
      throw new Error("Paycom Quick Apply / Apply / Track Application button not found");
    }
  }
}

export const paycomDescriptionScene = new PaycomDescriptionScene();
