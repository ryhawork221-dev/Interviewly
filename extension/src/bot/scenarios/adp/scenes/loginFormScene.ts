import { loadPageConfig } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import { buildProfileValues } from "../profileMap";
import {
  clickLoginContinue,
  inputHasValue,
  loginFormValid,
  typeTextIncrementally,
} from "../dom";

const LOGIN_FIELD_IDS = [
  "guestFirstName",
  "guestLastName",
  "guestEmail",
  "login_view_phone",
] as const;

const VALIDATE_DELAY_MS = 500;

/** ADP guest login — first name, last name, email, phone. */
export class AdpLoginFormScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 5;

  async make(): Promise<void> {
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    const values = buildProfileValues(config.profileDetail);
    for (const id of LOGIN_FIELD_IDS) {
      const value = values[id];
      if (!value) continue;
      if (id !== "login_view_phone" && inputHasValue(id)) continue;
      const el = document.getElementById(id);
      if (!(el instanceof HTMLInputElement)) continue;
      if (id === "login_view_phone") {
        const digits = el.value.replace(/\D/g, "");
        if (digits.length >= 10) continue;
      }
      await typeTextIncrementally(el, value);
    }
  }

  async validate(): Promise<boolean> {
    return loginFormValid();
  }

  async next(): Promise<void> {
    if (!clickLoginContinue()) throw new Error("ADP login Continue button not found");
  }
}

export const adpLoginFormScene = new AdpLoginFormScene();
