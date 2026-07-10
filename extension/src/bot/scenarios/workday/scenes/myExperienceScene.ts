import { loadPageConfig, loadPageResume } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import { clickAutomationButton, dismissWorkdayErrorHeadings } from "../dom";
import {
  hasMyExperiencePage,
  myExperienceFormValid,
  prepareMyExperiencePage,
} from "../myExpForm";

const VALIDATE_DELAY_MS = 2000;

/** Workday "My Experience" — clear autofill entries, ensure resume, Save and Continue. */
export class WorkdayMyExperienceScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 8;

  async make(): Promise<void> {
    if (!hasMyExperiencePage()) return;

    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    const resume = loadPageResume();
    if (!resume) throw new Error("Resume missing — cannot upload on My Experience page");

    console.log("[bot] workday myExperience make — preparing page");
    await prepareMyExperiencePage(
      resume.dataBase64,
      resume.filename,
      config.applicationId,
      config.qaPath
    );
  }

  async validate(): Promise<boolean> {
    if (!hasMyExperiencePage()) {
      console.log("[bot] workday myExperience validate — page not visible yet");
      return false;
    }
    await dismissWorkdayErrorHeadings();
    const valid = await myExperienceFormValid();
    console.log("[bot] workday myExperience validate", { valid });
    return valid;
  }

  async next(): Promise<void> {
    console.log("[bot] workday myExperience next — clicking Save and Continue");
    if (!(await clickAutomationButton("pageFooterNextButton"))) {
      throw new Error("Workday Save and Continue button not found");
    }
  }
}

export const workdayMyExperienceScene = new WorkdayMyExperienceScene();
