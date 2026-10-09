import { requestRealTyping } from "../../contentRequests";
import { setNativeValue, sleep, typingText } from "./dom";

const MENU_POLL_MS = 100;
const MENU_TIMEOUT_MS = 8000;
const SECOND_STEP_INITIAL_WAIT_MS = 1200;
const SECOND_STEP_TIMEOUT_MS = 6000;
const MAX_EXTRACTED_OPTIONS = 50;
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
  const label = el.getAttribute("data-automation-label");
  if (label?.trim()) return label.trim();

  const prompt = el.querySelector('[data-automation-id="promptOption"]');
  if (prompt instanceof HTMLElement) {
    const promptLabel = prompt.getAttribute("data-automation-label");
    if (promptLabel?.trim()) return promptLabel.trim();
    return (prompt.textContent ?? "").trim();
  }

  if (el.matches('li[role="option"]')) {
    const child = el.querySelector(":scope > div");
    if (child) return (child.textContent ?? "").trim();
  }

  return (el.textContent ?? "").trim();
}

function capExtractedOptions(options: string[]): string[] {
  return options.length > MAX_EXTRACTED_OPTIONS ? options.slice(0, MAX_EXTRACTED_OPTIONS) : options;
}

async function closeOpenMenus(): Promise<void> {
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await sleep(200);
}

function isAssociatedMenuVisible(menu: Element): boolean {
  if (!isVisible(menu)) return false;

  const activeList = menu.querySelector('[data-automation-id="activeListContainer"]');
  if (activeList instanceof HTMLElement) {
    const rect = activeList.getBoundingClientRect();
    if (rect.height > 0 && rect.width > 0) return true;
  }

  const portalListbox = menu.querySelector('ul[role="listbox"]');
  if (portalListbox instanceof HTMLElement && isVisible(portalListbox)) return true;

  return getMenuOptionElements(menu).length > 0;
}

/** Skip placeholder / disabled listbox rows (e.g. "Select One"). */
export function isSelectableOption(el: HTMLElement): boolean {
  if (el.getAttribute("aria-disabled") === "true") return false;
  const text = optionText(el);
  if (!text || /^select one$/i.test(text)) return false;
  return true;
}

export function getMenuOptionElements(menu: Element): HTMLElement[] {
  const texts = new Set<string>();
  const result: HTMLElement[] = [];

  const add = (el: HTMLElement) => {
    if (!isSelectableOption(el)) return;
    const text = optionText(el);
    if (!text || texts.has(text)) return;
    texts.add(text);
    result.push(el);
  };

  for (const el of menu.querySelectorAll<HTMLElement>('[data-automation-id="promptOption"]')) {
    add(el);
  }
  if (result.length > 0) return result;

  for (const el of menu.querySelectorAll<HTMLElement>('ul[role="listbox"] > li[role="option"]')) {
    add(el);
  }
  if (result.length > 0) return result;

  for (const el of menu.querySelectorAll<HTMLElement>('[data-automation-id="menuItem"][role="option"]')) {
    const prompt = el.querySelector<HTMLElement>('[data-automation-id="promptOption"]');
    add(prompt ?? el);
  }
  if (result.length > 0) return result;

  for (const el of menu.querySelectorAll<HTMLElement>('[role="option"]')) {
    add(el);
  }
  return result;
}

export function getMenuOptionTexts(menu: Element): string[] {
  return getMenuOptionElements(menu)
    .map(optionText)
    .filter(Boolean);
}

function findAssociatedMenuElement(widgetId: string, requireVisible = false): Element | null {
  const menu = document.querySelector(`[data-associated-widget="${widgetId}"]`);
  if (!menu) return null;
  if (requireVisible && !isAssociatedMenuVisible(menu)) return null;
  return menu;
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
    const menu = findAssociatedMenuElement(widgetId, true);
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

  const menu = findAssociatedMenuElement(widgetId, true);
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
  const menu = findAssociatedMenuElement(widgetId, true);
  const open = Boolean(menu && getMenuOptionElements(menu).length > 0);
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

function multiselectContainerForInput(inputId: string): Element | null {
  const input = document.getElementById(inputId);
  return (
    input?.closest(
      '[data-automation-id="multiSelectContainer"], [data-automation-id="responsiveMonikerPrompt"]'
    ) ?? null
  );
}
function multiselectSearchEnabled(container: Element): boolean {
  const input = container.querySelector("input");
  if (input instanceof HTMLInputElement && input.readOnly) return false;
  // Skills-style moniker search stays typeable even when hiddenSearch flips to true.
  if (
    container.querySelector(
      '[data-automation-id="monikerSearchBox"], [data-automation-id="searchBox"]'
    )
  ) {
    return true;
  }
  if (container.querySelector('[data-automation-hiddensearch="true"]')) return false;
  return true;
}

async function dispatchEnterKey(input: HTMLInputElement): Promise<void> {
  input.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true })
  );
  input.dispatchEvent(
    new KeyboardEvent("keyup", { key: "Enter", code: "Enter", bubbles: true, cancelable: true })
  );
  await sleep(600);
}

