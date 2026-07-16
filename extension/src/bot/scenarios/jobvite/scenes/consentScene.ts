import type { BotSceneHandler } from "../../base";
import {
  clickConsentAccept,
  hasConsentAcceptButton,
  selectConsentPolicy,
  sleep,
} from "../dom";

const VALIDATE_DELAY_MS = 1000;

/**
 * Data Consent — select a residence/policy option, then click I Accept.
 * Selecting unlocks the Accept/Decline buttons via Angular.
 */
export class JobviteConsentScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 8;

  async make(): Promise<void> {
    if (!selectConsentPolicy()) {
      console.log("[bot] Jobvite consent policy select failed or missing");
      return;
    }
    // Wait for policy details + I Accept to mount after ng-change.
    await sleep(500);
  }

  async validate(): Promise<boolean> {
    return hasConsentAcceptButton();
  }

  async next(): Promise<void> {
    if (!clickConsentAccept()) {
      throw new Error("Jobvite consent I Accept button not found");
    }
  }
}

export const jobviteConsentScene = new JobviteConsentScene();
