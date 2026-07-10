import { loadPageResume } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import {
  attachWorkdayResume,
  clickAutomationButton,
  hasUploadResumePage,
  resumeUploadComplete,
} from "../dom";

const VALIDATE_DELAY_MS = 2000;

/** Workday "Autofill with Resume" step — upload CV, then Continue. */
export class WorkdayUploadResumeScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 8;

  async make(): Promise<void> {
    if (!hasUploadResumePage()) return;

    const resume = loadPageResume();
    if (!resume) throw new Error("Resume missing — cannot upload to Workday");

    console.log("[bot] workday uploadResume make — attaching file", { filename: resume.filename });
    if (!attachWorkdayResume(resume.dataBase64, resume.filename)) {
      throw new Error("Workday resume file input not found");
    }
  }

  async validate(): Promise<boolean> {
    const valid = resumeUploadComplete();
    console.log("[bot] workday uploadResume validate", { valid });
    return valid;
  }

  async next(): Promise<void> {
    console.log("[bot] workday uploadResume next — clicking Continue");
    if (!(await clickAutomationButton("pageFooterNextButton"))) {
      throw new Error("Workday Continue button not found");
    }
  }
}

export const workdayUploadResumeScene = new WorkdayUploadResumeScene();
