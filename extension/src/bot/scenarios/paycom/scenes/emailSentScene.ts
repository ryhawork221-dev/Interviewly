import { requestPaycomPasswordResetLinkOnce } from "../../../contentRequests";
import { WithheldError } from "../../../errors";
import { isStopped, loadPageConfig } from "../../../pageSession";
import { sleep } from "../../../util";
import type { BotSceneHandler } from "../../base";
import { hasEmailSentDialog } from "../dom";
import { savePaycomJobUrl } from "../session";

const VALIDATE_DELAY_MS = 500;
const RESET_LINK_POLL_MS = 3000;
const RESET_LINK_TIMEOUT_MS = 60_000;

/** "Email Sent" dialog — poll Gmail for the reset link and redirect. */
export class PaycomEmailSentScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 5;

  async make(): Promise<void> {
    console.log("[bot] paycom emailSent — waiting for password reset email");
  }

  async validate(): Promise<boolean> {
    return hasEmailSentDialog();
  }

  async next(): Promise<void> {
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    const profileEmail = config.profileDetail.email?.trim();
    if (!profileEmail) {
      throw new Error("Profile email missing — cannot fetch Paycom password reset link");
    }

    // Still on the job/applications page under the dialog — remember where to return.
    savePaycomJobUrl(location.href);

    console.log("[bot] paycom emailSent — polling Gmail for reset link", { profileEmail });
    const deadline = Date.now() + RESET_LINK_TIMEOUT_MS;
    let link: string | null = null;

    while (!isStopped() && Date.now() < deadline) {
      link = await requestPaycomPasswordResetLinkOnce(config.applicationId, profileEmail);
      if (link) break;
      await sleep(RESET_LINK_POLL_MS);
    }

    if (!link) {
      throw new WithheldError(
        `Paycom password reset email not received within ${RESET_LINK_TIMEOUT_MS / 1000} seconds`
      );
    }

    console.log("[bot] paycom emailSent — redirecting to reset link", { link });
    window.location.assign(link);
  }
}

export const paycomEmailSentScene = new PaycomEmailSentScene();
