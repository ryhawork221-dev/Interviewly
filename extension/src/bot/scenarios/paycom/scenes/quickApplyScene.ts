import { loadPageConfig, loadPageResume } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import {
  attachQuickApplyResume,
  clickQuickApplyClose,
  clickQuickApplySubmit,
  fillQuickApplyForm,
  getQuickApplyCloseButton,
  getQuickApplySubmitButton,
  hasQuickApplyDialog,
  hasSignInDialog,
  quickApplyFormValid,
  quickApplyResumeUploaded,
} from "../dom";
import { savePaycomJobUrl } from "../session";

const VALIDATE_DELAY_MS = 800;

/** "Quick Apply" contact + resume modal from the job description page. */
export class PaycomQuickApplyScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 20;

  async make(): Promise<void> {
    savePaycomJobUrl();

    // User/account handoff — wait for validate/next to yield to signIn.
    if (hasSignInDialog()) return;

    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    fillQuickApplyForm(config.profileDetail);

    const resume = loadPageResume() ?? config.resume;
    if (!quickApplyResumeUploaded()) {
      if (!resume?.dataBase64) {
        console.log("[bot] paycom quickApply — resume blob missing");
        return;
      }
      if (!attachQuickApplyResume(resume.dataBase64, resume.filename || "resume.pdf")) {
        console.log("[bot] paycom quickApply — waiting for resume upload input");
      } else {
        console.log("[bot] paycom quickApply — resume file attached");
      }
    }
  }

  async validate(): Promise<boolean> {
    if (hasSignInDialog()) return true;
    if (!hasQuickApplyDialog()) return false;
    // Logged-in / already-applied variants sometimes only offer Close.
    if (!getQuickApplySubmitButton() && getQuickApplyCloseButton()) return true;
    return quickApplyFormValid();
  }

  async next(): Promise<void> {
    if (hasSignInDialog() || !hasQuickApplyDialog()) {
      console.log("[bot] paycom quickApply next — handed off / dialog closed");
      return;
    }

    if (clickQuickApplySubmit()) {
      console.log("[bot] paycom quickApply — submitted");
      return;
    }

    if (clickQuickApplyClose()) {
      console.log("[bot] paycom quickApply — no Submit; closed dialog");
      return;
    }

    throw new Error("Paycom Quick Apply Submit/Close button not found");
  }
}

export const paycomQuickApplyScene = new PaycomQuickApplyScene();
