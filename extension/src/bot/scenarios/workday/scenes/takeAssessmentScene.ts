import { WithheldError } from "../../../errors";
import type { BotSceneHandler } from "../../base";
import { hasVisibleApplyFlowPage } from "../dom";

export function hasTakeAssessmentPage(): boolean {
  if (hasVisibleApplyFlowPage("takeAssessmentPage")) return true;
  const btn = document.querySelector('[data-automation-id="inlineAssessmentButton"]');
  return btn instanceof HTMLElement;
}

/**
 * Workday "Take Assessment" step — requires an external assessment we cannot complete.
 * Mark the application withheld.
 */
export class WorkdayTakeAssessmentScene implements BotSceneHandler {
  validateDelayMs = 0;
  maxRetries = 1;

  async make(): Promise<void> {}

  async validate(): Promise<boolean> {
    throw new WithheldError("Workday application requires a Take Assessment step");
  }

  async next(): Promise<void> {}
}

export const workdayTakeAssessmentScene = new WorkdayTakeAssessmentScene();