export async function pickFirstFromAssociatedMenu(
  widgetId: string,
  ctx?: SelectLogContext
): Promise<boolean> {
  const logCtx = { ...ctx, widgetId };
  const menu = await waitForAssociatedMenu(widgetId, logCtx);
  if (!menu) {
    logSelect("pickFirstFromAssociatedMenu — fail: menu not found", logCtx);
    return false;
  }

  const elements = getMenuOptionElements(menu);
  if (elements.length === 0) {
    logSelect("pickFirstFromAssociatedMenu — fail: no options", logCtx);
    return false;
  }

  const el = elements[0];
  const clicked = optionText(el);
  logSelect("pickFirstFromAssociatedMenu — clicking first option", logCtx, {
    clicked,
    optionCount: elements.length,
  });
  el.click();
  await sleep(400);
  return true;
}

function pickSearchMatch(options: string[], query: string, pickFirstOnMiss: boolean): string {
  const q = normalizeText(query);
  const exact = options.find((option) => normalizeText(option) === q);
  if (exact) return exact;
  const partial = options.find((option) => normalizeText(option).includes(q));
  if (partial) return partial;
  return pickFirstOnMiss ? (options[0] ?? "") : "";
}

/** Click the search box and send a trusted Enter. Workday prompts ignore synthetic Enter. */
async function dispatchTrustedEnter(input: HTMLInputElement, ctx?: SelectLogContext): Promise<void> {
  const rect = input.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;
  logSelect("dispatchTrustedEnter", ctx);
  try {
    await requestRealTyping(
      [
        {
          clientX: rect.left + rect.width / 2,
          clientY: rect.top + rect.height / 2,
          text: "",
        },
      ],
      false,
      true
    );
  } catch (error) {
    logSelect("dispatchTrustedEnter — failed", ctx, {
      error: error instanceof Error ? error.message : String(error),
    });
  }
  await sleep(600);
}

/** Type a search query, press Enter, then pick a matching result. */
export async function fillSearchableMultiselect(
  inputId: string,
  searchText: string,
  ctx?: SelectLogContext,
  pickFirstOnMiss = true
): Promise<boolean> {
  const logCtx = { ...ctx, inputId };
  const query = searchText.trim();
  if (!query) {
    logSelect("fillSearchableMultiselect — fail: empty query", logCtx);
    return false;
  }

  if (multiselectSelectedLabels(inputId).length > 0) {
    logSelect("fillSearchableMultiselect — skip: already selected", logCtx);
    return true;
  }

  const container = multiselectContainerForInput(inputId);
  if (!container || !multiselectSearchEnabled(container)) {
    logSelect("fillSearchableMultiselect — fail: search not enabled", logCtx);
    return false;
  }

  const widgetId = await openMultiselect(inputId, logCtx);
  if (!widgetId) return false;

  const input = document.getElementById(inputId);
  if (!(input instanceof HTMLInputElement)) {
    logSelect("fillSearchableMultiselect — fail: input not found", logCtx);
    return false;
  }

  input.focus();
  input.click();

  logSelect("fillSearchableMultiselect — typing search", logCtx, { query, pickFirstOnMiss });
  await typingText(input, query);
  await sleep(300);
  await dispatchEnterKey(input);
  if (!isAssociatedMenuOpen(widgetId, logCtx, true)) {
    await dispatchTrustedEnter(input, logCtx);
  }

  const picked = await pickFromAssociatedMenu(
    widgetId,
    (options) => pickSearchMatch(options, query, pickFirstOnMiss),
    false,
    logCtx
  );
  const selected = multiselectSelectedLabels(inputId).length > 0;
  const ok = picked || selected;
  logSelect("fillSearchableMultiselect — done", logCtx, { picked, selected, ok });
  return ok;
}

