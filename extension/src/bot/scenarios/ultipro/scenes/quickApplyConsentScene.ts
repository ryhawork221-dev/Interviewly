import type { BotSceneHandler } from "../../base";
import {
  checkQuickApplyConsent,
  clickQuickApplyConsentContinue,
  findQuickApplyConsentContinue,
  quickApplyConsentChecked,
} from "../dom";

/**
 * Quick apply tab consent gate — check Consent and Privacy Policy, then Continue.
 * The application form is not in the DOM until Continue runs.
 */
export class UltiproQuickApplyConsentScene implements BotSceneHandler {
  validateDelayMs = 400;

  async make(): Promise<void> {
    checkQuickApplyConsent();
  }

  async validate(): Promise<boolean> {
    return findQuickApplyConsentContinue() != null && quickApplyConsentChecked();
  }

  async next(): Promise<void> {
    if (!clickQuickApplyConsentContinue()) {
      throw new Error("UltiPro Quick apply Continue button not found");
    }
  }
}

export const ultiproQuickApplyConsentScene = new UltiproQuickApplyConsentScene();
