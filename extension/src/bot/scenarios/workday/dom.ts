// Workday Careers DOM helpers (myworkdayjobs.com).

import { requestRealTyping } from "../../contentRequests";
import { isWorkdayMaintenanceUrl } from "./workdayUrls";

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function inputByAutomationId(id: string): HTMLInputElement | null {
  const el = document.querySelector<HTMLInputElement>(`input[data-automation-id="${id}"]`);
  return el instanceof HTMLInputElement ? el : null;
}

function inputProto(
  el: HTMLInputElement | HTMLTextAreaElement
): typeof HTMLInputElement.prototype | typeof HTMLTextAreaElement.prototype {
  return el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
}

/** Set input value using the native prototype setter so React picks up the change. */
export function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto = inputProto(el);
  const instanceSetter = Object.getOwnPropertyDescriptor(el, "value")?.set;
  const protoSetter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  const setter = instanceSetter !== protoSetter && protoSetter ? protoSetter : instanceSetter ?? protoSetter;
  setter?.call(el, value);
  // Empty paste events are often ignored by Workday/React; deleteContentBackward commits clears.
  if (value) {
    el.dispatchEvent(
      new InputEvent("input", { bubbles: true, cancelable: true, inputType: "insertFromPaste", data: value })
    );
  } else {
    el.dispatchEvent(
      new InputEvent("input", { bubbles: true, cancelable: true, inputType: "deleteContentBackward" })
    );
  }
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Clear a text input and commit empty into Workday form state (focus cycle). */
export function clearInputById(id: string): boolean {
  const el = document.getElementById(id);
  if (!(el instanceof HTMLInputElement) && !(el instanceof HTMLTextAreaElement)) return true;

  el.click();
  el.focus();
  el.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  if (el.value.length > 0 && "select" in el) el.select();
  setNativeValue(el, "");
  el.removeAttribute("value");
  el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  el.blur();
  return el.value.trim().length === 0;
}

const TYPE_CHAR_DELAY_MS = 45;

function commitInputValue(input: HTMLInputElement, value: string): void {
  const proto = inputProto(input);
  const instanceSetter = Object.getOwnPropertyDescriptor(input, "value")?.set;
  const protoSetter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  const setter =
    instanceSetter !== protoSetter && protoSetter ? protoSetter : instanceSetter ?? protoSetter;
  setter?.call(input, value);
}

/** Type into an input character-by-character (keyboard/input events, not paste). */
export async function typingText(input: HTMLInputElement, text: string): Promise<void> {
  input.focus();
  input.click();
  input.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));

  commitInputValue(input, "");
  input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
  await sleep(40);

  let built = "";
  for (const char of text) {
    built += char;
    commitInputValue(input, built);
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: char, bubbles: true, cancelable: true })
    );
    input.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        cancelable: true,
        inputType: "insertText",
        data: char,
      })
    );
    input.dispatchEvent(
      new KeyboardEvent("keyup", { key: char, bubbles: true, cancelable: true })
    );
    await sleep(TYPE_CHAR_DELAY_MS);
  }

  input.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Focus/blur cycle so Workday commits the value attribute used on submit. */
export function commitWorkdayInput(el: HTMLInputElement | HTMLTextAreaElement): void {
  const value = el.value;
  el.click();
  el.focus();
  el.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  setNativeValue(el, value);
  el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  el.blur();
}

/** Section div (`…-dateSectionMonth`) — the input's own id also contains "dateSection". */
function dateSectionOf(input: HTMLInputElement): HTMLElement | null {
  const section = input.parentElement?.closest('[id*="dateSection"]');
  return section instanceof HTMLElement ? section : null;
}

function dateSpinbuttons(wrapper: Element): HTMLInputElement[] {
  const selectors = [
    '[data-automation-id="dateSectionMonth-input"]',
    '[data-automation-id="dateSectionDay-input"]',
    '[data-automation-id="dateSectionYear-input"]',
  ];
  const inputs: HTMLInputElement[] = [];
  for (const selector of selectors) {
    const el = wrapper.querySelector(selector);
    if (el instanceof HTMLInputElement) inputs.push(el);
  }
  return inputs;
}