export async function openMultiselect(inputId: string, ctx?: SelectLogContext): Promise<string | null> {
  const logCtx = { ...ctx, inputId };
  logSelect("openMultiselect — start", logCtx);

  const input = document.getElementById(inputId);
  const container = multiselectContainerForInput(inputId);
  const widgetId = container?.id ?? null;

  if (!container || !widgetId) {
    logSelect("openMultiselect — fail: container/widget not found", logCtx, {
      inputFound: Boolean(input),
      containerFound: Boolean(container),
    });
    return null;
  }

  container.scrollIntoView({ block: "center", inline: "nearest" });
  await closeOpenMenus();

  const alreadyFilled = Boolean(container.querySelector('[data-automation-id="selectedItem"]'));
  const searchBtn = container.querySelector<HTMLElement>('[data-automation-id="promptSearchButton"]');
  const promptIcon = container.querySelector<HTMLElement>('[data-automation-id="promptIcon"]');
  logSelect("openMultiselect — opening", { ...logCtx, widgetId }, {
    alreadyFilled,
    hasSearchButton: Boolean(searchBtn),
    hasPromptIcon: Boolean(promptIcon),
    searchEnabled: multiselectSearchEnabled(container),
  });

  if (searchBtn) searchBtn.click();
  else if (promptIcon) promptIcon.click();
  else input?.click();

  await sleep(300);
  await waitForAssociatedMenu(widgetId, { ...logCtx, widgetId });
  logSelect("openMultiselect — done", { ...logCtx, widgetId });
  return widgetId;
}

export function buttonSelectFilled(buttonId: string, ctx?: SelectLogContext, quiet = false): boolean {
  const btn = document.getElementById(buttonId);
  if (!(btn instanceof HTMLButtonElement)) {
    if (!quiet) logSelect("buttonSelectFilled — button not found", { ...ctx, buttonId });
    return false;
  }
  const text = (btn.textContent ?? "").trim();
  const filled = text.length > 0 && !/^select one$/i.test(text);
  if (!quiet) logSelect("buttonSelectFilled", { ...ctx, buttonId }, { text, filled });
  return filled;
}

/** Open a button listbox, read options, then close with Escape. */
export async function extractButtonListboxOptions(
  buttonId: string,
  ctx?: SelectLogContext
): Promise<string[]> {
  const logCtx = { ...ctx, buttonId };
  const btn = document.getElementById(buttonId);
  if (!(btn instanceof HTMLButtonElement)) return [];

  await closeOpenMenus();

  logSelect("extractButtonListboxOptions — opening", logCtx, {
    currentText: (btn.textContent ?? "").trim(),
  });
  btn.scrollIntoView({ block: "center", inline: "nearest" });
  btn.click();
  await sleep(400);

  let menu = await waitForVisibleListbox(logCtx);
  if (!menu) {
    btn.click();
    await sleep(400);
    menu = await waitForVisibleListbox(logCtx);
  }
  if (!menu) return [];

  const options = capExtractedOptions(getMenuOptionTexts(menu));
  logSelect("extractButtonListboxOptions — done", logCtx, {
    optionCount: options.length,
    options: options.slice(0, 20),
    optionsTruncated: options.length > 20,
  });

  await closeOpenMenus();
  return options;
}

function multiselectSelectedLabels(inputId: string): string[] {
  const container = multiselectContainerForInput(inputId);
  if (!container) return [];
  // Menu options also use promptOption and live inside the prompt widget. Only count chosen pills.
  const pills = container.querySelectorAll<HTMLElement>(
    '[data-automation-id="selectedItem"] [data-automation-id="promptOption"], [data-automation-id="selectedItem"]'
  );
  const labels = [...pills].map((el) => optionText(el)).filter(Boolean);
  if (labels.length > 0) return labels;
  const selection = container.querySelector('[data-automation-id="promptSelectionLabel"]');
  const text = (selection?.textContent ?? "").trim();
  return text ? [text] : [];
}

