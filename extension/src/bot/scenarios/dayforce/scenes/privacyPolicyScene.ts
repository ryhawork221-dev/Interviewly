import type { BotSceneHandler } from "../../base";
import {
  clickPrivacyPolicySave,
  fillPrivacyPolicyAgree,
  isPrivacyPolicyAgreed,
  isPrivacyPolicyDialogOpen,
  isPrivacyPolicySaveEnabled,
} from "../dom";

const VALIDATE_DELAY_MS = 1000;

/**
 * Privacy Policy modal — agree checkbox, then Save.
 */
export class DayforcePrivacyPolicyScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 15;

  async make(): Promise<void> {
    if (!isPrivacyPolicyDialogOpen()) {
      throw new Error("Dayforce Privacy Policy dialog not found");
    }
    fillPrivacyPolicyAgree();
  }

  async validate(): Promise<boolean> {
    if (!isPrivacyPolicyDialogOpen()) {
      console.log("[bot] privacy policy dialog not ready");
      return false;
    }

    if (!isPrivacyPolicyAgreed()) {
      console.log("[bot] privacy policy not yet valid — agree unchecked");
      return false;
    }

    if (!isPrivacyPolicySaveEnabled()) {
      console.log("[bot] privacy policy not yet valid — Save disabled/missing");
      return false;
    }

    return true;
  }

  async next(): Promise<void> {
    if (!fillPrivacyPolicyAgree()) {
      throw new Error("Dayforce Privacy Policy agree checkbox not found");
    }
    if (!clickPrivacyPolicySave()) {
      throw new Error("Dayforce Privacy Policy Save button not found or disabled");
    }
    console.log("[bot] dayforce privacy policy — saved");
  }
}

export const dayforcePrivacyPolicyScene = new DayforcePrivacyPolicyScene();
