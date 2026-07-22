import type { BotSceneHandler } from "../../base";
import {
  clickApplicationSubmit,
  fillUserAcknowledged,
  isApplicationSubmitEnabled,
  isSubmitPage,
  isSuccessPage,
  isUserAcknowledged,
} from "../dom";

const VALIDATE_DELAY_MS = 1500;

/**
 * Submit step — check Candidate Acknowledgement, then click Submit.
 */
export class DayforceSubmitScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 20;

  async make(): Promise<void> {
    if (isSuccessPage()) return;
    if (!isSubmitPage()) {
      throw new Error("Dayforce submit page not found");
    }
    fillUserAcknowledged();
  }

  async validate(): Promise<boolean> {
    if (isSuccessPage()) return true;
    if (!isSubmitPage()) {
      console.log("[bot] submit page not ready");
      return false;
    }

    if (!isUserAcknowledged()) {
      console.log("[bot] submit not yet valid — acknowledgement unchecked");
      return false;
    }

    if (!isApplicationSubmitEnabled()) {
      console.log("[bot] submit not yet valid — Submit button disabled/missing");
      return false;
    }

    return true;
  }

  async next(): Promise<void> {
    if (isSuccessPage()) return;

    if (!fillUserAcknowledged()) {
      throw new Error("Dayforce Candidate Acknowledgement checkbox not found");
    }
    if (!clickApplicationSubmit()) {
      throw new Error("Dayforce Submit button not found or disabled");
    }
    console.log("[bot] dayforce application — submitted");
  }
}

export const dayforceSubmitScene = new DayforceSubmitScene();
