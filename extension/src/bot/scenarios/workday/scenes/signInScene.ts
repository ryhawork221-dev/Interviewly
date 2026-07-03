import { loadPageConfig } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import {
  clickVisibleAuthFilter,
  fillAutomationInput,
  signInFormValid,
} from "../dom";
import { WORKDAY_PASSWORD } from "./constants";

const VALIDATE_DELAY_MS = 500;

/** Workday sign-in form — fill email/password, submit. */
export class WorkdaySignInScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 5;

  async make(): Promise<void> {
    console.log("[bot] workday signIn make — filling form");
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    const email = config.profileDetail.email?.trim();
    if (!email) throw new Error("Profile email missing — cannot sign in to Workday");

    fillAutomationInput("email", email);
    fillAutomationInput("password", WORKDAY_PASSWORD);
  }

  async validate(): Promise<boolean> {
    const valid = signInFormValid();
    console.log("[bot] workday signIn validate", { valid });
    return valid;
  }

  async next(): Promise<void> {
    console.log("[bot] workday signIn next — clicking Sign In");
    if (!clickVisibleAuthFilter("Sign In")) {
      if (!clickVisibleAuthFilter("Submit")) {
        throw new Error("Sign In button not found");
      }
    }
  }
}

export const workdaySignInScene = new WorkdaySignInScene();
