import { sleep } from "./dom";

const MENU_POLL_MS = 100;
const MENU_TIMEOUT_MS = 8000;
const SECOND_STEP_INITIAL_WAIT_MS = 1200;
const SECOND_STEP_TIMEOUT_MS = 6000;
const LOG_PREFIX = "[bot] workday select";

export type SelectLogContext = {
  field?: string;
  inputId?: string;
  buttonId?: string;
  widgetId?: string;
};

function logSelect(message: string, ctx?: SelectLogContext, extra?: Record<string, unknown>): void {
  console.log(LOG_PREFIX, message, { ...ctx, ...extra });
}

export function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function isVisible(el: Element): boolean {
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function optionText(el: HTMLElement): string {
  return (el.textContent ?? "").trim();
}

/** Skip placeholder / disabled listbox rows (e.g. "Select One"). */
export function isSelectableOption(el: HTMLElement): boolean {
  if (el.getAttribute("aria-disabled") === "true") return false;
  const text = optionText(el);
  if (!text || /^select one$/i.test(text)) return false;
  return true;
}

export function getMenuOptionElements(menu: Element): HTMLElement[] {
  const seen = new Set<HTMLElement>();
  const selectors = [
    '[data-automation-id="promptOption"]',
    '[data-automation-id="menuItem"] [role="option"]',
    'ul[role="listbox"] > li[role="option"]',
    '[role="option"]',
  ];
  for (const selector of selectors) {
    for (const el of menu.querySelectorAll<HTMLElement>(selector)) {
      if (isSelectableOption(el)) seen.add(el);
    }
  }
  return [...seen];
}

export function getMenuOptionTexts(menu: Element): string[] {
  return getMenuOptionElements(menu)
    .map(optionText)
    .filter(Boolean);
}

function findAssociatedMenuElement(widgetId: string): Element | null {
  return document.querySelector(`[data-associated-widget="${widgetId}"]`);
}

/**
 * A button-opened dropdown is rendered into a popper portal
 * (`data-popper-placement`). We must NOT pick up a multiselect widget's own
 * inline `selectedItemList` (which is also role="listbox" and lives inside a
 * `multiSelectContainer`).
 */
function isDropdownListbox(lb: Element): boolean {
  if (lb.closest('[data-automation-id="multiSelectContainer"]')) return false;
  if (lb.getAttribute("data-automation-id") === "selectedItemList") return false;
  if (lb.getAttribute("aria-label") === "items selected") return false;
  return true;
}

/** Popper-portal listboxes opened by aria-haspopup="listbox" buttons. */
function findBodyPortalListboxes(): HTMLUListElement[] {
  const listboxes: HTMLUListElement[] = [];
  const seen = new Set<Element>();

  for (const portal of document.body.querySelectorAll("[data-popper-placement]")) {
    if (!isVisible(portal)) continue;
    for (const lb of portal.querySelectorAll<HTMLUListElement>('ul[role="listbox"]')) {
      if (seen.has(lb)) continue;
      if (!isDropdownListbox(lb)) continue;
      if (!isVisible(lb) || getMenuOptionElements(lb).length === 0) continue;
      seen.add(lb);
      listboxes.push(lb);
    }
  }

  return listboxes;
}

export async function waitForAssociatedMenu(
  widgetId: string,
  ctx?: SelectLogContext
): Promise<Element | null> {
  const logCtx = { ...ctx, widgetId };
  logSelect("waitForAssociatedMenu — start", logCtx);

  const deadline = Date.now() + MENU_TIMEOUT_MS;
  let polls = 0;
  while (Date.now() < deadline) {
    polls++;
    const menu = findAssociatedMenuElement(widgetId);
    const optionCount = menu ? getMenuOptionElements(menu).length : 0;
    if (menu && optionCount > 0) {
      const options = getMenuOptionTexts(menu);
      logSelect("waitForAssociatedMenu — menu ready", logCtx, {
        polls,
        optionCount,
        options: options.slice(0, 20),
        optionsTruncated: options.length > 20,
      });
      return menu;
    }
    if (polls === 1 || polls % 10 === 0) {
      logSelect("waitForAssociatedMenu — polling", logCtx, {
        polls,
        menuFound: Boolean(menu),
        optionCount,
        elapsedMs: Date.now() - (deadline - MENU_TIMEOUT_MS),
      });
    }
    await sleep(MENU_POLL_MS);
  }

  const menu = findAssociatedMenuElement(widgetId);
  const optionCount = menu ? getMenuOptionElements(menu).length : 0;
  logSelect("waitForAssociatedMenu — timeout", logCtx, {
    polls,
    menuFound: Boolean(menu),
    optionCount,
  });
  return menu;
}

export async function waitForVisibleListbox(ctx?: SelectLogContext): Promise<Element | null> {
  logSelect("waitForVisibleListbox — start", ctx);

  const deadline = Date.now() + MENU_TIMEOUT_MS;
  let polls = 0;
  while (Date.now() < deadline) {
    polls++;
    const listboxes = findBodyPortalListboxes();
    if (listboxes.length > 0) {
      const menu = listboxes.reduce((best, lb) =>
        getMenuOptionElements(lb).length > getMenuOptionElements(best).length ? lb : best
      );
      const options = getMenuOptionTexts(menu);
      logSelect("waitForVisibleListbox — listbox ready", ctx, {
        polls,
        portalCount: listboxes.length,
        candidateSizes: listboxes.map((lb) => getMenuOptionElements(lb).length),
        optionCount: options.length,
        options: options.slice(0, 20),
        optionsTruncated: options.length > 20,
      });
      return menu;
    }
    if (polls === 1 || polls % 10 === 0) {
      logSelect("waitForVisibleListbox — polling", ctx, { polls });
    }
    await sleep(MENU_POLL_MS);
  }

  logSelect("waitForVisibleListbox — timeout", ctx, { polls });
  return null;
}

export function isAssociatedMenuOpen(
  widgetId: string,
  ctx?: SelectLogContext,
  quiet = false
): boolean {
  const menu = findAssociatedMenuElement(widgetId);
  const open = Boolean(menu && isVisible(menu) && getMenuOptionElements(menu).length > 0);
  if (!quiet) {
    logSelect("isAssociatedMenuOpen", { ...ctx, widgetId }, {
      open,
      menuFound: Boolean(menu),
      optionCount: menu ? getMenuOptionElements(menu).length : 0,
    });
  }
  return open;
}

/** After first multiselect pick, wait for a delayed second-step menu. */
export async function waitForSecondStepAssociatedMenu(
  widgetId: string,
  ctx?: SelectLogContext
): Promise<boolean> {
  const logCtx = { ...ctx, widgetId };
  logSelect("waitForSecondStepAssociatedMenu — initial wait", logCtx, {
    waitMs: SECOND_STEP_INITIAL_WAIT_MS,
  });
  await sleep(SECOND_STEP_INITIAL_WAIT_MS);

  const deadline = Date.now() + SECOND_STEP_TIMEOUT_MS;
  let polls = 0;
  while (Date.now() < deadline) {
    polls++;
    if (isAssociatedMenuOpen(widgetId, logCtx, true)) {
      const menu = findAssociatedMenuElement(widgetId);
      const options = menu ? getMenuOptionTexts(menu) : [];
      logSelect("waitForSecondStepAssociatedMenu — second menu open", logCtx, {
        polls,
        optionCount: options.length,
        options: options.slice(0, 20),
        optionsTruncated: options.length > 20,
      });
      return true;
    }
    if (polls === 1 || polls % 5 === 0) {
      logSelect("waitForSecondStepAssociatedMenu — polling", logCtx, { polls });
    }
    await sleep(MENU_POLL_MS);
  }

  logSelect("waitForSecondStepAssociatedMenu — no second menu", logCtx, { polls });
  return false;
}

function pickMenuOptionElement(
  menu: Element,
  picker: (options: string[]) => string,
  exactOnly: boolean,
  ctx?: SelectLogContext
): HTMLElement | null {
  const elements = getMenuOptionElements(menu);
  const texts = elements.map(optionText);
  const choice = picker(texts);

  logSelect("pickMenuOption — picker result", ctx, {
    exactOnly,
    optionCount: texts.length,
    options: texts.slice(0, 20),
    optionsTruncated: texts.length > 20,
    choice: choice || null,
  });

  if (!choice) {
    logSelect("pickMenuOption — no choice from picker", ctx);
    return null;
  }

  const normalizedChoice = normalizeText(choice);
  for (const el of elements) {
    const text = optionText(el);
    if (normalizeText(text) === normalizedChoice) {
      logSelect("pickMenuOption — exact match", ctx, { matched: text });
      return el;
    }
  }
  if (exactOnly) {
    logSelect("pickMenuOption — exactOnly, no exact match", ctx, { wanted: choice });
    return null;
  }

  for (const el of elements) {
    const text = optionText(el);
    if (normalizeText(text).includes(normalizedChoice)) {
      logSelect("pickMenuOption — partial match", ctx, { matched: text, wanted: choice });
      return el;
    }
  }

  logSelect("pickMenuOption — no matching element", ctx, { wanted: choice });
  return null;
}

export async function pickFromAssociatedMenu(
  widgetId: string,
  picker: (options: string[]) => string,
  exactOnly = false,
  ctx?: SelectLogContext
): Promise<boolean> {
  const logCtx = { ...ctx, widgetId };
  logSelect("pickFromAssociatedMenu — start", logCtx, { exactOnly });

  const menu = await waitForAssociatedMenu(widgetId, logCtx);
  if (!menu) {
    logSelect("pickFromAssociatedMenu — fail: menu not found", logCtx);
    return false;
  }

  const el = pickMenuOptionElement(menu, picker, exactOnly, logCtx);
  if (!el) {
    logSelect("pickFromAssociatedMenu — fail: option not found", logCtx);
    return false;
  }

  const clicked = optionText(el);
  logSelect("pickFromAssociatedMenu — clicking option", logCtx, { clicked });
  el.click();
  await sleep(400);

  const stillOpen = isAssociatedMenuOpen(widgetId, logCtx);
  logSelect("pickFromAssociatedMenu — done", logCtx, { clicked, menuStillOpen: stillOpen });
  return true;
}

export async function openMultiselect(inputId: string, ctx?: SelectLogContext): Promise<string | null> {
  const logCtx = { ...ctx, inputId };
  logSelect("openMultiselect — start", logCtx);

  const input = document.getElementById(inputId);
  const container = input?.closest('[data-automation-id="multiSelectContainer"]');
  const widgetId = container?.id ?? null;

  if (!container || !widgetId) {
    logSelect("openMultiselect — fail: container/widget not found", logCtx, {
      inputFound: Boolean(input),
      containerFound: Boolean(container),
    });
    return null;
  }

  const alreadyFilled = Boolean(container.querySelector('[data-automation-id="selectedItem"]'));
  logSelect("openMultiselect — opening", { ...logCtx, widgetId }, {
    alreadyFilled,
    hasSearchButton: Boolean(container.querySelector('[data-automation-id="promptSearchButton"]')),
  });

  const searchBtn = container.querySelector<HTMLElement>('[data-automation-id="promptSearchButton"]');
  if (searchBtn) searchBtn.click();
  else input?.click();

  await sleep(300);
  await waitForAssociatedMenu(widgetId, { ...logCtx, widgetId });
  logSelect("openMultiselect — done", { ...logCtx, widgetId });
  return widgetId;
}

export function buttonSelectFilled(buttonId: string, ctx?: SelectLogContext): boolean {
  const btn = document.getElementById(buttonId);
  if (!(btn instanceof HTMLButtonElement)) {
    logSelect("buttonSelectFilled — button not found", { ...ctx, buttonId });
    return false;
  }
  const text = (btn.textContent ?? "").trim();
  const filled = text.length > 0 && !/^select one$/i.test(text);
  logSelect("buttonSelectFilled", { ...ctx, buttonId }, { text, filled });
  return filled;
}

export async function fillButtonListbox(
  buttonId: string,
  picker: (options: string[]) => string,
  exactOnly = false,
  ctx?: SelectLogContext
): Promise<boolean> {
  const logCtx = { ...ctx, buttonId };
  logSelect("fillButtonListbox — start", logCtx, { exactOnly });

  if (buttonSelectFilled(buttonId, logCtx)) {
    logSelect("fillButtonListbox — skip: already filled", logCtx);
    return true;
  }

  const btn = document.getElementById(buttonId);
  if (!(btn instanceof HTMLButtonElement)) {
    logSelect("fillButtonListbox — fail: button not found", logCtx);
    return false;
  }

  logSelect("fillButtonListbox — clicking button", logCtx, {
    ariaHaspopup: btn.getAttribute("aria-haspopup"),
    ariaLabel: btn.getAttribute("aria-label"),
    currentText: (btn.textContent ?? "").trim(),
  });
  btn.click();
  await sleep(300);

  const menu = await waitForVisibleListbox(logCtx);
  if (!menu) {
    logSelect("fillButtonListbox — fail: listbox not found", logCtx);
    return false;
  }

  const el = pickMenuOptionElement(menu, picker, exactOnly, logCtx);
  if (!el) {
    logSelect("fillButtonListbox — fail: option not found", logCtx);
    return false;
  }

  const clicked = optionText(el);
  logSelect("fillButtonListbox — clicking option", logCtx, { clicked });
  el.click();
  await sleep(250);

  const filled = buttonSelectFilled(buttonId, logCtx);
  logSelect("fillButtonListbox — done", logCtx, { clicked, filled });
  return filled;
}

export function pickSourceFirstStep(options: string[]): string {
  for (const term of ["job board", "job site", "glassdoor"]) {
    const found = options.find((o) => o.toLowerCase().includes(term));
    if (found) return found;
  }
  return options[options.length - 1] ?? "";
}

export function pickSourceSecondStep(options: string[]): string {
  const found = options.find((o) => o.toLowerCase().includes("glassdoor"));
  return found ?? options[options.length - 1] ?? "";
}

export function pickCountryOption(options: string[]): string {
  const exact = options.find((o) => /united states of america/i.test(o));
  if (exact) return exact;
  const us = options.filter((o) => /united states/i.test(o));
  if (us.length) return us[us.length - 1];
  const united = options.filter((o) => /\bunited\b/i.test(o));
  if (united.length) return united[united.length - 1];
  return options[options.length - 1] ?? "";
}

/** Exact / word-start match so "Kansas" does not match "Arkansas". */
export function pickStateOption(options: string[], state: string): string {
  const target = state.trim();
  if (!target) return options[options.length - 1] ?? "";

  const lower = target.toLowerCase();
  const exact = options.find((o) => o.trim().toLowerCase() === lower);
  if (exact) return exact;

  const wordStart = options.find((o) => {
    const ol = o.trim().toLowerCase();
    return ol === lower || ol.startsWith(`${lower} `) || ol.startsWith(`${lower}(`);
  });
  if (wordStart) return wordStart;

  return options[options.length - 1] ?? "";
}

export function pickPhoneTypeOption(options: string[]): string {
  for (const term of ["mobile", "cell"]) {
    const found = options.find((o) => o.toLowerCase().includes(term));
    if (found) return found;
  }
  return options[options.length - 1] ?? "";
}

export function pickPhoneCodeOption(options: string[]): string {
  const found = options.find((o) => o.toLowerCase().includes("united states of america"));
  return found ?? options[options.length - 1] ?? "";
}
