import type { BotSceneHandler } from "../../base";
import { clickWizardNext } from "../dom";
import { fillVsidForm, hasVsidStep, vsidFormValid } from "../vsidForm";

const VALIDATE_DELAY_MS = 2000;

/** ADP apply wizard — Voluntary Self-ID step. */
export class AdpApplyVsidScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 8;

  async make(): Promise<void> {
    if (!hasVsidStep()) return;
    await fillVsidForm();
  }

  async validate(): Promise<boolean> {
    if (!hasVsidStep()) return false;
    return vsidFormValid();
  }

  async next(): Promise<void> {
    if (!clickWizardNext()) throw new Error("ADP wizard Next button not found");
  }
}

export const adpApplyVsidScene = new AdpApplyVsidScene();
