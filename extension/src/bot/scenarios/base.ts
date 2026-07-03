import { DEFAULT_SCENES, type BotProfileDetail, type Scene } from "../types";
import { isStopped } from "../pageSession";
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
    if (delay > 0) await sleep(delay);
    if (await handler.validate()) {
      await handler.next();
      return;
    } else {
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
