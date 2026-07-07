import { loadPageResume } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import { attachResume, clickWizardNext, resumeUploadComplete } from "../dom";

const VALIDATE_DELAY_MS = 3000;

/** ADP apply wizard — Resume upload step. */
export class AdpApplyResumeScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 10;

  async make(): Promise<void> {
    if (resumeUploadComplete()) return;
    const resume = loadPageResume();
    if (!resume) throw new Error("Resume missing — cannot upload to ADP");
    if (!attachResume(resume.dataBase64, resume.filename)) {
      throw new Error("ADP resume file input not found");
    }
  }

  async validate(): Promise<boolean> {
    return resumeUploadComplete();
  }

  async next(): Promise<void> {
    if (!clickWizardNext()) throw new Error("ADP wizard Next button not found");
  }
}

export const adpApplyResumeScene = new AdpApplyResumeScene();
