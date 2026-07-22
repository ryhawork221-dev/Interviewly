import type { BotSceneHandler } from "../../base";
import {
  clickSmsConsentSave,
  findSmsConsentSaveButton,
  isSmsConsentDialogOpen,
} from "../dom";

/** SMS consent dialog — leave default (do not consent), click Save. */
export class DayforceSmsConsentScene implements BotSceneHandler {
  async make(): Promise<void> {}

  async validate(): Promise<boolean> {
    return isSmsConsentDialogOpen() && findSmsConsentSaveButton() != null;
  }

  async next(): Promise<void> {
    if (!clickSmsConsentSave()) {
      throw new Error("Dayforce SMS consent Save button not found");
    }
  }
}

export const dayforceSmsConsentScene = new DayforceSmsConsentScene();
