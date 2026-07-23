import type { BotSceneHandler } from "../../base";
import { clickConsentAgreeButton, hasConsentAgreeButton } from "../dom";

/** Account/Register consent step — validate Consent, then click it. */
export class UltiproRegisterScene implements BotSceneHandler {
  async make(): Promise<void> {}

  async validate(): Promise<boolean> {
    return hasConsentAgreeButton();
  }

  async next(): Promise<void> {
    if (!clickConsentAgreeButton()) {
      throw new Error("UltiPro Consent button not found");
    }
  }
}

export const ultiproRegisterScene = new UltiproRegisterScene();
