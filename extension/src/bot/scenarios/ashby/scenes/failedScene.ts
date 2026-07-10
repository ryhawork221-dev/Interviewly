import type { BotSceneHandler } from "../../base";
import { WithheldError } from "../../../errors";
import {
  getAshbyRetryCount,
  hasApplicationSubmissionFailure,
  reloadWithAshbyRetry,
} from "../dom";

const ASHBY_MAX_SUBMISSION_RELOADS = 3;

/** Ashby post-submit failure (e.g. spam flag) — reload up to 3 times, then withhold. */
export class AshbyFailedScene implements BotSceneHandler {
  async make(): Promise<void> {}

  async validate(): Promise<boolean> {
    return hasApplicationSubmissionFailure();
  }

  async next(): Promise<void> {
    const retry = getAshbyRetryCount();
    if (retry >= ASHBY_MAX_SUBMISSION_RELOADS) {
      throw new WithheldError(
        `Ashby application still failing after ${ASHBY_MAX_SUBMISSION_RELOADS} reload retries`
      );
    }
    const nextRetry = retry + 1;
    console.log("[bot] Ashby application submission failure — reloading to retry", {
      retry: nextRetry,
      max: ASHBY_MAX_SUBMISSION_RELOADS,
    });
    reloadWithAshbyRetry(nextRetry);
  }
}

export const ashbyFailedScene = new AshbyFailedScene();
