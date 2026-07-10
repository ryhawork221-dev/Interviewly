import { loadPageConfig } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import { clickAutomationButton, dismissWorkdayErrorHeadings } from "../dom";
import { fillMyInformationForm, hasMyInformationPage, myInformationFormValid } from "../myInfoForm";

const VALIDATE_DELAY_MS = 2000;

/** Workday "My Information" apply step — profile fields, then Save and Continue. */
export class WorkdayMyInformationScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 8;

  async make(): Promise<void> {
    if (!hasMyInformationPage()) return;

    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    console.log("[bot] workday myInformation make — filling form");
    await fillMyInformationForm(config.profileDetail);
  }

  async validate(): Promise<boolean> {
    if (!hasMyInformationPage()) {
      console.log("[bot] workday myInformation validate — page not visible yet");
      return false;
    }
    await dismissWorkdayErrorHeadings();
    const valid = myInformationFormValid();
    console.log("[bot] workday myInformation validate", { valid });
    return valid;
  }

  async next(): Promise<void> {
    console.log("[bot] workday myInformation next — clicking Save and Continue");
    if (!(await clickAutomationButton("pageFooterNextButton"))) {
      throw new Error("Workday Save and Continue button not found");
    }
  }
}

export const workdayMyInformationScene = new WorkdayMyInformationScene();
