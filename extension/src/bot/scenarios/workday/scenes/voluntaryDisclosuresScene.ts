import type { BotSceneHandler } from "../../base";
import { clickAutomationButton, dismissWorkdayErrorHeadings } from "../dom";
import {
  fillVoluntaryDisclosuresForm,
  hasVoluntaryDisclosuresPage,
  voluntaryDisclosuresFormValid,
} from "../voluntaryDisclosuresForm";

const VALIDATE_DELAY_MS = 2000;

/** Workday Voluntary Disclosures — EEO fields + terms checkbox, Save and Continue. */
export class WorkdayVoluntaryDisclosuresScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 8;

  async make(): Promise<void> {
    if (!hasVoluntaryDisclosuresPage()) return;
    console.log("[bot] workday voluntaryDisclosures make — filling form");
    await fillVoluntaryDisclosuresForm();
  }

  async validate(): Promise<boolean> {
    await dismissWorkdayErrorHeadings();
    const valid = voluntaryDisclosuresFormValid();
    console.log("[bot] workday voluntaryDisclosures validate", { valid });
    return valid;
  }

  async next(): Promise<void> {
    console.log("[bot] workday voluntaryDisclosures next — clicking Save and Continue");
    if (!(await clickAutomationButton("pageFooterNextButton"))) {
      throw new Error("Workday Save and Continue button not found");
    }
  }
}

export const workdayVoluntaryDisclosuresScene = new WorkdayVoluntaryDisclosuresScene();