/**
 * Workday renders each section's display (MM / DD / YYYY placeholder or digits) from its own
 * form state, so it is the source of truth — the spinbutton `value` can hold text React ignored.
 */
function dateSectionDisplayFilled(input: HTMLInputElement): boolean {
  const display =
    dateSectionOf(input)?.querySelector('[data-automation-id$="-display"]') ??
    document.getElementById(input.id.replace(/-input$/, "-display"));
  if (!display) return input.value.trim().length > 0;
  return /^\d+$/.test((display.textContent ?? "").trim());
}

function dateHelpTextHasPlaceholder(wrapper: Element): boolean {
  const help = wrapper.parentElement?.querySelector('[id^="helpText-"][aria-hidden="true"]');
  const text = (help?.textContent ?? "").replace(/^current value is\s*/i, "").trim();
  return /\b(MM|DD|YYYY)\b/.test(text);
}

function hiddenDateInput(wrapper: Element): HTMLInputElement | null {
  if (wrapper.id) {
    const byId = document.getElementById(`hiddenDateValueId-${wrapper.id}`);
    if (byId instanceof HTMLInputElement) return byId;
  }
  const labelledBy = wrapper.getAttribute("aria-labelledby") ?? "";
  const hiddenId = labelledBy.split(/\s+/).find((id) => id.startsWith("hiddenDateValueId-"));
  if (hiddenId) {
    const el = document.getElementById(hiddenId);
    if (el instanceof HTMLInputElement) return el;
  }
  return wrapper.querySelector<HTMLInputElement>('input[type="hidden"]');
}

function syncHiddenDateValue(wrapper: Element, date: Date): void {
  const hidden = hiddenDateInput(wrapper);
  if (!hidden) return;
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const yyyy = String(date.getFullYear());
  setNativeValue(hidden, `${yyyy}-${mm}-${dd}`);
  hidden.dispatchEvent(new Event("change", { bubbles: true }));
}

function dateWrapperHasValue(wrapper: Element): boolean {
  return dateSpinbuttons(wrapper).some((el) => el.value.trim().length > 0);
}

/** True when Workday accepts the date (spinbuttons filled, no ERROR/invalid state). */
export function dateWrapperIsValid(wrapper: Element | null): boolean {
  if (!wrapper) return false;

  const labelledBy = wrapper.getAttribute("aria-labelledby") ?? "";
  if (/\bERROR\b/i.test(labelledBy)) return false;
  if (wrapper.getAttribute("aria-invalid") === "true") return false;

  const field = wrapper.closest('[data-automation-id^="formField-"]');
  if (field?.querySelector('[data-automation-id="inputAlert"]')) return false;

  const inputs = dateSpinbuttons(wrapper);
  if (inputs.length === 0) return false;

  for (const input of inputs) {
    if (input.getAttribute("aria-invalid") === "true") return false;
    if (!input.value.trim()) return false;
    if (!dateSectionDisplayFilled(input)) return false;
  }

  return !dateHelpTextHasPlaceholder(wrapper);
}

function dateWrapperNeedsCommit(wrapper: Element): boolean {
  if (!dateWrapperHasValue(wrapper)) return false;
  return !dateWrapperIsValid(wrapper);
}

function readDateFromWrapper(wrapper: Element): Date | null {
  const year = parseInt(
    wrapper.querySelector<HTMLInputElement>('[data-automation-id="dateSectionYear-input"]')?.value ??
      "0",
    10
  );
  const month = parseInt(
    wrapper.querySelector<HTMLInputElement>('[data-automation-id="dateSectionMonth-input"]')?.value ??
      "0",
    10
  );
  const dayInput = wrapper.querySelector<HTMLInputElement>(
    '[data-automation-id="dateSectionDay-input"]'
  );
  const day = dayInput ? parseInt(dayInput.value, 10) : 1;
  if (!year || !month || !day) return null;
  const date = new Date(year, month - 1, day);
  return isNaN(date.getTime()) ? null : date;
}

