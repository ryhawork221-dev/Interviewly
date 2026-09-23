import type { BotSceneHandler } from "../../base";
import { ClosedError } from "../../../errors";
import {
  clickApplyNowButton,
  hasAlreadyApplied,
  hasApplyNowButton,
  hasSharePostInsteadOfApply,
} from "../dom";

/** Job posting (OpportunityDetail) — validate Apply now / Quick apply, then click it. */
export class UltiproDescriptionScene implements BotSceneHandler {
  async make(): Promise<void> {}

  async validate(): Promise<boolean> {
    if (hasSharePostInsteadOfApply()) {
      throw new ClosedError("UltiPro job is closed — X post link instead of Apply");
    }
    return hasApplyNowButton() && !hasAlreadyApplied();
  }

  async next(): Promise<void> {
    if (!clickApplyNowButton()) {
      throw new Error("UltiPro Apply now / Quick apply button not found");
    }
  }
}

export const ultiproDescriptionScene = new UltiproDescriptionScene();
