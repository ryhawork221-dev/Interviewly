import type { BotSceneHandler } from "../../base";
import { click2faSend, email2faSelected, selectEmail2fa } from "../dom";

const VALIDATE_DELAY_MS = 500;

/** ADP 2FA method picker — choose email verification. */
export class AdpChoose2faScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 5;

  async make(): Promise<void> {
    selectEmail2fa();
  }

  async validate(): Promise<boolean> {
    return email2faSelected();
  }

  async next(): Promise<void> {
    if (!click2faSend()) throw new Error("ADP 2FA Send button not found");
  }
}

export const adpChoose2faScene = new AdpChoose2faScene();