/** Nudge spinbuttons to another date and back so Workday clears stale error state. */
export async function resyncWorkdayDateWrapper(wrapper: Element): Promise<boolean> {
  const target = readDateFromWrapper(wrapper);
  if (!target) return false;

  const nudge = new Date(target);
  nudge.setDate(nudge.getDate() + 1);
  if (nudge.getMonth() !== target.getMonth() && nudge.getFullYear() === target.getFullYear()) {
    nudge.setTime(target.getTime());
    nudge.setDate(nudge.getDate() - 1);
  }

  await fillWorkdayDateWrapper(wrapper, nudge);
  await fillWorkdayDateWrapper(wrapper, target);
  return dateWrapperIsValid(wrapper);
}

/** Retype (trusted keys) when spinbuttons hold values but Workday still reports invalid. */
export async function fixWorkdayDateWrapperIfNeeded(wrapper: Element | null): Promise<boolean> {
  if (!wrapper) return false;
  if (dateWrapperIsValid(wrapper)) return true;
  if (!dateWrapperHasValue(wrapper)) return false;

  const target = readDateFromWrapper(wrapper);
  if (target && (await fillWorkdayDateWrapper(wrapper, target))) return true;

  return resyncWorkdayDateWrapper(wrapper);
}

const DATE_SETTLE_MS = 300;

function dateSectionText(input: HTMLInputElement, date: Date): string {
  const id = input.getAttribute("data-automation-id") ?? "";
  if (id === "dateSectionMonth-input") return String(date.getMonth() + 1).padStart(2, "0");
  if (id === "dateSectionDay-input") return String(date.getDate()).padStart(2, "0");
  return String(date.getFullYear());
}

/** Viewport point on the section that actually receives the click (not covered by an overlay). */
function dateSectionClickPoint(input: HTMLInputElement): { x: number; y: number } | null {
  const section = dateSectionOf(input) ?? input;
  const rect = section.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return null;
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const hit = document.elementFromPoint(x, y);
  if (!hit || !section.contains(hit)) return null;
  return { x, y };
}

/**
 * Workday spinbuttons keep their own typed-digit state and ignore synthetic key/input events,
 * so type with real (CDP) keystrokes and Tab out so Workday re-validates on blur.
 */
async function fillWorkdayDateWrapperTrusted(wrapper: Element, date: Date): Promise<boolean> {
  const inputs = dateSpinbuttons(wrapper);
  if (inputs.length === 0) return false;

  wrapper.scrollIntoView({ block: "center", inline: "nearest" });
  await sleep(150);

  const segments: { clientX: number; clientY: number; text: string }[] = [];
  for (const input of inputs) {
    const point = dateSectionClickPoint(input);
    if (!point) return false;
    segments.push({ clientX: point.x, clientY: point.y, text: dateSectionText(input, date) });
  }

  try {
    await requestRealTyping(segments, true);
  } catch (error) {
    console.log("[bot] workday trusted date typing failed", error);
    return false;
  }

  // Tab lands on the calendar icon inside the same field; leave it so the field-level blur fires.
  const active = document.activeElement;
  if (active instanceof HTMLElement && wrapper.parentElement?.contains(active)) active.blur();
  await sleep(DATE_SETTLE_MS);
  return dateWrapperIsValid(wrapper);
}

async function fillDateSpinbutton(input: HTMLInputElement, value: string): Promise<void> {
  dateSectionOf(input)?.click();

  await typingText(input, value);

  input.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Tab", code: "Tab", bubbles: true })
  );
  input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  input.blur();
}

function commitWorkdayDateSpinbutton(el: HTMLInputElement): void {
  const value = el.value.trim();
  if (!value) return;
  dateSectionOf(el)?.click();
  el.focus();
  el.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  setNativeValue(el, value);
  el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  el.blur();
}

