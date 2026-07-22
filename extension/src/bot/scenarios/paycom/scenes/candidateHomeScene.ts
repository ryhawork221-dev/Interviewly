import type { BotSceneHandler } from "../../base";
import {
  clickFirstIncompleteCompleteApplication,
  hasIncompleteCompleteApplicationButton,
  isCandidateHomePage,
} from "../dom";

const VALIDATE_DELAY_MS = 500;

/** Candidate Portal Home — open the first Incomplete application. */
export class PaycomCandidateHomeScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 10;

  async make(): Promise<void> {}

  async validate(): Promise<boolean> {
    if (!isCandidateHomePage()) return false;
    return hasIncompleteCompleteApplicationButton();
  }

  async next(): Promise<void> {
    if (!clickFirstIncompleteCompleteApplication()) {
      throw new Error("Paycom Complete Application button not found for Incomplete application");
    }
  }
}

export const paycomCandidateHomeScene = new PaycomCandidateHomeScene();