/** Open multiselect, optionally search for lazy-loaded options, read menu, close. */
export async function extractMultiselectOptions(
  inputId: string,
  ctx?: SelectLogContext,
  searchSeed = "a"
): Promise<string[]> {
  const logCtx = { ...ctx, inputId };
  const container = multiselectContainerForInput(inputId);

  const selected = multiselectSelectedLabels(inputId);
  if (selected.length > 0) {
    logSelect("extractMultiselectOptions — already selected", logCtx, { selected });
    return selected;
  }

  const widgetId = await openMultiselect(inputId, logCtx);
  if (!widgetId) return [];

  const canSearch = container ? multiselectSearchEnabled(container) : false;
  const input = document.getElementById(inputId);
  if (canSearch && input instanceof HTMLInputElement && searchSeed) {
    input.focus();
    setNativeValue(input, searchSeed);
    await sleep(600);
  } else {
    await sleep(400);
  }

  const menu = await waitForAssociatedMenu(widgetId, logCtx);
  const options = capExtractedOptions(menu ? getMenuOptionTexts(menu) : []);

  logSelect("extractMultiselectOptions — done", logCtx, {
    canSearch,
    optionCount: options.length,
    options: options.slice(0, 20),
    optionsTruncated: options.length > 20,
  });

  await closeOpenMenus();
  return options;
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

async function pickFromVisibleListbox(
  picker: (options: string[]) => string,
  exactOnly: boolean,
  ctx?: SelectLogContext
): Promise<boolean> {
  const menu = await waitForVisibleListbox(ctx);
  if (!menu) return false;

  const el = pickMenuOptionElement(menu, picker, exactOnly, ctx);
  if (!el) return false;

  const clicked = optionText(el);
  logSelect("pickFromVisibleListbox — clicking option", ctx, { clicked });
  el.click();
  await sleep(250);
  return true;
}

/** Source field as aria-haspopup="listbox" button (single- or two-step). */
export async function fillSourceButtonListbox(
  buttonId: string,
  ctx?: SelectLogContext
): Promise<boolean> {
  const logCtx = { ...ctx, buttonId, field: ctx?.field ?? "How Did You Hear About Us?" };
  logSelect("fillSourceButtonListbox — start", logCtx);

  if (buttonSelectFilled(buttonId, logCtx, true)) {
    logSelect("fillSourceButtonListbox — skip: already filled", logCtx);
    return true;
  }

  const btn = document.getElementById(buttonId);
  if (!(btn instanceof HTMLButtonElement)) {
    logSelect("fillSourceButtonListbox — fail: button not found", logCtx);
    return false;
  }

  btn.click();
  await sleep(300);
  if (!(await pickFromVisibleListbox(pickSourceFirstStep, false, logCtx))) {
    logSelect("fillSourceButtonListbox — fail: first step pick failed", logCtx);
    return false;
  }

  if (buttonSelectFilled(buttonId, logCtx, true)) {
    logSelect("fillSourceButtonListbox — done after first step", logCtx);
    return true;
  }

  logSelect("fillSourceButtonListbox — waiting for second step", logCtx, {
    waitMs: SECOND_STEP_INITIAL_WAIT_MS,
  });
  await sleep(SECOND_STEP_INITIAL_WAIT_MS);

  let secondMenu = await waitForVisibleListbox(logCtx);
  if (!secondMenu) {
    btn.click();
    await sleep(300);
    secondMenu = await waitForVisibleListbox(logCtx);
  }

  if (secondMenu) {
    logSelect("fillSourceButtonListbox — second step menu open", logCtx);
    if (!(await pickFromVisibleListbox(pickSourceSecondStep, false, logCtx))) {
      logSelect("fillSourceButtonListbox — fail: second step pick failed", logCtx);
      return false;
    }
  } else {
    logSelect("fillSourceButtonListbox — single step (no second menu appeared)", logCtx);
  }

  const filled = buttonSelectFilled(buttonId, logCtx);
  logSelect("fillSourceButtonListbox — done", logCtx, { filled });
  return filled;
}

const SOURCE_EXCLUDE_TERMS = ["internal", "referral", "referred", "recruiter"];
const SOURCE_FIRST_TERMS = [
  "job board",
  "job site",
  "glassdoor",
  "indeed",
  "linkedin",
  "job posting",
];
const SOURCE_SECOND_TERMS = ["glassdoor", "indeed", "linkedin", "job posting"];

function isExcludedSourceOption(option: string): boolean {
  const lower = option.toLowerCase();
  return SOURCE_EXCLUDE_TERMS.some((term) => lower.includes(term));
}

function pickSourceByKeywords(options: string[], terms: string[]): string {
  const allowed = options.filter((option) => !isExcludedSourceOption(option));
  const pool = allowed.length > 0 ? allowed : options;

  for (const term of terms) {
    const found = pool.find((option) => option.toLowerCase().includes(term));
    if (found) return found;
  }
  return pool[pool.length - 1] ?? "";
}

export function pickSourceFirstStep(options: string[]): string {
  return pickSourceByKeywords(options, SOURCE_FIRST_TERMS);
}

export function pickSourceSecondStep(options: string[]): string {
  return pickSourceByKeywords(options, SOURCE_SECOND_TERMS);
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

/** Prefer Mr. / Mister; otherwise last selectable option. */
export function pickPrefixOption(options: string[]): string {
  const exact = options.find((o) => /^mr\.?$/i.test(o.trim()));
  if (exact) return exact;
  const mister = options.find((o) => /\bmister\b/i.test(o));
  if (mister) return mister;
  const startsMr = options.find((o) => /^mr\b/i.test(o.trim()));
  if (startsMr) return startsMr;
  return options[options.length - 1] ?? "";
}

export function pickPhoneCodeOption(options: string[]): string {
  const found = options.find((o) => o.toLowerCase().includes("united states of america"));
  return found ?? options[options.length - 1] ?? "";
}