/** Fill month/day/year spinbuttons (trusted keys first, synthetic fallback). */
export async function fillWorkdayDateWrapper(wrapper: Element, date: Date): Promise<boolean> {
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

  if (await fillWorkdayDateWrapperTrusted(wrapper, date)) {
    console.log("[bot] workday date filled (trusted)", { id: wrapper.id });
    return true;
  }

  const monthInput = wrapper.querySelector<HTMLInputElement>(
    '[data-automation-id="dateSectionMonth-input"]'
  );
  const dayInput = wrapper.querySelector<HTMLInputElement>(
    '[data-automation-id="dateSectionDay-input"]'
  );
  const yearInput = wrapper.querySelector<HTMLInputElement>(
    '[data-automation-id="dateSectionYear-input"]'
  );

  if (monthInput) await fillDateSpinbutton(monthInput, String(date.getMonth() + 1));
  if (dayInput) await fillDateSpinbutton(dayInput, String(date.getDate()));
  if (yearInput) await fillDateSpinbutton(yearInput, String(date.getFullYear()));

  syncHiddenDateValue(wrapper, date);
  commitWorkdayDateWrapper(wrapper);
  await sleep(DATE_SETTLE_MS);
  const ok = dateWrapperIsValid(wrapper);
  console.log("[bot] workday date filled (synthetic)", { id: wrapper.id, ok });
  return ok;
}

/** Commit Workday date spinbuttons (month/day/year) so the form accepts the date on submit. */
export function commitWorkdayDateWrapper(wrapper: Element): void {
  // Re-pasting into an accepted date can reset Workday's section state.
  if (dateWrapperIsValid(wrapper)) return;
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

  const inputs = dateSpinbuttons(wrapper);
  for (const input of inputs) {
    commitWorkdayDateSpinbutton(input);
  }

  syncHiddenDateValue(
    wrapper,
    (() => {
      const year = parseInt(
        wrapper.querySelector<HTMLInputElement>('[data-automation-id="dateSectionYear-input"]')
          ?.value ?? "0",
        10
      );
      const month = parseInt(
        wrapper.querySelector<HTMLInputElement>('[data-automation-id="dateSectionMonth-input"]')
          ?.value ?? "1",
        10
      );
      const dayEl = wrapper.querySelector<HTMLInputElement>(
        '[data-automation-id="dateSectionDay-input"]'
      );
      const day = dayEl ? parseInt(dayEl.value, 10) : 1;
      return new Date(year, month - 1, day);
    })()
  );

  clickAtCoordinates(0, 0);
}

function clickAtCoordinates(x: number, y: number): void {
  const target = document.elementFromPoint(x, y) ?? document.body;
  const opts: MouseEventInit = {
    bubbles: true,
    cancelable: true,
    view: window,
    clientX: x,
    clientY: y,
    button: 0,
  };
  target.dispatchEvent(new MouseEvent("mousedown", opts));
  target.dispatchEvent(new MouseEvent("mouseup", opts));
  target.dispatchEvent(new MouseEvent("click", opts));
}

function isCommitCandidate(el: HTMLInputElement | HTMLTextAreaElement): boolean {
  if (el.disabled || el.readOnly) return false;
  if (el instanceof HTMLInputElement) {
    const type = (el.type || "text").toLowerCase();
    if (type === "hidden" || type === "checkbox" || type === "radio" || type === "file" || type === "button") {
      return false;
    }
  }
  return el.value.trim().length > 0;
}

function inputAttributeOutOfSync(el: HTMLInputElement | HTMLTextAreaElement): boolean {
  if (!isCommitCandidate(el)) return false;
  const attr = el.getAttribute("value") ?? "";
  return attr !== el.value;
}

function getApplyFlowPageRoot(): Element | null {
  return document.querySelector('[data-automation-id^="applyFlow"]');
}

/** True when an apply-flow page (or other Workday block) is visible, not just in DOM. */
export function isWorkdayElementVisible(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;

  let node: HTMLElement | null = el;
  while (node) {
    if (node.getAttribute("aria-hidden") === "true") return false;
    node = node.parentElement;
  }

  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") return false;

  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

export function hasVisibleApplyFlowPage(automationId: string): boolean {
  const el = document.querySelector(`[data-automation-id="${automationId}"]`);
  return isWorkdayElementVisible(el);
}

/** Re-commit inputs whose property value is not reflected in Workday form state. */
export async function commitUncommittedInputs(root?: ParentNode): Promise<number> {
  const scope = root ?? getApplyFlowPageRoot() ?? document;
  let count = 0;

  for (const wrapper of scope.querySelectorAll('[data-automation-id="dateInputWrapper"]')) {
    if (!dateWrapperNeedsCommit(wrapper)) continue;
    if (await fixWorkdayDateWrapperIfNeeded(wrapper)) count++;
  }

  for (const el of scope.querySelectorAll("input, textarea")) {
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) continue;
    if (el.closest('[data-automation-id="dateInputWrapper"]')) continue;
    // Never commit autofilled LinkedIn — My Experience clears it; committing would reintroduce it.
    if (el.id === "socialNetworkAccounts--linkedInAccount") continue;
    if (!inputAttributeOutOfSync(el)) continue;
    commitWorkdayInput(el);
    count++;
  }
  if (count > 0) {
    console.log("[bot] workday commitUncommittedInputs", { count });
  }
  return count;
}

