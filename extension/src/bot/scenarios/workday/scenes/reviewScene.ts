import type { BotSceneHandler } from "../../base";
import { clickAutomationButton, hasVisibleApplyFlowPage } from "../dom";

const VALIDATE_DELAY_MS = 500;

export function hasReviewPage(): boolean {
  return hasVisibleApplyFlowPage("applyFlowReviewPage");
}

/** Workday review step — verify Submit is present, then submit application. */
export class WorkdayReviewScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 3;

  async make(): Promise<void> {
    console.log("[bot] workday review make — no action (review page)");
  }

  async validate(): Promise<boolean> {
    const btn = document.querySelector('[data-automation-id="pageFooterNextButton"]');
    const valid = btn instanceof HTMLButtonElement;
    console.log("[bot] workday review validate", { valid });
    return valid;
  }

  async next(): Promise<void> {
    console.log("[bot] workday review next — clicking Submit");
    if (!(await clickAutomationButton("pageFooterNextButton"))) {
      throw new Error("Workday Submit button not found");
    }
  }
}

export const workdayReviewScene = new WorkdayReviewScene();
