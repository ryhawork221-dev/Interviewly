import { sleep } from "../../../util";
import type { BotSceneHandler } from "../../base";
import {
  clickResetPasswordButton,
  fillAutomationInput,
  resetPasswordFormValid,
} from "../dom";
import { WORKDAY_PASSWORD } from "./constants";

const VALIDATE_DELAY_MS = 500;
const SETTLE_MS = 1500;

/** Workday reset-password form — set new password and submit. */
export class WorkdayResetPasswordScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 8;

  async make(): Promise<void> {
    console.log("[bot] workday resetPassword make — filling password fields");
    fillAutomationInput("password", WORKDAY_PASSWORD);
    fillAutomationInput("verifyPassword", WORKDAY_PASSWORD);
  }

  async validate(): Promise<boolean> {
    const valid = resetPasswordFormValid();
    console.log("[bot] workday resetPassword validate", { valid });
    return valid;
  }

  async next(): Promise<void> {
    console.log("[bot] workday resetPassword next — clicking Submit");
    if (!clickResetPasswordButton()) {
      throw new Error("Reset password Submit button not found");
    }
    await sleep(SETTLE_MS);
  }
}

export const workdayResetPasswordScene = new WorkdayResetPasswordScene();