export function fillAutomationInput(id: string, value: string): boolean {
  const el = inputByAutomationId(id);
  if (!el) return false;
  el.click();
  el.focus();
  el.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  setNativeValue(el, value);
  el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  el.blur();
  return el.value.trim().length > 0;
}

export function fillInputById(id: string, value: string): boolean {
  const el = document.getElementById(id);
  if (!(el instanceof HTMLInputElement) && !(el instanceof HTMLTextAreaElement)) return false;
  el.click();
  el.focus();
  el.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  setNativeValue(el, value);
  el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  el.blur();
  return el.value.trim().length > 0;
}

export function inputByIdHasValue(id: string): boolean {
  const el = document.getElementById(id);
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    return el.value.trim().length > 0;
  }
  return false;
}

export function selectRadioByNameValue(name: string, value: string): boolean {
  const input = document.querySelector<HTMLInputElement>(
    `input[name="${name}"][type="radio"][value="${value}"]`
  );
  if (!input) return false;
  if (!input.checked) input.click();
  return input.checked;
}

export function radioGroupSelected(name: string, value?: string): boolean {
  const checked = document.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`);
  if (!checked) return false;
  if (value != null) return checked.value === value;
  return true;
}

export function multiselectHasValue(inputId: string): boolean {
  const input = document.getElementById(inputId);
  const container = input?.closest(
    '[data-automation-id="multiSelectContainer"], [data-automation-id="responsiveMonikerPrompt"]'
  );
  if (!container) return false;
  if (container.querySelector('[data-automation-id="selectedItem"]')) return true;
  const label = container.querySelector('[data-automation-id="promptSelectionLabel"]');
  return (label?.textContent ?? "").trim().length > 0;
}

export function isWorkdayMultiselectInput(inputId: string): boolean {
  const input = document.getElementById(inputId);
  return Boolean(
    input?.closest(
      '[data-automation-id="multiSelectContainer"], [data-automation-id="responsiveMonikerPrompt"]'
    )
  );
}

export function automationInputHasValue(id: string): boolean {
  const el = inputByAutomationId(id);
  return (el?.value.trim().length ?? 0) > 0;
}

export function checkAutomationCheckbox(id: string): boolean {
  const el = inputByAutomationId(id);
  if (!el || el.type !== "checkbox") return false;
  if (!el.checked) el.click();
  return el.checked;
}

export function automationCheckboxChecked(id: string): boolean {
  const el = inputByAutomationId(id);
  return el instanceof HTMLInputElement && el.type === "checkbox" ? el.checked : false;
}

export function checkInputById(id: string): boolean {
  const el = document.getElementById(id);
  if (!(el instanceof HTMLInputElement) || el.type !== "checkbox") return false;
  if (!el.checked) el.click();
  return el.checked;
}

export function inputCheckboxChecked(id: string): boolean {
  const el = document.getElementById(id);
  return el instanceof HTMLInputElement && el.type === "checkbox" && el.checked;
}

export async function clickAutomationButton(id: string): Promise<boolean> {
  if (id === "pageFooterNextButton") {
    await commitUncommittedInputs();
  }
  const btn = document.querySelector<HTMLButtonElement>(`button[data-automation-id="${id}"]`);
  if (btn) {
    btn.click();
    return true;
  }
  return false;
}

export function clickVisibleAuthFilter(label: string): boolean {
  const selector = `[data-automation-id="click_filter"]`;
  const filter = document.querySelector<HTMLButtonElement>(selector);
  if (!filter) return false;
  const aria = filter.getAttribute("aria-label") ?? "";
  if (aria.toLowerCase() === label.toLowerCase() || filter.textContent?.toLowerCase() === label.toLowerCase()) {
    filter.click();
    return true;
  } else {
    return false;
  }
}

export function hasCreateAccountForm(): boolean {
  if (hasApplicationSubmittedPage()) return false;
  return Boolean(
    document.querySelector('[data-automation-id="createAccountSubmitButton"]') ??
      document.querySelector('input[data-automation-id="createAccountCheckbox"]')
  );
}

export function hasSignInForm(): boolean {
  return Boolean(document.querySelector('[data-automation-id="signInSubmitButton"]'));
}

export function hasSignInSocialPage(): boolean {
  return Boolean(
    document.querySelector('[data-automation-id="signInContent"]') &&
      document.querySelector('[data-automation-id="SignInWithEmailButton"]')
  );
}

export function hasSignInWithEmailButton(): boolean {
  return Boolean(document.querySelector('[data-automation-id="SignInWithEmailButton"]'));
}

export function hasCreateAccountCheckbox(): boolean {
  return Boolean(inputByAutomationId("createAccountCheckbox"));
}

export function createAccountFormValid(): boolean {
  const fieldsValid =
    automationInputHasValue("email") &&
    automationInputHasValue("password") &&
    automationInputHasValue("verifyPassword");
  if (!fieldsValid) return false;
  if (!hasCreateAccountCheckbox()) return true;
  return automationCheckboxChecked("createAccountCheckbox");
}

export function signInFormValid(): boolean {
  return automationInputHasValue("email") && automationInputHasValue("password");
}

function authViewTitleText(): string {
  const title =
    document.getElementById("authViewTitle") ??
    document.querySelector('[data-automation-id="signInContent"] h3');
  return (title?.textContent ?? "").trim().toLowerCase();
}

export function hasSignInCredentialsError(): boolean {
  const alert = document.querySelector('[data-automation-id="errorMessage"]');
  const text = alert?.textContent ?? "";
  return (
    /wrong email address or password|account might be locked/i.test(text) ||
    /need to reset your password|forgot password to continue/i.test(text)
  );
}

export function hasForgotPasswordPage(): boolean {
  if (authViewTitleText().includes("forgot password")) return true;
  return Boolean(
    document.querySelector('[data-automation-id="signInContent"]') &&
      inputByAutomationId("email") &&
      !inputByAutomationId("password") &&
      document.querySelector('[data-automation-id="resetPasswordButton"]')
  );
}

export function hasForgotPasswordAlertMessage(): boolean {
  const alert = document.querySelector('[data-automation-id="alertMessage"]');
  const text = alert?.textContent ?? "";
  return /instructions to reset your password/i.test(text);
}

export function forgotPasswordFormValid(): boolean {
  if (hasForgotPasswordAlertMessage()) return true;
  return automationInputHasValue("email");
}

export function hasResetPasswordPage(): boolean {
  // Create Account also shows password + verifyPassword — never treat it as reset.
  if (hasCreateAccountForm()) return false;
  if (/\/passwordreset\//i.test(location.pathname)) return true;
  if (authViewTitleText().includes("reset password")) return true;
  return Boolean(
    inputByAutomationId("password") &&
      inputByAutomationId("verifyPassword") &&
      !inputByAutomationId("email") &&
      !hasSignInForm()
  );
}

export function resetPasswordFormValid(): boolean {
  return automationInputHasValue("password") && automationInputHasValue("verifyPassword");
}

export function clickResetPasswordButton(): boolean {
  if (clickVisibleAuthFilter("Reset Password")) return true;
  if (clickVisibleAuthFilter("Submit")) return true;
  const btn = document.querySelector<HTMLButtonElement>(
    'button[data-automation-id="resetPasswordButton"]'
  );
  if (btn) {
    btn.click();
    return true;
  }
  return false;
}

export function hasSignInVerificationRequired(): boolean {
  const alert = document.querySelector('[data-automation-id="errorMessage"]');
  const text = alert?.textContent ?? "";
  return /verify your account before you sign in/i.test(text);
}

export function hasUploadResumePage(): boolean {
  const el =
    document.querySelector('[data-automation-id="applyFlowAutoFillPage"]') ??
    document.querySelector('[data-automation-id="resumeUpload"]');
  return isWorkdayElementVisible(el);
}

export function hasAlreadyAppliedPage(): boolean {
  return Boolean(document.querySelector('[data-automation-id="alreadyAppliedPage"]'));
}

/** Post-submit confirmation inside signInContent (create-account shell, application already sent). */
export function hasApplicationSubmittedPage(): boolean {
  const content = document.querySelector('[data-automation-id="signInContent"]');
  if (!content) return false;
  const text = (content.textContent ?? "").toLowerCase();

  if (text.includes("your application has successfully been submitted")) return true;
  if (text.includes("thank you applying") || text.includes("thank you for applying")) return true;
  if (text.includes("congratulations") && text.includes("successfully been submitted")) return true;

  return (
    text.includes("congratulations") &&
    Boolean(content.querySelector('[data-automation-id="auth_form_img_container"] .wd-icon-check-circle'))
  );
}

/** Workday 404 / job removed — "The page you are looking for doesn't exist." */
export function hasInvalidContentPage(): boolean {
  const el = document.querySelector('[data-automation-id="invalid-content"]');
  if (!el) return false;
  if (el.querySelector('[data-automation-id="searchForJobsButton"]')) return true;
  const text = (el.textContent ?? "").toLowerCase();
  return (
    text.includes("page you are looking for") ||
    text.includes("doesn't exist") ||
    text.includes("does not exist")
  );
}

/**
 * Planned-maintenance outage (community.workday.com/maintenance-page or the
 * same Drupal outage markup served on a tenant host). Treat as job closed.
 */
export function hasWorkdayMaintenancePage(): boolean {
  if (isWorkdayMaintenanceUrl(location.href)) return true;
  if (document.querySelector("img.maintenance-icon") && document.querySelector("#locale-switcher")) {
    return true;
  }
  const title = (document.querySelector("h2.page-title, .page-title")?.textContent ?? "").trim();
  if (/workday is currently unavailable/i.test(title)) return true;
  const text = (document.querySelector("main[role='main']") ?? document.body)?.textContent ?? "";
  return (
    /workday is currently unavailable/i.test(text) ||
    (/workday is performing planned maintenance/i.test(text) && /check back later/i.test(text))
  );
}

/** Job removed, invalid posting, or Workday platform maintenance. */
export function isClosedPage(): boolean {
  return hasInvalidContentPage() || hasWorkdayMaintenancePage();
}

function attachFileToWorkdayInput(
  input: HTMLInputElement,
  dataBase64: string,
  filename: string
): boolean {
  try {
    const bytes = Uint8Array.from(atob(dataBase64), (c) => c.charCodeAt(0));
    const file = new File([bytes], filename || "resume.pdf", { type: "application/pdf" });
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  } catch {
    return false;
  }
}

export function attachWorkdayResume(dataBase64: string, filename: string): boolean {
  const input = document.querySelector<HTMLInputElement>(
    'input[data-automation-id="file-upload-input-ref"]'
  );
  if (!(input instanceof HTMLInputElement)) return false;
  return attachFileToWorkdayInput(input, dataBase64, filename);
}

/** Attach a PDF to a Workday file-upload widget scoped to a container (e.g. cover letter). */
export function attachWorkdayFileInContainer(
  container: Element,
  dataBase64: string,
  filename: string
): boolean {
  const input = container.querySelector<HTMLInputElement>(
    'input[data-automation-id="file-upload-input-ref"], input[type="file"]'
  );
  if (!(input instanceof HTMLInputElement)) return false;
  return attachFileToWorkdayInput(input, dataBase64, filename || "cover letter.pdf");
}

/** True when a Workday file-upload section shows a successful attachment. */
export function workdayFileUploadComplete(container: Element | null | undefined): boolean {
  if (!container) return false;
  if (container.querySelector('[data-automation-id="file-upload-successful"]')) return true;
  const name = container.querySelector('[data-automation-id="file-upload-item-name"]');
  return (name?.textContent ?? "").trim().length > 0;
}

/** True when Workday shows a successfully uploaded resume file. */
export function resumeUploadComplete(): boolean {
  return workdayFileUploadComplete(document.body);
}
