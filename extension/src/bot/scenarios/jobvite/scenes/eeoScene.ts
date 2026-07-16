import { loadPageConfig } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import {
  clickVisiblePrimaryAction,
  eeoFieldsValid,
  fillEeoFields,
  findVisiblePrimaryAction,
} from "../dom";

const VALIDATE_DELAY_MS = 1500;

/**
 * EEO / OFCCP voluntary self-identification — gender, race, veteran, disability,
 * name, and today's date; then Next / Send Application.
 */
export class JobviteEeoScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 10;

  async make(): Promise<void> {
    const config = loadPageConfig();
    console.log("[bot] filling Jobvite EEO / OFCCP fields");
    await fillEeoFields(config?.profileDetail);
  }

  async validate(): Promise<boolean> {
    if (!eeoFieldsValid()) {
      console.log("[bot] EEO not yet valid");
      return false;
    }
    if (!findVisiblePrimaryAction()) {
      console.log("[bot] EEO not yet valid — primary action missing");
      return false;
    }
    return true;
  }

  async next(): Promise<void> {
    if (!clickVisiblePrimaryAction()) {
      throw new Error("Jobvite EEO Next/Send button not found");
    }
  }
}

export const jobviteEeoScene = new JobviteEeoScene();
