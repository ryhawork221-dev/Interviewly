import { loadPageConfig } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import { clickAutomationButton, dismissWorkdayErrorHeadings } from "../dom";
import {
  fillSelfIdentifyForm,
  hasSelfIdentifyPage,
  selfIdentifyFormValid,
} from "../selfIdentifyForm";

const VALIDATE_DELAY_MS = 2000;

/** Workday Self Identify — disability form, name, date, Save and Continue. */
export class WorkdaySelfIdentifyScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 8;

  async make(): Promise<void> {
    if (!hasSelfIdentifyPage()) return;

    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    console.log("[bot] workday selfIdentify make — filling form");
    await fillSelfIdentifyForm(config.profileDetail);
  }

  async validate(): Promise<boolean> {
    await dismissWorkdayErrorHeadings();
    const valid = selfIdentifyFormValid();
    console.log("[bot] workday selfIdentify validate", { valid });
    return valid;
  }

  async next(): Promise<void> {
    console.log("[bot] workday selfIdentify next — clicking Save and Continue");
    if (!(await clickAutomationButton("pageFooterNextButton"))) {
      throw new Error("Workday Save and Continue button not found");
    }
  }
}

export const workdaySelfIdentifyScene = new WorkdaySelfIdentifyScene();
