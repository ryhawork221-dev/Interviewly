import { DEFAULT_SCENES, type BotProfileDetail, type Scene } from "../types";
import { isStopped } from "../pageSession";
import { logProgress } from "../progress";
import { sleep } from "../util";

/**
 * One actionable page state (form, welcome, review, …). Each scene implements
 * make → validate → next; {@link runScene} loops make/validate until valid.
 * Handlers read config/answers from sessionStorage themselves — no context is
 * passed in.
 */
export interface BotSceneHandler {
  /** Prepare the scene (fill fields, accept cookies, …). */
  make(): Promise<void>;
  /** True when the scene is ready to advance. Checks current DOM only — must
   * not re-fill. Called after validateDelayMs. */
  validate(): Promise<boolean>;
  /** Advance past this scene (submit, continue, apply, …). */
  next(): Promise<void>;
  /** Ms to wait after make() before validate(). Default 0. */
  validateDelayMs?: number;
  /** Max make→validate cycles before throwing. Default 5. */
  maxRetries?: number;
}

/**
 * Run make → wait → validate; on success call next, otherwise make again.
 */
export async function runScene(handler: BotSceneHandler): Promise<void> {
  const maxRetries = handler.maxRetries ?? 5;
  let retry = 0;

  while (!isStopped()) {
    const delay = handler.validateDelayMs ?? 0;
    logProgress(retry === 0 ? "validate" : `validate (retry ${retry})`);
    if (delay > 0) await sleep(delay);
    if (await handler.validate()) {
      logProgress("next");
      await handler.next();
      return;
    } else {
      logProgress(retry === 0 ? "make" : `make (retry ${retry})`);
      await handler.make();
    }

    retry++;
    if (retry > maxRetries) throw new Error("Scene validation failed after retries");
  }
}

/**
 * One ATS (Greenhouse, Lever, Workday, …). Routes URLs to scenes and dispatches
 * scene handlers via handleScene.
 */
export abstract class BotScenario {
  abstract readonly id: string;

  /** Ms to wait after navigation before re-detecting the next scene. */
  readonly sceneWaitMs: number = 2500;

  /** Max ms to poll for scene transition after next(); defaults to 2× sceneWaitMs. */
  readonly sceneTransitionMaxMs?: number;

  abstract matches(url: string): boolean;

  /** Classify the current DOM into a scene id. */
  abstract detectScene(): Scene;

  /** Run the handler for the current scene (make → validate → next). */
  abstract handleScene(scene: Scene): Promise<void>;
}

// --- generic DOM helpers scenarios can reuse ------------------------------

export function textOf(el: Element | null | undefined): string {
  return (el as HTMLElement | null)?.innerText?.trim() ?? "";
}

export function queryFirst<T extends Element>(selectors: string[]): T | null {
  for (const selector of selectors) {
    const el = document.querySelector<T>(selector);
    if (el) return el;
  }
  return null;
}

/** Best-effort detection of a blank / error / unreachable page. */
export function looksUnreachable(): boolean {
  const bodyText = document.body?.innerText?.trim() ?? "";
  if (bodyText.length === 0) return true;
  return /this site can.?t be reached|err_|took too long to respond|502 bad gateway|503 service/i.test(
    bodyText
  );
}

/** Map a profile field to a fillable string. */
export function profileValue(
  detail: BotProfileDetail,
  key: keyof BotProfileDetail
): string {
  return (detail[key] ?? "").toString();
}

export function unknownScene(): Scene {
  return DEFAULT_SCENES.unknown;
}

const SCENE_POLL_MS = 200;
const STABLE_POLLS_REQUIRED = 3;

function isSettledScene(scene: Scene): boolean {
  return scene !== DEFAULT_SCENES.unknown;
}

/**
 * After a scene's next(), poll until the detected scene changes and stabilizes.
 * Avoids re-running the previous handler while Workday's SPA is mid-transition.
 */
export async function waitForSceneTransition(
  detectScene: () => Scene,
  previousScene: Scene,
  maxWaitMs: number
): Promise<Scene> {
  const started = Date.now();
  const deadline = started + maxWaitMs;

  while (Date.now() < deadline) {
    const current = detectScene();
    if (current !== previousScene && isSettledScene(current)) break;
    await sleep(SCENE_POLL_MS);
  }

  let last: Scene | null = null;
  let stable = 0;
  while (Date.now() < deadline) {
    const current = detectScene();
    if (current === last && isSettledScene(current)) {
      stable++;
      if (stable >= STABLE_POLLS_REQUIRED) {
        console.log("[bot] scene transition settled", {
          scene: current,
          previousScene,
          elapsedMs: Date.now() - started,
        });
        return current;
      }
    } else {
      last = current;
      stable = 1;
    }
    await sleep(SCENE_POLL_MS);
  }

  const fallback = detectScene();
  console.log("[bot] scene transition timeout", {
    scene: fallback,
    previousScene,
    elapsedMs: Date.now() - started,
  });
  return fallback;
}
