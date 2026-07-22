import type { BotSceneHandler } from "../../base";
import { WithheldError } from "../../../errors";
import {
  clickApplyWithoutAccount,
  findApplyWithoutAccountButton,
  isFlowSelectionPage,
  sleep,
} from "../dom";

const APPLY_WITHOUT_ACCOUNT_WAIT_MS = 60000;

/**
 * Apply-with/without-account chooser.
 * Button can load after the page shell — wait before withholding.
 */
export class DayforceFlowSelectionScene implements BotSceneHandler {
  async make(): Promise<void> {}

  async validate(): Promise<boolean> {
    return isFlowSelectionPage();
  }

  async next(): Promise<void> {
    const deadline = Date.now() + APPLY_WITHOUT_ACCOUNT_WAIT_MS;
    while (Date.now() < deadline) {
      if (findApplyWithoutAccountButton() && clickApplyWithoutAccount()) return;
      if (!isFlowSelectionPage()) return;
      await sleep(300);
    }
    throw new WithheldError("Dayforce Apply without an Account button not found");
  }
}

export const dayforceFlowSelectionScene = new DayforceFlowSelectionScene();
