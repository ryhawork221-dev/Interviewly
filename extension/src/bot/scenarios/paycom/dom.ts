// Paycom ATS (paycomonline.net) DOM helpers.

import type { BotProfileDetail } from "../../types";
import { sleep } from "../../util";

export function bodyText(): string {
  return document.body?.innerText ?? "";
}

type InputWithTracker = (HTMLInputElement | HTMLTextAreaElement) & {
  _valueTracker?: { setValue(value: string): void };
};

/** Set value so React controlled inputs pick up the change (Paycom uiLib). */
function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const protoSetter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  const ownSetter = Object.getOwnPropertyDescriptor(el, "value")?.set;

  // Force React's value tracker to see a change from the previous value.
  const tracker = (el as InputWithTracker)._valueTracker;
  tracker?.setValue(el.value === value ? `${value}\u200b` : el.value);

  if (ownSetter && ownSetter !== protoSetter) ownSetter.call(el, value);
  else if (protoSetter) protoSetter.call(el, value);
  else el.value = value;

  el.dispatchEvent(
    new InputEvent("input", {
      bubbles: true,
      cancelable: true,
      inputType: "insertText",
      data: value,
    })
  );
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

const FIELD_ERROR_RE =
  /entry must be provided|format is incorrect|incorrect format|invalid (ssn|social|date|email|phone|entry)/i;

/** True when Paycom still shows the field as invalid despite a DOM value. */
export function fieldShowsValidationError(
  el: HTMLInputElement | HTMLTextAreaElement | null | undefined
): boolean {
  if (!el) return false;
  if (el.getAttribute("aria-invalid") === "true") return true;
  const helperId = el.getAttribute("aria-describedby");
  if (helperId) {
    const helper = document.getElementById(helperId);
    if (helper && FIELD_ERROR_RE.test(helper.textContent ?? "")) {
      return true;
    }
  }
  const wrap = el.closest(".ui-input-error, .uiLibInput, [class*='ui-input']");
  if (wrap?.querySelector(".ui-input-error, [class*='ui-input-error']")) {
    if (FIELD_ERROR_RE.test(wrap.textContent ?? "")) return true;
  }
  return false;
}

/**
 * Commit a text value so Paycom React validators clear `aria-invalid`.
 * Clear-then-set avoids stale "filled" DOM that the form still rejects.
 */
export async function commitTextValue(
  el: HTMLInputElement | HTMLTextAreaElement,
  value: string
): Promise<boolean> {
  const next = value.trim();
  if (!next) return false;

  el.scrollIntoView({ block: "center", inline: "nearest" });
  el.focus();
  el.click();
  el.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));

  setNativeValue(el, "");
  el.dispatchEvent(
    new InputEvent("input", { bubbles: true, cancelable: true, inputType: "deleteContentBackward" })
  );
  await sleep(30);

  setNativeValue(el, next);
  el.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
  el.dispatchEvent(new KeyboardEvent("keyup", { key: "Tab", bubbles: true }));
  el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  el.dispatchEvent(new Event("blur", { bubbles: true }));
  el.blur();

  return el.value.trim().length > 0 && !fieldShowsValidationError(el);
}

const TYPE_CHAR_DELAY_MS = 45;

/** Type into an input character-by-character (Paycom date/text fields). */
export async function typingText(
  input: HTMLInputElement,
  text: string,
  options: { blur?: boolean } = {}
): Promise<void> {
  const shouldBlur = options.blur !== false;

  input.focus();
  input.click();
  input.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));

  setNativeValue(input, "");
  input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
  await sleep(40);

  let built = "";
  for (const char of text) {
    built += char;
    setNativeValue(input, built);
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
  if (shouldBlur) {
    input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    input.blur();
  }
}

function setSelectValue(select: HTMLSelectElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
  if (setter) setter.call(select, value);
  else select.value = value;
  select.dispatchEvent(new Event("input", { bubbles: true }));
  select.dispatchEvent(new Event("change", { bubbles: true }));
}

function buttonLabel(btn: Element): string {
  return (btn.textContent ?? "").replace(/\s+/g, " ").trim();
}

/** Apply CTA on the job description page. */
export function getApplyButton(): HTMLButtonElement | null {
  return document.querySelector<HTMLButtonElement>('[data-testid="Apply-loadingbutton"]');
}

/** Hot-job / redesigned portal CTA (bolt icon + "Quick Apply"). */
export function getQuickApplyButton(): HTMLButtonElement | null {
  return (
    Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(
      (btn) => !btn.disabled && /^quick apply$/i.test(buttonLabel(btn))
    ) ?? null
  );
}

/** Already-started application CTA (replaces Apply on some postings). */
export function getTrackApplicationButton(): HTMLButtonElement | null {
  return (
    Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find((btn) =>
      /^track application$/i.test(buttonLabel(btn))
    ) ?? null
  );
}

export function hasApplyButton(): boolean {
  return getApplyButton() != null;
}

export function hasQuickApplyButton(): boolean {
  return getQuickApplyButton() != null;
}

export function hasTrackApplicationButton(): boolean {
  return getTrackApplicationButton() != null;
}

/** Job description page with Apply, Quick Apply, or Track Application. */
export function isJobDescriptionPage(): boolean {
  return hasQuickApplyButton() || hasApplyButton() || hasTrackApplicationButton();
}

export function clickApplyButton(): boolean {
  const btn = getApplyButton();
  if (!btn || btn.disabled) return false;
  btn.click();
  return true;
}

export function clickQuickApplyButton(): boolean {
  const btn = getQuickApplyButton();
  if (!btn || btn.disabled) return false;
  btn.click();
  return true;
}

export function clickTrackApplicationButton(): boolean {
  const btn = getTrackApplicationButton();
  if (!btn || btn.disabled) return false;
  btn.click();
  return true;
}

/** Prefer Quick Apply, then Apply, then Track Application. */
export function clickJobDescriptionCta(): boolean {
  if (hasQuickApplyButton()) return clickQuickApplyButton();
  if (hasApplyButton()) return clickApplyButton();
  if (hasTrackApplicationButton()) return clickTrackApplicationButton();
  return false;
}

function authDialogs(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('div[role="dialog"]'));
}

function dialogTitle(dialog: Element): string {
  const title = dialog.querySelector(".uiLibHeaderTitle");
  return (title?.textContent ?? "").replace(/\s+/g, " ").trim();
}

/** Forgot-password dialog (opened from Sign In). */
export function getForgotPasswordDialog(): HTMLElement | null {
  return (
    authDialogs().find(
      (dialog) =>
        dialog.querySelector('[data-testid="forgotEmail"]') != null ||
        /^forgot password$/i.test(dialogTitle(dialog))
    ) ?? null
  );
}

export function hasForgotPasswordDialog(): boolean {
  return getForgotPasswordDialog() != null;
}

export function fillForgotPasswordForm(profile: BotProfileDetail): void {
  const dialog = getForgotPasswordDialog();
  const email = profile.email?.trim() ?? "";
  if (email) fillDialogInput(dialog, "forgotEmail", email);
}

export function forgotPasswordFormValid(): boolean {
  return dialogInputHasValue(getForgotPasswordDialog(), "forgotEmail");
}

export function getForgotPasswordSendButton(): HTMLButtonElement | null {
  const dialog = getForgotPasswordDialog();
  if (!dialog) return null;

  const byTestId = dialog.querySelector<HTMLButtonElement>(
    '[data-testid="undefined-loadingbutton"]'
  );
  if (byTestId && /send email/i.test((byTestId.textContent ?? "").replace(/\s+/g, " ").trim())) {
    return byTestId;
  }

  return (
    Array.from(dialog.querySelectorAll<HTMLButtonElement>("button")).find((btn) =>
      /send email/i.test((btn.textContent ?? "").replace(/\s+/g, " ").trim())
    ) ?? null
  );
}

export function clickForgotPasswordSend(): boolean {
  const btn = getForgotPasswordSendButton();
  if (!btn || btn.disabled) return false;
  btn.click();
  return true;
}

/** "Email Sent" confirmation after requesting a password reset. */
export function getEmailSentDialog(): HTMLElement | null {
  return (
    authDialogs().find(
      (dialog) =>
        /^email sent$/i.test(dialogTitle(dialog)) ||
        (/password reset email/i.test(dialog.textContent ?? "") &&
          /resend email/i.test(dialog.textContent ?? ""))
    ) ?? null
  );
}

export function hasEmailSentDialog(): boolean {
  return getEmailSentDialog() != null;
}

// --- reset password page ----------------------------------------------------

export function isResetPasswordPage(): boolean {
  if (document.querySelector('[data-testid="newPassword"]') != null) return true;
  try {
    if (/\/password-reset\/[^/]+/i.test(location.pathname)) {
      return /reset password/i.test(bodyText());
    }
  } catch {
    /* ignore */
  }
  return false;
}

export function fillResetPasswordForm(password: string): void {
  const root = document.documentElement;
  if (password) {
    fillDialogInput(root, "newPassword", password);
    fillDialogInput(root, "confirmNewPassword", password);
  }
}

export function resetPasswordFormValid(): boolean {
  const root = document.documentElement;
  return (
    dialogInputHasValue(root, "newPassword") && dialogInputHasValue(root, "confirmNewPassword")
  );
}

export function getResetPasswordSubmitButton(): HTMLButtonElement | null {
  const byTestId = Array.from(
    document.querySelectorAll<HTMLButtonElement>(
      'button[data-testid="undefined-loadingbutton"], button[data-testid$="-loadingbutton"]'
    )
  );
  return (
    byTestId.find((btn) => /^reset$/i.test((btn.textContent ?? "").replace(/\s+/g, " ").trim())) ??
    Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find((btn) =>
      /^reset$/i.test((btn.textContent ?? "").replace(/\s+/g, " ").trim())
    ) ??
    null
  );
}

export function clickResetPasswordSubmit(): boolean {
  const btn = getResetPasswordSubmitButton();
  if (!btn || btn.disabled) return false;
  btn.click();
  return true;
}

/** True after Paycom accepts the new password (form gone or success copy). */
export function isPasswordResetSuccess(): boolean {
  const text = bodyText();
  if (
    /password (has been |was )?(successfully )?reset/i.test(text) ||
    /your password has been (updated|changed)/i.test(text) ||
    /password (changed|updated) successfully/i.test(text)
  ) {
    return true;
  }

  // Submit succeeded and the reset form is no longer on the page.
  try {
    if (
      /\/password-reset\//i.test(location.pathname) &&
      document.querySelector('[data-testid="newPassword"]') == null &&
      !/you need to enable javascript/i.test(text)
    ) {
      return text.trim().length > 0;
    }
  } catch {
    /* ignore */
  }

  return false;
}

/** Cookie banner on career portal pages (including password reset). */
export function clickAcceptCookies(): boolean {
  const btn = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find((el) =>
    /accept cookies/i.test((el.textContent ?? "").replace(/\s+/g, " ").trim())
  );
  if (!btn) return false;
  btn.click();
  return true;
}

/** "Sign In" dialog (email + password). */
export function getSignInDialog(): HTMLElement | null {
  if (hasForgotPasswordDialog() || hasEmailSentDialog() || hasQuickApplyDialog()) return null;
  return (
    authDialogs().find(
      (dialog) =>
        dialog.querySelector('[data-testid="signInSubmitButton-loadingbutton"]') != null ||
        (dialog.querySelector('[data-testid="password"]') != null &&
          dialog.querySelector('[data-testid="firstName"]') == null) ||
        /^sign in$/i.test(dialogTitle(dialog))
    ) ?? null
  );
}

export function hasSignInDialog(): boolean {
  return getSignInDialog() != null;
}

/** Quick Apply contact + resume modal (hot-job flow). */
export function getQuickApplyDialog(): HTMLElement | null {
  if (hasForgotPasswordDialog() || hasEmailSentDialog()) return null;
  return (
    authDialogs().find(
      (dialog) =>
        /^quick apply$/i.test(dialogTitle(dialog)) ||
        dialog.querySelector('[data-testid="submitApplication-loadingbutton"]') != null
    ) ?? null
  );
}

export function hasQuickApplyDialog(): boolean {
  return getQuickApplyDialog() != null;
}

/** "Getting You Started" create-account dialog after Apply. */
export function getSignupDialog(): HTMLElement | null {
  if (
    hasSignInDialog() ||
    hasForgotPasswordDialog() ||
    hasEmailSentDialog() ||
    hasQuickApplyDialog()
  ) {
    return null;
  }
  return (
    authDialogs().find(
      (dialog) =>
        dialog.querySelector('[data-testid="createAccountNextButton-loadingbutton"]') != null ||
        dialog.querySelector('[data-testid="firstName"]') != null ||
        /getting you started/i.test(dialogTitle(dialog))
    ) ?? null
  );
}

export function hasSignupDialog(): boolean {
  return getSignupDialog() != null;
}

/** Create-account submit failed because the email is already registered. */
export function hasAlreadyRegisteredError(): boolean {
  const dialog = getSignupDialog();
  if (!dialog) return false;

  const notice =
    dialog.querySelector<HTMLElement>(
      '[data-testid="Notice container for error notice"], [role="alert"]'
    ) ?? dialog;
  return /already registered/i.test(notice.textContent ?? "");
}

export function clickSignInLink(): boolean {
  const dialog = getSignupDialog();
  const link = dialog?.querySelector<HTMLElement>(
    '[data-testid="signInClickableTextClickableText"]'
  );
  if (!link) return false;
  link.click();
  return true;
}

const SIGNUP_PHONE_TEST_ID = "candidate-primary-phone-fieldinternationalphonenumbers";
const SMS_OPT_IN_NAME = "candidate-primary-phone-message-opt-in-field";

function dialogInput(dialog: Element | null, testId: string): HTMLInputElement | null {
  if (!dialog) return null;
  return dialog.querySelector<HTMLInputElement>(`[data-testid="${CSS.escape(testId)}"]`);
}

function dialogInputHasValue(dialog: Element | null, testId: string): boolean {
  return (dialogInput(dialog, testId)?.value ?? "").trim().length > 0;
}

function fillDialogInput(dialog: Element | null, testId: string, value: string): boolean {
  if (!value.trim()) return false;
  const input = dialogInput(dialog, testId);
  if (!input || input.disabled) return false;

  const next = value.trim();
  if (input.value.trim() === next) return true;

  input.focus();
  setNativeValue(input, next);
  input.blur();
  return input.value.trim() === next || input.value.trim().length > 0;
}

function phoneDigits(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) return digits.slice(1);
  return digits;
}

function formatSignupPhone(value: string): string {
  const d = phoneDigits(value);
  if (d.length === 10) return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
  return d;
}

function hasSignupPhoneField(): boolean {
  return dialogInput(getSignupDialog(), SIGNUP_PHONE_TEST_ID) != null;
}

function smsOptInRadios(): HTMLInputElement[] {
  const dialog = getSignupDialog();
  if (!dialog) return [];
  return Array.from(
    dialog.querySelectorAll<HTMLInputElement>(`input[name="${SMS_OPT_IN_NAME}"]`)
  );
}

function hasSmsOptIn(): boolean {
  return smsOptInRadios().length > 0;
}

function smsOptInNoSelected(): boolean {
  const dialog = getSignupDialog();
  if (!dialog) return true;

  const noWrap = dialog.querySelector<HTMLElement>('[data-testid="N-radio"]');
  if (noWrap?.classList.contains("ui-radio-checked")) return true;

  const noInput = dialog.querySelector<HTMLInputElement>(
    `input[name="${SMS_OPT_IN_NAME}"][value="N"]`
  );
  if (noInput?.checked) return true;

  // uiLib sometimes only reflects selection on the icon aria-label
  const icon = noWrap?.querySelector('[data-testid="uiLibRadioIconcheckedNoColorPassed"]');
  return icon != null;
}

/** Click a Paycom uiLib radio. Prefer the label — outer wrappers do not toggle. */
export function selectRadioInput(input: HTMLInputElement): boolean {
  if (input.checked) return true;

  const label = input.closest("label");
  const radioBase = input.closest<HTMLElement>(".uiLibRadioButtonBase");
  (label ?? radioBase ?? input).click();
  if (input.checked) return true;

  input.click();
  if (input.checked) return true;

  input.checked = true;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  input.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  return input.checked;
}

function normalizeChoice(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function selectRadioInContainer(container: Element, value: string): boolean {
  const wanted = normalizeChoice(value);
  if (!wanted) return false;

  const inputs = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
  const match =
    inputs.find((input) => normalizeChoice(input.value) === wanted) ??
    inputs.find((input) => {
      const label = normalizeChoice(input.closest("label")?.textContent ?? "");
      return label === wanted || label.includes(wanted) || wanted.includes(label);
    });

  if (!match) return false;
  return selectRadioInput(match);
}

function selectSmsOptInNo(): boolean {
  if (!hasSmsOptIn()) return true;

  const dialog = getSignupDialog();
  const noInput = dialog?.querySelector<HTMLInputElement>(
    `input[name="${SMS_OPT_IN_NAME}"][value="N"]`
  );
  // Prefer the live input.checked — visual class can lag / lie.
  if (noInput && !noInput.checked) {
    selectRadioInput(noInput);
  }
  return smsOptInNoSelected();
}

const SIGNUP_PRIVACY_CHECKBOX_ID = "confirmPrivacyPolicy";

/** Track that we opened the Privacy Policy (Paycom requires open + agree). */
let signupPrivacyPolicyOpened = false;

function hasSignupPrivacyPolicy(): boolean {
  const dialog = getSignupDialog();
  if (!dialog) return false;
  return (
    dialog.querySelector(`#${CSS.escape(SIGNUP_PRIVACY_CHECKBOX_ID)}`) != null ||
    dialog.querySelector(`#CheckboxOuterID-${CSS.escape(SIGNUP_PRIVACY_CHECKBOX_ID)}`) != null
  );
}

function signupPrivacyPolicyChecked(): boolean {
  if (!hasSignupPrivacyPolicy()) return true;
  return uiCheckboxChecked(SIGNUP_PRIVACY_CHECKBOX_ID);
}

/** Nested Privacy Policy modal opened from the signup dialog. */
function getPrivacyPolicyDialog(): HTMLElement | null {
  const signup = getSignupDialog();
  return (
    authDialogs().find((dialog) => {
      if (signup && dialog === signup) return false;
      if (/privacy policy/i.test(dialogTitle(dialog))) return true;
      const text = (dialog.textContent ?? "").slice(0, 800);
      if (!/privacy policy/i.test(text)) return false;
      return Array.from(dialog.querySelectorAll("button")).some((b) =>
        /agree|accept|close|ok/i.test((b.textContent ?? "").replace(/\s+/g, " ").trim())
      );
    }) ?? null
  );
}

function dismissPrivacyPolicyDialog(): boolean {
  const dialog = getPrivacyPolicyDialog();
  if (!dialog) return false;

  const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>("button"));
  const agree =
    buttons.find((b) =>
      /^(i agree|agree|accept)$/i.test((b.textContent ?? "").replace(/\s+/g, " ").trim())
    ) ??
    buttons.find((b) => /agree|accept/i.test((b.textContent ?? "").replace(/\s+/g, " ").trim()));
  if (agree) {
    agree.click();
    return true;
  }

  const close =
    dialog.querySelector<HTMLElement>('[data-testid="close-icon"]')?.closest("button") ??
    buttons.find((b) => /close/i.test(b.getAttribute("aria-label") ?? ""));
  close?.click();
  return true;
}

function openSignupPrivacyPolicyLink(): boolean {
  const dialog = getSignupDialog();
  if (!dialog) return false;

  const link =
    dialog.querySelector<HTMLElement>('[data-testid="privacyPolicyClickableTextClickableText"]') ??
    Array.from(dialog.querySelectorAll<HTMLElement>('[role="link"], [data-testid*="ClickableText"]')).find(
      (el) => /^privacy policy$/i.test((el.textContent ?? "").replace(/\s+/g, " ").trim())
    );
  if (!link) return false;
  link.click();
  return true;
}

/**
 * Paycom requires opening the Privacy Policy before the checkbox counts.
 * Click the checkbox button (not the label) — the label contains the Policy link.
 */
export function ensureSignupPrivacyPolicy(): boolean {
  if (!hasSignupPrivacyPolicy()) {
    signupPrivacyPolicyOpened = false;
    return true;
  }
  if (signupPrivacyPolicyChecked()) {
    signupPrivacyPolicyOpened = false;
    return true;
  }

  if (getPrivacyPolicyDialog()) {
    dismissPrivacyPolicyDialog();
    signupPrivacyPolicyOpened = true;
  } else if (!signupPrivacyPolicyOpened) {
    if (openSignupPrivacyPolicyLink()) {
      signupPrivacyPolicyOpened = true;
      return false;
    }
  }

  if (getPrivacyPolicyDialog()) return false;

  // Prefer the checkbox button — label clicks often hit the Policy link instead.
  const btn = uiCheckboxButton(SIGNUP_PRIVACY_CHECKBOX_ID);
  btn?.scrollIntoView({ block: "center", inline: "nearest" });
  btn?.click();
  if (signupPrivacyPolicyChecked()) return true;

  return ensureCheckboxById(SIGNUP_PRIVACY_CHECKBOX_ID, true);
}

export function fillSignupForm(profile: BotProfileDetail): void {
  const dialog = getSignupDialog();
  const firstName = profile.firstName?.trim() ?? "";
  const lastName = profile.lastName?.trim() ?? "";
  const email = profile.email?.trim() ?? "";
  const phone = formatSignupPhone(profile.phone ?? "");

  if (firstName) fillDialogInput(dialog, "firstName", firstName);
  if (lastName) fillDialogInput(dialog, "lastName", lastName);
  if (email) {
    fillDialogInput(dialog, "email", email);
    // Confirm often lags / clears after email — always set last among identity fields.
    fillDialogInput(dialog, "confirmEmail", email);
  }
  if (hasSignupPhoneField() && phone) {
    fillDialogInput(dialog, SIGNUP_PHONE_TEST_ID, phone);
  }
  if (email) {
    fillDialogInput(dialog, "confirmEmail", email);
  }
  if (hasSmsOptIn()) {
    selectSmsOptInNo();
  }
  ensureSignupPrivacyPolicy();
}

export function signupFormValid(): boolean {
  const dialog = getSignupDialog();
  if (
    !dialogInputHasValue(dialog, "firstName") ||
    !dialogInputHasValue(dialog, "lastName") ||
    !dialogInputHasValue(dialog, "email") ||
    !dialogInputHasValue(dialog, "confirmEmail")
  ) {
    return false;
  }

  const email = dialogInput(dialog, "email")?.value.trim() ?? "";
  const confirm = dialogInput(dialog, "confirmEmail")?.value.trim() ?? "";
  if (email && confirm && email.toLowerCase() !== confirm.toLowerCase()) {
    return false;
  }

  if (hasSignupPhoneField()) {
    const phone = dialogInput(dialog, SIGNUP_PHONE_TEST_ID)?.value ?? "";
    if (phoneDigits(phone).length < 10) return false;
  }

  if (hasSmsOptIn() && !smsOptInNoSelected()) {
    return false;
  }

  if (hasSignupPrivacyPolicy() && !signupPrivacyPolicyChecked()) {
    return false;
  }

  // Privacy policy modal still open — not ready to continue.
  if (getPrivacyPolicyDialog()) return false;

  return true;
}

export function getSignupContinueButton(): HTMLButtonElement | null {
  const dialog = getSignupDialog();
  if (!dialog) return null;

  const byTestId = dialog.querySelector<HTMLButtonElement>(
    '[data-testid="createAccountNextButton-loadingbutton"]'
  );
  if (byTestId) return byTestId;

  return (
    Array.from(dialog.querySelectorAll<HTMLButtonElement>("button")).find((btn) =>
      /continue to application/i.test((btn.textContent ?? "").replace(/\s+/g, " ").trim())
    ) ?? null
  );
}

export function clickSignupContinue(): boolean {
  const btn = getSignupContinueButton();
  if (!btn || btn.disabled) return false;
  btn.click();
  return true;
}

// --- quick apply dialog -----------------------------------------------------

function quickApplySmsOptInRadios(dialog: Element): HTMLInputElement[] {
  return Array.from(
    dialog.querySelectorAll<HTMLInputElement>(`input[name="${SMS_OPT_IN_NAME}"]`)
  );
}

function quickApplySmsOptInNoSelected(dialog: Element): boolean {
  const noWrap = dialog.querySelector<HTMLElement>('[data-testid="N-radio"]');
  if (noWrap?.classList.contains("ui-radio-checked")) return true;

  const noInput = dialog.querySelector<HTMLInputElement>(
    `input[name="${SMS_OPT_IN_NAME}"][value="N"]`
  );
  if (noInput?.checked) return true;

  const icon = noWrap?.querySelector('[data-testid="uiLibRadioIconcheckedNoColorPassed"]');
  return icon != null;
}

function selectQuickApplySmsOptInNo(dialog: Element): boolean {
  if (quickApplySmsOptInRadios(dialog).length === 0) return true;

  const noInput = dialog.querySelector<HTMLInputElement>(
    `input[name="${SMS_OPT_IN_NAME}"][value="N"]`
  );
  if (noInput && !noInput.checked) {
    selectRadioInput(noInput);
  }
  return quickApplySmsOptInNoSelected(dialog);
}

/** File input inside Quick Apply `#resume` upload cloud. */
export function quickApplyResumeFileInput(): HTMLInputElement | null {
  const dialog = getQuickApplyDialog();
  if (!dialog) return null;
  const root = dialog.querySelector("#resume");
  return root?.querySelector<HTMLInputElement>('input[type="file"]') ?? null;
}

/** True when Quick Apply replaced the upload cloud with a filename + size. */
export function quickApplyResumeUploaded(): boolean {
  const dialog = getQuickApplyDialog();
  if (!dialog) return false;

  const input = quickApplyResumeFileInput();
  if (input && fileInputHasFile(input)) return true;

  // After upload Paycom removes `#resume` and shows truncated filename + "X.XX KB" + close.
  const label = Array.from(
    dialog.querySelectorAll<HTMLParagraphElement>('p[data-testid="typography"]')
  ).find((p) => /^resume\/?cv\b/i.test((p.textContent ?? "").replace(/\s+/g, " ").trim()));
  if (!label) return false;

  const section =
    label.closest<HTMLElement>("div.css-5a481k") ??
    label.parentElement?.parentElement?.parentElement ??
    null;
  if (!section) return false;
  if (section.querySelector("#resume")) return fileInputHasFile(quickApplyResumeFileInput());
  if (section.querySelector('[data-testid="close-icon"]')) return true;
  return /\b\d+(?:\.\d+)?\s*KB\b/i.test(section.textContent ?? "");
}

export function attachQuickApplyResume(dataBase64: string, filename: string): boolean {
  if (quickApplyResumeUploaded()) return true;

  const input = quickApplyResumeFileInput();
  if (!input) return false;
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

export function fillQuickApplyForm(profile: BotProfileDetail): void {
  const dialog = getQuickApplyDialog();
  if (!dialog) return;

  const firstName = profile.firstName?.trim() ?? "";
  const lastName = profile.lastName?.trim() ?? "";
  const email = profile.email?.trim() ?? "";
  const phone = formatSignupPhone(profile.phone ?? "");

  if (firstName) fillDialogInput(dialog, "firstName", firstName);
  if (lastName) fillDialogInput(dialog, "lastName", lastName);
  if (email) {
    fillDialogInput(dialog, "email", email);
    fillDialogInput(dialog, "confirmEmail", email);
  }
  if (dialogInput(dialog, SIGNUP_PHONE_TEST_ID) && phone) {
    fillDialogInput(dialog, SIGNUP_PHONE_TEST_ID, phone);
  }
  if (email) {
    fillDialogInput(dialog, "confirmEmail", email);
  }
  if (quickApplySmsOptInRadios(dialog).length > 0) {
    selectQuickApplySmsOptInNo(dialog);
  }
}

function requiredDialogInputFilled(dialog: Element, testId: string): boolean {
  const input = dialogInput(dialog, testId);
  if (!input || input.disabled) return true;
  return input.value.trim().length > 0;
}

export function quickApplyFormValid(): boolean {
  const dialog = getQuickApplyDialog();
  if (!dialog) return false;

  // Guest Quick Apply has name/email fields; logged-in variants may only show contact text.
  for (const testId of ["firstName", "lastName", "email", "confirmEmail"] as const) {
    if (!requiredDialogInputFilled(dialog, testId)) return false;
  }

  const email = dialogInput(dialog, "email")?.value.trim() ?? "";
  const confirm = dialogInput(dialog, "confirmEmail")?.value.trim() ?? "";
  if (email && confirm && email.toLowerCase() !== confirm.toLowerCase()) {
    return false;
  }

  const phoneInput =
    dialogInput(dialog, SIGNUP_PHONE_TEST_ID) ??
    dialog.querySelector<HTMLInputElement>(
      'input[id="candidate-primary-phone-field"], input[data-testid*="candidate-primary-phone-field"]'
    );
  if (phoneInput && !phoneInput.disabled) {
    if (phoneDigits(phoneInput.value).length < 10) return false;
  }

  if (quickApplySmsOptInRadios(dialog).length > 0 && !quickApplySmsOptInNoSelected(dialog)) {
    return false;
  }

  if (!quickApplyResumeUploaded()) return false;

  return true;
}

export function getQuickApplySubmitButton(): HTMLButtonElement | null {
  const dialog = getQuickApplyDialog();
  if (!dialog) return null;
  const byTestId = dialog.querySelector<HTMLButtonElement>(
    '[data-testid="submitApplication-loadingbutton"]'
  );
  if (byTestId) return byTestId;
  return (
    Array.from(dialog.querySelectorAll<HTMLButtonElement>("button")).find(
      (btn) => /^submit$/i.test(buttonLabel(btn))
    ) ?? null
  );
}

export function clickQuickApplySubmit(): boolean {
  const btn = getQuickApplySubmitButton();
  if (!btn || btn.disabled) return false;
  btn.click();
  return true;
}

export function getQuickApplyCloseButton(): HTMLButtonElement | null {
  const dialog = getQuickApplyDialog();
  if (!dialog) return null;
  const layout = dialog.querySelector('[data-testid="BottomButtonLayout"]') ?? dialog;
  return (
    Array.from(layout.querySelectorAll<HTMLButtonElement>("button")).find(
      (btn) => /^close$/i.test(buttonLabel(btn))
    ) ?? null
  );
}

export function clickQuickApplyClose(): boolean {
  const btn = getQuickApplyCloseButton();
  if (!btn || btn.disabled) return false;
  btn.click();
  return true;
}

export function clickQuickApplySignInLink(): boolean {
  const dialog = getQuickApplyDialog();
  const link = dialog?.querySelector<HTMLElement>(
    '[data-testid="signInClickableTextClickableText"]'
  );
  if (!link) return false;
  link.click();
  return true;
}

// --- sign-in dialog ---------------------------------------------------------

function dialogErrorText(dialog: Element | null): string {
  if (!dialog) return "";
  const notice = dialog.querySelector<HTMLElement>(
    '[data-testid="Notice container for error notice"], [role="alert"]'
  );
  return notice?.textContent ?? "";
}

/** Sign-in failed — wrong password or unknown account. */
export function hasSignInCredentialsError(): boolean {
  const text = dialogErrorText(getSignInDialog());
  return (
    /email or password is incorrect/i.test(text) ||
    /password is incorrect/i.test(text) ||
    /account does not exist/i.test(text)
  );
}

export function clickForgotPasswordLink(): boolean {
  const dialog = getSignInDialog();
  const link = dialog?.querySelector<HTMLElement>(
    '[data-testid="forgotYourPasswordClickableTextClickableText"]'
  );
  if (!link) return false;
  link.click();
  return true;
}

export function fillSignInForm(profile: BotProfileDetail, password: string): void {
  const dialog = getSignInDialog();
  const email = profile.email?.trim() ?? "";
  if (email) fillDialogInput(dialog, "email", email);
  if (password) fillDialogInput(dialog, "password", password);
}

export function signInFormValid(): boolean {
  const dialog = getSignInDialog();
  return dialogInputHasValue(dialog, "email") && dialogInputHasValue(dialog, "password");
}

export function getSignInSubmitButton(): HTMLButtonElement | null {
  const dialog = getSignInDialog();
  if (!dialog) return null;

  const byTestId = dialog.querySelector<HTMLButtonElement>(
    '[data-testid="signInSubmitButton-loadingbutton"]'
  );
  if (byTestId) return byTestId;

  return (
    Array.from(dialog.querySelectorAll<HTMLButtonElement>("button")).find((btn) =>
      /^continue$/i.test((btn.textContent ?? "").replace(/\s+/g, " ").trim())
    ) ?? null
  );
}

export function clickSignInSubmit(): boolean {
  const btn = getSignInSubmitButton();
  if (!btn || btn.disabled) return false;
  btn.click();
  return true;
}

/**
 * Closed / removed posting — Paycom shows "We Couldn't Find This Job" or a
 * "Job Posting Closed" dialog ("no longer taking applications").
 */
export function isClosedPage(): boolean {
  const status = document.querySelector('[role="status"]');
  if (status && /we couldn'?t find this job/i.test(status.textContent ?? "")) {
    return true;
  }

  if (
    authDialogs().some((dialog) => {
      const title = dialogTitle(dialog);
      if (/^job posting closed$/i.test(title)) return true;
      const text = (dialog.textContent ?? "").replace(/\s+/g, " ");
      return (
        /this job posting has been closed/i.test(text) ||
        /no longer taking applications/i.test(text)
      );
    })
  ) {
    return true;
  }

  const text = bodyText();
  return (
    /we couldn'?t find this job/i.test(text) ||
    /no longer accepting applications/i.test(text) ||
    /no longer taking applications/i.test(text) ||
    /job posting closed/i.test(text) ||
    /this job posting has been closed/i.test(text) ||
    /this (job|posting|position) (is |has been )?(closed|no longer available)/i.test(text) ||
    /job (not found|no longer available)/i.test(text) ||
    /position has been filled/i.test(text)
  );
}

// --- candidate portal home --------------------------------------------------

/** Candidate Portal Home — My Applications list. */
export function isCandidateHomePage(): boolean {
  if (
    document.querySelector('[data-testid="my-applications-tab"]') != null &&
    /candidate portal home/i.test(bodyText())
  ) {
    return true;
  }
  return (
    document.querySelector("#application-container") != null &&
    getFirstIncompleteCompleteApplicationButton() != null
  );
}

/** First Incomplete application card's "Complete Application" button. */
export function getFirstIncompleteCompleteApplicationButton(): HTMLButtonElement | null {
  const container = document.querySelector("#application-container") ?? document;

  const incompleteTags = Array.from(
    container.querySelectorAll<HTMLElement>('[data-testid="Incomplete-tag"]')
  );
  for (const tag of incompleteTags) {
    const card =
      tag.closest<HTMLElement>(".uiLibBasicCard") ??
      tag.closest<HTMLElement>("#application-container > div > div");
    const scope = card ?? container;
    const btn = Array.from(scope.querySelectorAll<HTMLButtonElement>("button")).find((el) =>
      /^complete application$/i.test(buttonLabel(el))
    );
    if (btn && !btn.disabled) return btn;
  }

  return (
    Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find(
      (el) => /^complete application$/i.test(buttonLabel(el)) && !el.disabled
    ) ?? null
  );
}

export function hasIncompleteCompleteApplicationButton(): boolean {
  return getFirstIncompleteCompleteApplicationButton() != null;
}

export function clickFirstIncompleteCompleteApplication(): boolean {
  const btn = getFirstIncompleteCompleteApplicationButton();
  if (!btn) return false;
  btn.click();
  return true;
}

// --- prerequisite ("Let's Get Started!") ------------------------------------

export function questionFieldRoots(): HTMLElement[] {
  return Array.from(
    document.querySelectorAll<HTMLElement>('[id^="questions-"][id$="-field"]')
  );
}

function questionLabelEl(fieldRoot: Element): HTMLElement | null {
  let el: Element | null = fieldRoot;
  for (let i = 0; i < 6 && el; i++) {
    const prev = el.previousElementSibling;
    if (prev) {
      const p = prev.querySelector<HTMLElement>('p[data-testid="typography"]');
      if (p) return p;
    }
    el = el.parentElement;
  }
  return null;
}

export function cleanQuestionLabel(text: string): string {
  return text
    .replace(/^\d+\s*[*∗]?\s*\.\s*/i, "")
    .replace(/[*∗]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function questionLabel(fieldRoot: Element): string {
  return cleanQuestionLabel(questionLabelEl(fieldRoot)?.textContent ?? "");
}

export function isQuestionRequired(fieldRoot: Element): boolean {
  const labelEl = questionLabelEl(fieldRoot);
  if (!labelEl) return true;
  return /[*∗]/.test(labelEl.textContent ?? "");
}

export function questionRadioOptions(fieldRoot: Element): string[] {
  return Array.from(fieldRoot.querySelectorAll<HTMLInputElement>('input[type="radio"]'))
    .map((input) => {
      const fromValue = (input.value ?? "").trim();
      if (fromValue) return fromValue;
      return cleanQuestionLabel(input.closest("label")?.textContent ?? "");
    })
    .filter(Boolean);
}

export function questionHasValue(fieldRoot: Element): boolean {
  return Array.from(fieldRoot.querySelectorAll<HTMLInputElement>('input[type="radio"]')).some(
    (input) => input.checked
  );
}

export function fillQuestionRadio(fieldRoot: Element, value: string): boolean {
  const wanted = normalizeChoice(value);
  if (!wanted) return questionHasValue(fieldRoot);

  const selected = Array.from(
    fieldRoot.querySelectorAll<HTMLInputElement>('input[type="radio"]')
  ).find((input) => input.checked);
  if (selected && normalizeChoice(selected.value) === wanted) return true;

  return selectRadioInContainer(fieldRoot, value);
}
export function findQuestionFieldById(id: string): HTMLElement | null {
  return document.getElementById(id);
}

/** Minimum-requirements step ("Let's Get Started!") before the full application. */
export function isPrerequisitePage(): boolean {
  if (
    hasSignupDialog() ||
    hasSignInDialog() ||
    hasForgotPasswordDialog() ||
    hasEmailSentDialog()
  ) {
    return false;
  }

  // Full application form is a different scene.
  if (document.getElementById("personal-information-section") != null) return false;
  if (document.getElementById("authorization-section") != null) return false;

  const text = bodyText();
  if (
    /let'?s get started!?/i.test(text) &&
    /minimum requirements/i.test(text)
  ) {
    return true;
  }

  return questionFieldRoots().length > 0 && getPrerequisiteNextButton() != null;
}

export function getPrerequisiteNextButton(): HTMLButtonElement | null {
  const layout = document.querySelector('[data-testid="BottomButtonLayout"]');
  const scope = layout ?? document;
  const buttons = Array.from(
    scope.querySelectorAll<HTMLButtonElement>(
      'button[data-testid="undefined-loadingbutton"], button[data-testid$="-loadingbutton"]'
    )
  );
  return (
    buttons.find((btn) => /^next$/i.test((btn.textContent ?? "").replace(/\s+/g, " ").trim())) ??
    null
  );
}

export function clickPrerequisiteNext(): boolean {
  const btn = getPrerequisiteNextButton();
  if (!btn || btn.disabled) return false;
  btn.click();
  return true;
}

// --- Application form (Personal Information … Authorization) ---

/** "Start Application" chooser: Autofill with Resume/CV vs Apply Manually. */
export function getStartApplicationDialog(): HTMLElement | null {
  return (
    Array.from(document.querySelectorAll<HTMLElement>('div[role="dialog"]')).find((dialog) => {
      const title = dialog.querySelector("h2")?.textContent ?? "";
      if (/^start application$/i.test(title.replace(/\s+/g, " ").trim())) return true;
      return Array.from(dialog.querySelectorAll("button")).some((btn) =>
        /^apply manually$/i.test(buttonLabel(btn))
      );
    }) ?? null
  );
}

export function hasStartApplicationDialog(): boolean {
  return getStartApplicationDialog() != null;
}

export function clickApplyManually(): boolean {
  const dialog = getStartApplicationDialog();
  if (!dialog) return false;
  const btn = Array.from(dialog.querySelectorAll<HTMLButtonElement>("button")).find((el) =>
    /^apply manually$/i.test(buttonLabel(el))
  );
  if (!btn || btn.disabled) return false;
  btn.click();
  return true;
}

/**
 * After upload Paycom shows a file card, then often a "New Resume/CV Uploaded"
 * dialog. Dismiss that dialog separately; resume itself is complete when the card is present.
 */

/** After resume upload: offer to autofill from CV vs attach only. */
export function getNewResumeUploadedDialog(): HTMLElement | null {
  return (
    Array.from(document.querySelectorAll<HTMLElement>('div[role="dialog"]')).find((dialog) => {
      const title = dialog.querySelector("h2")?.textContent ?? "";
      if (/^new resume\/cv uploaded$/i.test(title.replace(/\s+/g, " ").trim())) return true;
      return Array.from(dialog.querySelectorAll("button")).some((btn) =>
        /only attach the new resume/i.test(buttonLabel(btn))
      );
    }) ?? null
  );
}

export function hasNewResumeUploadedDialog(): boolean {
  return getNewResumeUploadedDialog() != null;
}

/** Prefer attach-only — we fill the form ourselves. */
export function clickAttachResumeOnly(): boolean {
  const dialog = getNewResumeUploadedDialog();
  if (!dialog) return false;
  const btn = Array.from(dialog.querySelectorAll<HTMLButtonElement>("button")).find((el) =>
    /only attach the new resume/i.test(buttonLabel(el))
  );
  if (!btn || btn.disabled) return false;
  btn.click();
  return true;
}

/** Post-submit confirmation ("Application Submitted!" / "Thank You!"). */
export function isSuccessPage(): boolean {
  // Submit click → button shows a loading spinner; treat as success so we don't re-fill.
  if (isApplicationSubmitInProgress()) return true;

  const headings = Array.from(
    document.querySelectorAll<HTMLElement>('h1, h2, h3, [data-testid="typography"]')
  );
  if (
    headings.some((el) =>
      /application submitted!?/i.test((el.textContent ?? "").replace(/\s+/g, " ").trim())
    )
  ) {
    return true;
  }
  if (
    headings.some((el) =>
      /^thank you!?$/i.test((el.textContent ?? "").replace(/\s+/g, " ").trim())
    ) &&
    getApplicationSubmitButton() == null
  ) {
    return true;
  }

  const text = bodyText();
  return (
    /application submitted!?/i.test(text) &&
    /\bthank you!?\b/i.test(text) &&
    (document.getElementById("personal-information-section") == null ||
      getApplicationSubmitButton() == null)
  );
}

export function isApplicationPage(): boolean {
  if (isClosedPage()) return false;
  if (isSuccessPage()) return false;
  if (isPrerequisitePage()) return false;
  if (hasStartApplicationDialog()) return true;
  if (document.getElementById("personal-information-section") != null) return true;
  if (document.getElementById("authorization-section") != null) return true;
  return (
    document.querySelector('[data-testid="sideNavTitleText"]') != null &&
    getApplicationSubmitButton() != null
  );
}

export function getApplicationSubmitButton(): HTMLButtonElement | null {
  const isSubmitLabel = (btn: HTMLButtonElement) => /^submit$/i.test(buttonLabel(btn));
  const enabled = (btn: HTMLButtonElement) =>
    !btn.disabled && btn.getAttribute("aria-disabled") !== "true";

  // Sticky footer Submit sits beside "Save and Complete Later" (testid is often just "button").
  const saveLater = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find((btn) =>
    /save and complete later/i.test(buttonLabel(btn))
  );
  if (saveLater) {
    const row = saveLater.closest(".css-kii0lr") ?? saveLater.parentElement?.parentElement;
    const footerSubmit = row
      ? Array.from(row.querySelectorAll<HTMLButtonElement>("button")).find(
          (btn) => enabled(btn) && isSubmitLabel(btn)
        )
      : null;
    if (footerSubmit) return footerSubmit;
  }

  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).filter(
    enabled
  );
  const byLabel = buttons.find(isSubmitLabel);
  if (byLabel) return byLabel;

  // Fallback: loading-button testids used while the form is dirty / saving
  return (
    buttons.find((btn) => {
      const testId = btn.getAttribute("data-testid") ?? "";
      return (
        (testId === "undefined-loadingbutton" || testId.endsWith("-loadingbutton")) &&
        isSubmitLabel(btn)
      );
    }) ?? null
  );
}

function buttonHasLoadingIndicator(btn: Element): boolean {
  if (btn.querySelector('[role="progressbar"], svg[data-testid*="progress" i], svg[data-testid*="loading" i]')) {
    return true;
  }
  const wrap = btn.closest(
    '[class*="uiLoadingButton"], [class*="LoadingButton"], span.uiLoadingButton-error, span[class*="uiLoadingButton"]'
  );
  if (!wrap) return false;
  return (
    wrap.querySelector(
      '[role="progressbar"], svg[data-testid*="progress" i], svg[data-testid*="loading" i], .MuiCircularProgress-root'
    ) != null || /loading/i.test(wrap.className)
  );
}

/** True while footer Submit is disabled / showing a loading spinner after click. */
export function isApplicationSubmitInProgress(): boolean {
  const saveLater = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find((btn) =>
    /save and complete later/i.test(buttonLabel(btn))
  );
  const scope = saveLater
    ? (saveLater.closest(".css-kii0lr") ?? saveLater.parentElement?.parentElement ?? document)
    : document;

  for (const btn of Array.from(scope.querySelectorAll<HTMLButtonElement>("button"))) {
    if (/save and complete later/i.test(buttonLabel(btn))) continue;
    const label = buttonLabel(btn);
    const looksLikeSubmitSlot =
      /^submit$/i.test(label) ||
      label === "" ||
      (btn.getAttribute("data-testid") ?? "").endsWith("-loadingbutton") ||
      buttonHasLoadingIndicator(btn);
    if (!looksLikeSubmitSlot) continue;

    // Require a loading signal — a disabled "Submit" alone is often validation errors.
    if (buttonHasLoadingIndicator(btn) || btn.getAttribute("aria-busy") === "true") {
      return true;
    }
    // Spinner often replaces the label while the control stays disabled.
    if (
      label === "" &&
      (btn.disabled || btn.getAttribute("aria-disabled") === "true")
    ) {
      return true;
    }
  }

  // Quick Apply dialog Submit loading.
  const dialog = getQuickApplyDialog();
  if (dialog) {
    const submit =
      dialog.querySelector<HTMLButtonElement>('[data-testid="submitApplication-loadingbutton"]') ??
      Array.from(dialog.querySelectorAll<HTMLButtonElement>("button")).find((btn) =>
        /^submit$/i.test(buttonLabel(btn))
      );
    if (
      submit &&
      (buttonHasLoadingIndicator(submit) ||
        submit.getAttribute("aria-busy") === "true" ||
        (buttonLabel(submit) === "" &&
          (submit.disabled || submit.getAttribute("aria-disabled") === "true")))
    ) {
      return true;
    }
  }

  return false;
}

export function clickApplicationSubmit(): boolean {
  const btn = getApplicationSubmitButton();
  if (!btn || btn.disabled) return false;
  btn.click();
  return true;
}

export function fillInputByTestId(testId: string, value: string): boolean {
  if (!value.trim()) return false;
  const el =
    document.querySelector<HTMLInputElement>(`input[data-testid="${CSS.escape(testId)}"]`) ??
    document.querySelector<HTMLInputElement>(`input#${CSS.escape(testId)}`);
  if (!el || el.disabled) return false;
  if (el.value.trim() === value.trim() && !fieldShowsValidationError(el)) return true;

  el.focus();
  el.click();
  setNativeValue(el, "");
  setNativeValue(el, value.trim());
  el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  el.blur();
  return el.value.trim().length > 0;
}

export function fillTextareaByTestId(testId: string, value: string): boolean {
  if (!value.trim()) return false;
  const el =
    document.querySelector<HTMLTextAreaElement>(
      `textarea[data-testid="${CSS.escape(testId)}"]`
    ) ?? document.querySelector<HTMLTextAreaElement>(`textarea#${CSS.escape(testId)}`);
  if (!el || el.disabled) return false;
  if (el.value.trim() === value.trim() && !fieldShowsValidationError(el)) return true;

  el.focus();
  el.click();
  setNativeValue(el, "");
  setNativeValue(el, value.trim());
  el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  el.blur();
  return el.value.trim().length > 0;
}

/** Fill by element id (tax / reference fields that share data-testids). */
export function fillInputById(id: string, value: string): boolean {
  if (!value.trim()) return false;
  const el = document.getElementById(id);
  if (!(el instanceof HTMLInputElement) || el.disabled) return false;
  if (el.value.trim() === value.trim() && !fieldShowsValidationError(el)) return true;
  el.focus();
  el.click();
  setNativeValue(el, "");
  setNativeValue(el, value.trim());
  el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  el.blur();
  return el.value.trim().length > 0;
}

export function fillSelectByTestId(testId: string, preferred: string[]): boolean {
  const select =
    document.querySelector<HTMLSelectElement>(`select[data-testid="${CSS.escape(testId)}"]`) ??
    document.querySelector<HTMLSelectElement>(`select[id="${CSS.escape(testId)}"]`);
  if (!select || select.disabled) return false;

  const emptyValues = new Set(["", "0", "a", "NHNS"]);
  if (select.value && !emptyValues.has(select.value) && select.selectedIndex > 0) {
    return true;
  }

  const options = Array.from(select.options).filter((o) => !emptyValues.has(o.value));
  if (options.length === 0) return false;

  for (const pref of preferred) {
    const needle = pref.trim().toLowerCase();
    const match = options.find(
      (o) =>
        o.text.trim().toLowerCase().includes(needle) || o.value.toLowerCase() === needle
    );
    if (match) {
      setSelectValue(select, match.value);
      return true;
    }
  }

  const last = options[options.length - 1];
  if (!last) return false;
  setSelectValue(select, last.value);
  return true;
}

/** Match state by code (NY) or label (New York). Prefer personal-info id (tax section reuses the testid). */
export function fillStateSelect(value: string, selectId = "personal-information-state-field"): boolean {
  const select =
    document.querySelector<HTMLSelectElement>(`select#${CSS.escape(selectId)}`) ??
    document.querySelector<HTMLSelectElement>(
      'select[data-testid="State / Territory-select"]'
    );
  if (!select || !value.trim()) return false;
  if (select.value) return true;

  const needle = value.trim().toLowerCase();
  const options = Array.from(select.options).filter((o) => o.value);
  const match =
    options.find((o) => o.value.toLowerCase() === needle) ??
    options.find((o) => o.text.trim().toLowerCase() === needle) ??
    options.find((o) => o.text.trim().toLowerCase().includes(needle));
  if (!match) return false;
  setSelectValue(select, match.value);
  return true;
}

/** Paycom uiLib checkbox button for a given hidden input id. */
export function uiCheckboxButton(id: string): HTMLButtonElement | null {
  return (
    document.querySelector<HTMLButtonElement>(`#CheckboxOuterID-${CSS.escape(id)}`) ??
    document.querySelector<HTMLButtonElement>(
      `[data-testid="${CSS.escape(id)}-checkbox"] button[role="checkbox"]`
    )
  );
}

/** Prefer aria-checked — Paycom's hidden input can lag behind the visual state. */
export function uiCheckboxChecked(id: string): boolean {
  const btn = uiCheckboxButton(id);
  if (btn) return btn.getAttribute("aria-checked") === "true";
  const input = document.getElementById(id);
  return input instanceof HTMLInputElement && input.type === "checkbox" && input.checked;
}

/**
 * Toggle a Paycom uiLib checkbox. Click the label (not only the outer button) —
 * same pattern as SMS radios.
 */
export function ensureCheckboxById(id: string, checked: boolean): boolean {
  if (uiCheckboxChecked(id) === checked) return true;

  const btn = uiCheckboxButton(id);
  const label = document.querySelector<HTMLLabelElement>(`label[for="${CSS.escape(id)}"]`);
  const labelText = label?.querySelector<HTMLElement>(".uiLibCheckboxLabelContainer");
  const input = document.getElementById(id);

  btn?.scrollIntoView({ block: "center", inline: "nearest" });

  // Prefer label / label text — button-only clicks often do not toggle.
  (labelText ?? label)?.click();
  if (uiCheckboxChecked(id) === checked) return true;

  btn?.click();
  if (uiCheckboxChecked(id) === checked) return true;

  if (input instanceof HTMLInputElement) {
    input.click();
    if (uiCheckboxChecked(id) === checked) return true;

    // Last resort: set checked + events for React.
    if (input.checked !== checked) {
      input.checked = checked;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      input.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    }
  }

  return uiCheckboxChecked(id) === checked;
}

export function fillPrimaryPhone(phone: string): boolean {
  const el = document.querySelector<HTMLInputElement>(
    'input[data-testid="personal-information-primary-phone-number-fieldinternationalphonenumbers"], #personal-information-primary-phone-number-field'
  );
  if (!el || !phone.trim()) return false;
  if (el.value.replace(/\D/g, "").length >= 10) return true;
  setNativeValue(el, phone.trim());
  return el.value.replace(/\D/g, "").length >= 7;
}

export function resumeFileInput(): HTMLInputElement | null {
  const root = document.getElementById("personal-information-resume-field");
  return root?.querySelector<HTMLInputElement>('input[type="file"]') ?? null;
}

export function coverLetterFileInput(): HTMLInputElement | null {
  const root = document.getElementById("personal-information-cover-letter-field");
  const fromRoot = root?.querySelector<HTMLInputElement>('input[type="file"]');
  if (fromRoot) return fromRoot;

  // Fallback: Cover Letter section still showing the upload cloud
  const label = Array.from(
    document.querySelectorAll<HTMLParagraphElement>('p[data-testid="typography"]')
  ).find((p) => /^cover\s*letter\b/i.test((p.textContent ?? "").replace(/\s+/g, " ").trim()));
  const section =
    label?.closest<HTMLElement>('div[style*="min-height"]') ??
    label?.parentElement?.parentElement ??
    null;
  return section?.querySelector<HTMLInputElement>('input[type="file"]') ?? null;
}

/** Document Upload section root for a label like "Resume/CV" or "Cover Letter". */
function documentUploadSectionRoot(labelPattern: RegExp): HTMLElement | null {
  const label = Array.from(
    document.querySelectorAll<HTMLParagraphElement>('p[data-testid="typography"]')
  ).find((p) => labelPattern.test((p.textContent ?? "").replace(/\s+/g, " ").trim()));
  if (!label) return null;
  return (
    label.closest<HTMLElement>('div[style*="min-height"]') ??
    label.parentElement?.parentElement ??
    null
  );
}

/** Resume section root (label "Resume/CV" → following upload/card area). */
function resumeSectionRoot(): HTMLElement | null {
  return documentUploadSectionRoot(/^resume\/?cv\b/i);
}

/** Cover Letter section root (upload cloud or uploaded file card). */
function coverLetterSectionRoot(): HTMLElement | null {
  return documentUploadSectionRoot(/^cover\s*letter\b/i);
}

/** True when Cover Letter label shows a required asterisk. */
export function isCoverLetterRequired(): boolean {
  const section = coverLetterSectionRoot();
  const root = document.getElementById("personal-information-cover-letter-field");
  const scope = section ?? root;
  if (!scope) return false;

  const labels = Array.from(scope.querySelectorAll("p, label, span"));
  for (const el of labels) {
    const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
    if (!/^cover\s*letter/i.test(text)) continue;
    if (/[*∗]/.test(text)) return true;
    if (el.querySelector('[style*="211, 47, 47"], [style*="rgb(211"]')) return true;
  }

  if (root?.querySelector("[required], [aria-required='true']")) return true;
  if (root?.querySelector(".uiLibFileUploadCloudHeader [class*='error'], .requiredMessage")) {
    const nearby = (scope.textContent ?? "").slice(0, 200);
    if (/cover\s*letter/i.test(nearby) && /[*∗]/.test(nearby)) return true;
  }

  return false;
}

function fileInputHasFile(input: HTMLInputElement | null): boolean {
  if (!input) return false;
  if ((input.files?.length ?? 0) > 0) return true;
  const cloud = input.closest(".ats-file-upload-cloud");
  if (!cloud) return false;
  if (/remove|delete|replace/i.test(cloud.textContent ?? "")) return true;
  if (/\.(pdf|doc|docx|txt|ppt|pptx)\b/i.test(cloud.textContent ?? "")) return true;
  return false;
}

/**
 * Resume upload is complete when Paycom shows the Document Upload file card
 * (`data-test-handle="file-upload-card-container"`, `a[id^="resume_"]`, resume.pdf preview).
 */
export function resumeFilePresent(): boolean {
  if (document.querySelector('a[id^="resume_"]')) return true;

  const section = resumeSectionRoot();
  if (section) {
    if (section.querySelector('[data-test-handle="file-upload-card-container"]')) return true;
    if (section.querySelector('a[id^="resume_"]')) return true;
    if (section.querySelector('img[alt*="resume" i]')) return true;
    if (
      /\bresume\.pdf\b/i.test(section.textContent ?? "") &&
      !section.querySelector('input[type="file"]')
    ) {
      return true;
    }
  }

  return fileInputHasFile(resumeFileInput());
}

export function resumeUploadComplete(): boolean {
  return resumeFilePresent();
}

/**
 * Cover letter upload is complete when Paycom replaces the upload cloud with a file card
 * (`a[id^="coverLetter_"]`, `data-test-handle="file-upload-card-container"`, cover-letter.pdf).
 */
export function coverLetterFilePresent(): boolean {
  if (document.querySelector('a[id^="coverLetter_"]')) return true;

  const section = coverLetterSectionRoot();
  if (section) {
    if (section.querySelector('[data-test-handle="file-upload-card-container"]')) return true;
    if (section.querySelector('a[id^="coverLetter_"]')) return true;
    if (section.querySelector('img[alt*="cover" i]')) return true;
    if (
      /\bcover-letter\.pdf\b/i.test(section.textContent ?? "") &&
      !section.querySelector('input[type="file"]')
    ) {
      return true;
    }
  }

  return fileInputHasFile(coverLetterFileInput());
}

export function coverLetterUploadComplete(): boolean {
  return coverLetterFilePresent();
}

/** True when a tax credit control is marked required (asterisk / required attr). */
export function taxCreditControlIsRequired(id: string): boolean {
  const el = document.getElementById(id);
  if (!el) return false;

  if (
    (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) &&
    el.required
  ) {
    return true;
  }
  if (el.querySelector("[required], [aria-required='true']")) return true;
  if (el.closest(".ui-input-required, [class*='ui-input-required']")) return true;

  const scope =
    el.closest<HTMLElement>('div[style*="min-height"]') ??
    el.closest<HTMLElement>("[id$='-field']") ??
    el.parentElement;
  if (!scope) return false;

  const labels = Array.from(scope.querySelectorAll("p, label, span, legend"));
  for (const lab of labels) {
    const text = (lab.textContent ?? "").replace(/\s+/g, " ").trim();
    if (!text || text.length > 400) continue;
    if (/[*∗]/.test(text)) return true;
    if (lab.querySelector('[style*="211, 47, 47"], [style*="rgb(211"]')) return true;
  }

  // Radio group: question text is usually a preceding sibling
  let node: Element | null = el;
  for (let i = 0; i < 6 && node; i++) {
    const prev = node.previousElementSibling;
    if (prev) {
      const text = (prev.textContent ?? "").replace(/\s+/g, " ").trim();
      if (text && text.length < 500 && /[*∗]/.test(text)) return true;
    }
    node = node.parentElement;
  }

  return false;
}

export function attachResumeFile(dataBase64: string, filename: string): boolean {
  if (resumeUploadComplete()) return true;

  const input = resumeFileInput();
  if (!input) return false;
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

export function attachCoverLetterFile(dataBase64: string, filename: string): boolean {
  if (coverLetterUploadComplete()) return true;
  const input = coverLetterFileInput();
  if (!input) return false;
  try {
    const bytes = Uint8Array.from(atob(dataBase64), (c) => c.charCodeAt(0));
    const file = new File([bytes], filename || "cover-letter.pdf", { type: "application/pdf" });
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

function optOutCheckboxIds(prefix: string): string[] {
  return Array.from(
    document.querySelectorAll<HTMLInputElement>(`input[id^="${prefix}"]`)
  ).map((input) => input.id);
}

function ensureAllOptOut(prefix: string): boolean {
  const ids = optOutCheckboxIds(prefix);
  if (ids.length === 0) return true;
  let ok = true;
  for (const id of ids) {
    if (!ensureCheckboxById(id, true)) ok = false;
  }
  return ok;
}

function allOptOutChecked(prefix: string): boolean {
  const ids = optOutCheckboxIds(prefix);
  if (ids.length === 0) return true;
  return ids.every((id) => uiCheckboxChecked(id));
}

/** True when every Education entry is opted out ("I do not have an entry"). */
export function educationOptOutChecked(): boolean {
  return allOptOutChecked("education-has-opted-out-checkbox-");
}

/** True when every Employment entry is opted out ("I do not have an entry"). */
export function employmentOptOutChecked(): boolean {
  return allOptOutChecked("employment-has-opted-out-checkbox-");
}

/** Opt out every Education entry ("I do not have an entry"). */
export function ensureEducationOptOut(): boolean {
  return ensureAllOptOut("education-has-opted-out-checkbox-");
}

/** Opt out every Employment / Employer entry ("I do not have an entry"). */
export function ensureEmploymentOptOut(): boolean {
  return ensureAllOptOut("employment-has-opted-out-checkbox-");
}

/** Opt out every Professional Reference entry ("I do not have an entry"). */
export function ensureReferencesOptOut(): boolean {
  return ensureAllOptOut("reference-has-opted-out-checkbox-");
}

export function referencesOptOutComplete(): boolean {
  return allOptOutChecked("reference-has-opted-out-checkbox-");
}

export function middleNameOptOutChecked(): boolean {
  return uiCheckboxChecked("i-do-not-have-a-middle-name");
}

export function ensureNoMiddleName(): boolean {
  return ensureCheckboxById("i-do-not-have-a-middle-name", true);
}

export function signatureFilled(rootId = "authorization-signature-image-field"): boolean {
  const root = document.getElementById(rootId);
  if (!root) return false;

  // After commit, Paycom replaces the pad with a submitted PNG + "New Signature".
  if (
    root.querySelector(
      'img[alt*="Submitted Signature" i], img[alt*="Signature" i][src^="data:image"]'
    )
  ) {
    return true;
  }
  if (
    Array.from(root.querySelectorAll("button")).some((b) =>
      /^new signature$/i.test((b.textContent ?? "").replace(/\s+/g, " ").trim())
    )
  ) {
    return true;
  }

  const input = root.querySelector<HTMLInputElement>(
    'input:not([type="hidden"]):not([type="checkbox"])'
  );
  if ((input?.value ?? "").trim().length > 0) return true;
  return (root.querySelector("svg text")?.textContent ?? "").trim().length > 0;
}

export function fillTypedSignature(
  fullName: string,
  rootId = "authorization-signature-image-field"
): boolean {
  if (!fullName.trim()) return false;
  const root = document.getElementById(rootId);
  if (!root) return false;
  if (signatureFilled(rootId)) return true;

  root.scrollIntoView({ block: "center", inline: "nearest" });

  const typeBtn = Array.from(root.querySelectorAll("button")).find((b) =>
    /^type$/i.test((b.textContent ?? "").replace(/\s+/g, " ").trim())
  );
  typeBtn?.click();

  const placeholder = Array.from(root.querySelectorAll("h1")).find((h) =>
    /click here to type/i.test(h.textContent ?? "")
  );
  placeholder?.click();

  const input = root.querySelector<HTMLInputElement>(
    'input:not([type="hidden"]):not([type="checkbox"])'
  );
  if (!input) return false;

  input.focus();
  input.click();
  setNativeValue(input, fullName.trim());
  input.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "a" }));
  input.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: "a" }));
  input.dispatchEvent(new Event("blur", { bubbles: true }));

  // React signature pad often mirrors typed text into the SVG <text>.
  const svgText = root.querySelector("svg text");
  if (svgText && !(svgText.textContent ?? "").trim()) {
    svgText.textContent = fullName.trim();
  }

  return signatureFilled(rootId) || input.value.trim().length > 0;
}

/** Tax Credit Questionnaire section present and opted in (or opt-in checkbox missing). */
export function taxCreditSectionPresent(): boolean {
  return document.getElementById("taxCredit-section") != null;
}

export function taxCreditOptedIn(): boolean {
  const id = "tax-credit-opt-in-questionnaire";
  if (!document.getElementById(id) && !document.getElementById(`CheckboxOuterID-${id}`)) {
    return taxCreditSectionPresent();
  }
  return uiCheckboxChecked(id);
}

export function ensureTaxCreditOptIn(): boolean {
  if (!taxCreditSectionPresent()) return true;
  return ensureCheckboxById("tax-credit-opt-in-questionnaire", true);
}

export async function fillTaxCreditDate(
  rootId: string,
  month: string,
  day: string,
  year: string
): Promise<boolean> {
  const root = document.getElementById(rootId);
  if (!root) return false;
  if (dateQuestionHasValue(root)) return true;
  return fillDateQuestion(root, `${month}/${day}/${year}`);
}

export function taxCreditSignatureFilled(): boolean {
  return signatureFilled("tax-credit-questionnaire-signature-image-field");
}

export function fillTaxCreditSignature(fullName: string): boolean {
  return fillTypedSignature(fullName, "tax-credit-questionnaire-signature-image-field");
}

export function authorizationAcknowledgeChecked(): boolean {
  return uiCheckboxChecked("authorization-acknowledge-disclosure-field");
}

export function ensureAuthorizationAcknowledge(): boolean {
  return ensureCheckboxById("authorization-acknowledge-disclosure-field", true);
}

/** Application-page custom questions (`questions-*-field`), including text/number. */
export function applicationQuestionRoots(): HTMLElement[] {
  const byId = Array.from(
    document.querySelectorAll<HTMLElement>('[id^="questions-"][id$="-field"]')
  ).filter((el) => /^questions-\d+-field$/.test(el.id) || /^questions-.+-field$/.test(el.id));

  // Non-native selects put id on a hidden placeholder — also pick up the visible control.
  const byTestId = Array.from(
    document.querySelectorAll<HTMLElement>(
      '.uiLibNonNativeSelect[data-testid^="questions-"][data-testid$="-field"], [aria-label="Dropdown Question"]'
    )
  );

  const seen = new Set<string>();
  const roots: HTMLElement[] = [];
  for (const el of [...byId, ...byTestId]) {
    const resolved = resolveApplicationQuestionRoot(el);
    const key =
      resolved.id ||
      resolved.getAttribute("data-testid") ||
      el.id ||
      el.getAttribute("data-testid") ||
      "";
    if (!key || seen.has(key)) continue;
    seen.add(key);
    roots.push(resolved);
  }
  return roots;
}

/**
 * Paycom NonNativeSelect stores `id="questions-N-field"` on a hidden placeholder.
 * Prefer the visible `.uiLibNonNativeSelect` control.
 */
export function resolveApplicationQuestionRoot(el: HTMLElement): HTMLElement {
  const testId = el.id || el.getAttribute("data-testid") || "";
  if (testId && /^questions-.+-field$/.test(testId)) {
    const byTestId = document.querySelector<HTMLElement>(
      `.uiLibNonNativeSelect[data-testid="${CSS.escape(testId)}"]`
    );
    if (byTestId) return byTestId;
  }

  const nonNative =
    el.closest<HTMLElement>(".uiLibNonNativeSelect") ??
    el.querySelector<HTMLElement>(".uiLibNonNativeSelect");
  if (nonNative) return nonNative;

  const dropdownHost = el.closest<HTMLElement>('[aria-label="Dropdown Question"]');
  if (dropdownHost) {
    const inner = dropdownHost.querySelector<HTMLElement>(".uiLibNonNativeSelect");
    if (inner) return inner;
  }

  return el;
}

export function isNonNativeSelectQuestion(root: HTMLElement): boolean {
  const el = resolveApplicationQuestionRoot(root);
  if (el.classList.contains("uiLibNonNativeSelect")) return true;
  if (el.querySelector(".uiLibNonNativeSelect")) return true;
  if (/dropdown question/i.test(el.getAttribute("aria-label") ?? "")) return true;
  return (
    el.querySelector('input[role="button"][aria-haspopup="listbox"], input[aria-haspopup="listbox"]') !=
    null
  );
}

function nonNativeSelectFieldId(root: HTMLElement): string {
  const el = resolveApplicationQuestionRoot(root);
  return (
    el.getAttribute("data-testid") ||
    el.id ||
    el.querySelector<HTMLElement>('[id^="questions-"][id$="-field"]')?.id ||
    ""
  );
}

function nonNativeSelectTrigger(root: HTMLElement): HTMLInputElement | null {
  const el = resolveApplicationQuestionRoot(root);
  const fieldId = nonNativeSelectFieldId(el);
  return (
    (fieldId
      ? el.querySelector<HTMLInputElement>(`#${CSS.escape(fieldId)}-input`) ??
        document.querySelector<HTMLInputElement>(`#${CSS.escape(fieldId)}-input`) ??
        el.querySelector<HTMLInputElement>(
          `input[data-testid="${CSS.escape(fieldId)}-input"]`
        )
      : null) ??
    el.querySelector<HTMLInputElement>(
      'input[role="button"][aria-haspopup="listbox"], input[aria-haspopup="listbox"]'
    )
  );
}

function nonNativeSelectListbox(trigger: HTMLInputElement): HTMLElement | null {
  const controls = trigger.getAttribute("aria-controls");
  if (controls) {
    const byId = document.getElementById(controls);
    if (byId) return byId;
  }
  return (
    document.querySelector<HTMLElement>(
      '.uiLibBasicCard[data-popper-placement] [role="listbox"], [role="listbox"][id$="-dropdown"]'
    ) ?? null
  );
}

function readNonNativeSelectOptions(listbox: Element | null): string[] {
  if (!listbox) return [];
  return Array.from(listbox.querySelectorAll<HTMLElement>('[role="option"]'))
    .map((opt) => (opt.getAttribute("aria-label") ?? opt.textContent ?? "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

export async function scrapeNonNativeSelectOptions(root: HTMLElement): Promise<string[]> {
  const el = resolveApplicationQuestionRoot(root);
  const trigger = nonNativeSelectTrigger(el);
  if (!trigger) return [];

  const wasOpen = trigger.getAttribute("aria-expanded") === "true";
  if (!wasOpen) {
    trigger.scrollIntoView({ block: "center", inline: "nearest" });
    trigger.click();
    await sleep(200);
  }

  const options = readNonNativeSelectOptions(nonNativeSelectListbox(trigger));

  if (!wasOpen && trigger.getAttribute("aria-expanded") === "true") {
    trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await sleep(40);
    if (trigger.getAttribute("aria-expanded") === "true") trigger.click();
  }

  return options;
}

export function nonNativeSelectHasValue(root: HTMLElement): boolean {
  const el = resolveApplicationQuestionRoot(root);
  const trigger = nonNativeSelectTrigger(el);
  if (!trigger) return false;
  if (fieldShowsValidationError(trigger)) return false;
  return trigger.value.trim().length > 0;
}

export async function fillNonNativeSelectQuestion(
  root: HTMLElement,
  value: string
): Promise<boolean> {
  const wanted = normalizeChoice(value);
  if (!wanted) return false;

  const el = resolveApplicationQuestionRoot(root);
  const trigger = nonNativeSelectTrigger(el);
  if (!trigger) return false;

  if (
    trigger.value.trim() &&
    !fieldShowsValidationError(trigger) &&
    (normalizeChoice(trigger.value) === wanted ||
      normalizeChoice(trigger.value).includes(wanted) ||
      wanted.includes(normalizeChoice(trigger.value)))
  ) {
    return true;
  }

  trigger.scrollIntoView({ block: "center", inline: "nearest" });
  if (trigger.getAttribute("aria-expanded") !== "true") {
    trigger.click();
    await sleep(200);
  }

  const listbox = nonNativeSelectListbox(trigger);
  const optionEls = Array.from(
    (listbox ?? document).querySelectorAll<HTMLElement>('[role="option"]')
  ).filter((opt) =>
    (opt.getAttribute("aria-label") ?? opt.textContent ?? "").replace(/\s+/g, " ").trim()
  );

  const match =
    optionEls.find((opt) => normalizeChoice(opt.getAttribute("aria-label") ?? "") === wanted) ??
    optionEls.find((opt) => normalizeChoice(opt.textContent ?? "") === wanted) ??
    optionEls.find((opt) => {
      const label = normalizeChoice(
        opt.getAttribute("aria-label") ?? opt.textContent ?? ""
      );
      return label.includes(wanted) || wanted.includes(label);
    });

  if (!match) {
    if (trigger.getAttribute("aria-expanded") === "true") {
      trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    }
    return false;
  }

  match.click();
  await sleep(150);

  return (
    nonNativeSelectHasValue(el) ||
    normalizeChoice(trigger.value) === wanted ||
    match.getAttribute("aria-selected") === "true"
  );
}

export function applicationQuestionLabel(root: HTMLElement): string {
  const el = resolveApplicationQuestionRoot(root);
  // Prefer the numbered question text above the field
  let node: Element | null = el;
  for (let i = 0; i < 8 && node; i++) {
    const prev = node.previousElementSibling;
    if (prev) {
      const p = prev.querySelector?.("p") ?? (prev.matches("p") ? prev : null);
      const text = (p?.textContent ?? prev.textContent ?? "").replace(/\s+/g, " ").trim();
      if (text && /\d+\s*\*?\.?\s*/.test(text) && text.length > 3) {
        return text.replace(/^\d+\s*\*?\s*\.?\s*/, "").trim() || text;
      }
    }
    const parentEl: HTMLElement | null = node.parentElement;
    if (parentEl) {
      const paragraphs = Array.from(parentEl.querySelectorAll("p"));
      for (const paragraph of paragraphs) {
        const text = (paragraph.textContent ?? "").replace(/\s+/g, " ").trim();
        if (/\d+\s*\*/.test(text) || /^\d+\./.test(text)) {
          return text.replace(/^\d+\s*\*?\s*\.?\s*/, "").trim() || text;
        }
      }
    }
    node = parentEl;
  }
  return questionLabel(el);
}

export function applicationQuestionIsRequired(root: HTMLElement): boolean {
  const el = resolveApplicationQuestionRoot(root);
  let node: Element | null = el;
  for (let i = 0; i < 6 && node; i++) {
    const parentEl: HTMLElement | null = node.parentElement;
    if (!parentEl) break;
    const header = parentEl.querySelector("p");
    if (header && /\d+.*\*/.test(header.textContent ?? "")) return true;
    node = parentEl;
  }
  return isQuestionRequired(el);
}

export function applicationQuestionHasValue(root: HTMLElement): boolean {
  const el = resolveApplicationQuestionRoot(root);
  if (isNonNativeSelectQuestion(el)) return nonNativeSelectHasValue(el);
  if (isDateQuestionRoot(el)) return dateQuestionHasValue(el);
  if (el instanceof HTMLTextAreaElement) {
    return el.value.trim().length > 0 && !fieldShowsValidationError(el);
  }
  if (el instanceof HTMLInputElement) {
    if (el.type === "radio" || el.type === "checkbox") return el.checked;
    return el.value.trim().length > 0 && !fieldShowsValidationError(el);
  }
  if (questionHasValue(el)) return true;
  // Prefer uiLib checked class — input.checked can lag
  if (
    el.querySelectorAll('input[type="radio"]').length > 0 &&
    el.querySelector(".ui-radio-checked") != null
  ) {
    return true;
  }
  const textarea = el.querySelector<HTMLTextAreaElement>("textarea:not([aria-hidden='true'])");
  if (textarea && textarea.value.trim() && !fieldShowsValidationError(textarea)) return true;
  const input = el.querySelector<HTMLInputElement>(
    'input:not([type="radio"]):not([type="checkbox"]):not([type="hidden"]):not([aria-hidden="true"]):not([aria-haspopup="listbox"])'
  );
  if (input && input.value.trim() && !fieldShowsValidationError(input)) return true;
  return false;
}

/** Paycom uiLibDateInput (MM / DD / YYYY) under a questions-*-field root. */
export function isDateQuestionRoot(root: HTMLElement): boolean {
  if (root.getAttribute("data-floating-error-notice-type") === "date") return true;
  if (/date question/i.test(root.getAttribute("aria-label") ?? "")) return true;
  return (
    root.querySelector(".uiLibDateInput, [data-date]") != null &&
    dateQuestionParts(root) != null
  );
}

export function dateQuestionParts(root: HTMLElement): {
  month: HTMLInputElement;
  day: HTMLInputElement;
  year: HTMLInputElement;
} | null {
  const month =
    root.querySelector<HTMLInputElement>(`#${CSS.escape(root.id)}-month`) ??
    root.querySelector<HTMLInputElement>('input[placeholder="MM"]') ??
    Array.from(root.querySelectorAll<HTMLInputElement>("input")).find((el) =>
      /month/i.test(el.getAttribute("aria-label") ?? "")
    ) ??
    null;
  const day =
    root.querySelector<HTMLInputElement>(`#${CSS.escape(root.id)}-day`) ??
    root.querySelector<HTMLInputElement>('input[placeholder="DD"]') ??
    Array.from(root.querySelectorAll<HTMLInputElement>("input")).find((el) =>
      /day/i.test(el.getAttribute("aria-label") ?? "")
    ) ??
    null;
  const year =
    root.querySelector<HTMLInputElement>(`#${CSS.escape(root.id)}-year`) ??
    root.querySelector<HTMLInputElement>('input[placeholder="YYYY"]') ??
    Array.from(root.querySelectorAll<HTMLInputElement>("input")).find((el) =>
      /year/i.test(el.getAttribute("aria-label") ?? "")
    ) ??
    null;
  if (!month || !day || !year) return null;
  return { month, day, year };
}

/** Paycom stores the committed date on the facade (`data-date="YYYY-MM-DD"`). */
function dateFacadeValue(root: HTMLElement): string {
  const facade =
    root.querySelector<HTMLElement>(".uiLibDateInputFacade[data-date]") ??
    root.querySelector<HTMLElement>("[data-date]");
  return (facade?.getAttribute("data-date") ?? "").trim();
}

function dateRootShowsRequiredError(root: HTMLElement): boolean {
  const helper =
    document.getElementById(`${root.id}-helper-text`) ??
    root.querySelector<HTMLElement>(".uiLibDateInputHelperTextContainer");
  if (helper && /entry must be provided/i.test(helper.textContent ?? "")) return true;
  return false;
}

export function dateQuestionHasValue(root: HTMLElement): boolean {
  // Prefer facade — segment inputs can be empty in the DOM while data-date is set.
  const dataDate = dateFacadeValue(root);
  if (/^\d{4}-\d{2}-\d{2}$/.test(dataDate)) {
    return !dateRootShowsRequiredError(root);
  }

  const parts = dateQuestionParts(root);
  if (!parts) return false;

  const monthDigits = parts.month.value.replace(/\D/g, "");
  const dayDigits = parts.day.value.replace(/\D/g, "");
  const yearDigits = parts.year.value.replace(/\D/g, "");
  const filled =
    monthDigits.length >= 1 && dayDigits.length >= 1 && yearDigits.length >= 4;

  if (!filled) return false;

  // Incomplete commits leave "Entry must be provided" on the shared helper.
  if (dateRootShowsRequiredError(root)) return false;

  return true;
}

function pad2(n: number | string): string {
  return String(n).padStart(2, "0");
}

/** Parse ChatGPT / free-text date answers into MM/DD/YYYY parts. */
export function parseQuestionDate(raw: string): { month: string; day: string; year: string } {
  const s = raw.trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return { year: m[1], month: pad2(m[2]), day: pad2(m[3]) };

  m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
  if (m) {
    const year = m[3].length === 2 ? `20${m[3]}` : m[3];
    return { month: pad2(m[1]), day: pad2(m[2]), year };
  }

  m = s.match(/(\d{1,2})\s+(\d{1,2})\s+(\d{4})/);
  if (m) return { month: pad2(m[1]), day: pad2(m[2]), year: m[3] };

  // ASAP / immediately → today
  const d = new Date();
  return {
    month: pad2(d.getMonth() + 1),
    day: pad2(d.getDate()),
    year: String(d.getFullYear()),
  };
}

function tabFrom(el: HTMLElement): void {
  el.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Tab", code: "Tab", keyCode: 9, bubbles: true })
  );
  el.dispatchEvent(
    new KeyboardEvent("keyup", { key: "Tab", code: "Tab", keyCode: 9, bubbles: true })
  );
}

/** Fill Paycom MM/DD/YYYY date — do not blur between segments (clears incomplete dates). */
export async function fillDateQuestion(root: HTMLElement, value: string): Promise<boolean> {
  const parts = dateQuestionParts(root);
  if (!parts) return false;
  if (dateQuestionHasValue(root)) return true;

  const parsed = parseQuestionDate(value);
  root.scrollIntoView({ block: "center", inline: "nearest" });

  // Keep focus inside the date control until all three parts are typed.
  await typingText(parts.month, parsed.month, { blur: false });
  tabFrom(parts.month);
  await sleep(30);

  await typingText(parts.day, parsed.day, { blur: false });
  tabFrom(parts.day);
  await sleep(30);

  await typingText(parts.year, parsed.year, { blur: false });
  tabFrom(parts.year);
  parts.year.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  parts.year.blur();
  // Facade needs a beat to commit data-date / clear helper text.
  await sleep(200);

  if (dateQuestionHasValue(root)) return true;

  // Fallback: set all three then fire change on the facade.
  setNativeValue(parts.month, parsed.month);
  setNativeValue(parts.day, parsed.day);
  setNativeValue(parts.year, parsed.year);
  const facade = root.querySelector<HTMLElement>(".uiLibDateInputFacade");
  facade?.dispatchEvent(new Event("change", { bubbles: true }));
  parts.year.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  parts.year.blur();
  await sleep(200);

  return dateQuestionHasValue(root);
}

export async function fillApplicationQuestion(root: HTMLElement, value: string): Promise<boolean> {
  if (!value.trim()) return false;
  const el = resolveApplicationQuestionRoot(root);
  if (applicationQuestionHasValue(el)) return true;

  if (isNonNativeSelectQuestion(el)) {
    return fillNonNativeSelectQuestion(el, value);
  }

  if (isDateQuestionRoot(el)) {
    return fillDateQuestion(el, value);
  }

  if (el instanceof HTMLTextAreaElement) {
    return commitTextValue(el, value);
  }
  if (el instanceof HTMLInputElement) {
    return commitTextValue(el, value);
  }

  const radios = el.querySelectorAll<HTMLInputElement>('input[type="radio"]');
  if (radios.length > 0) return fillQuestionRadio(el, value);

  const textarea =
    el.querySelector<HTMLTextAreaElement>("textarea:not([aria-hidden='true'])") ??
    document.querySelector<HTMLTextAreaElement>(
      `textarea[data-testid="${CSS.escape(applicationQuestionId(el))}"]`
    );
  if (textarea) {
    return commitTextValue(textarea, value);
  }

  const input =
    el.querySelector<HTMLInputElement>(
      'input[type="number"], input[type="text"]:not([aria-hidden="true"]):not([aria-haspopup="listbox"])'
    ) ??
    document.querySelector<HTMLInputElement>(
      `input[data-testid="${CSS.escape(applicationQuestionId(el))}"]`
    );
  if (input) {
    return commitTextValue(input, value);
  }

  return false;
}

export function applicationQuestionId(root: HTMLElement): string {
  const el = resolveApplicationQuestionRoot(root);
  return (
    el.getAttribute("data-testid") ||
    el.id ||
    el.querySelector<HTMLElement>('[id^="questions-"][id$="-field"]')?.id ||
    root.id ||
    root.getAttribute("data-testid") ||
    ""
  );
}

export function applicationQuestionOptions(root: HTMLElement): string[] | undefined {
  const el = resolveApplicationQuestionRoot(root);
  const radios = questionRadioOptions(el);
  if (radios && radios.length > 0) return radios;
  return undefined;
}

export async function applicationQuestionOptionsAsync(
  root: HTMLElement
): Promise<string[] | undefined> {
  const el = resolveApplicationQuestionRoot(root);
  const radios = questionRadioOptions(el);
  if (radios && radios.length > 0) return radios;
  if (isNonNativeSelectQuestion(el)) {
    const options = await scrapeNonNativeSelectOptions(el);
    return options.length > 0 ? options : undefined;
  }
  return undefined;
}

export function applicationQuestionType(
  root: HTMLElement
): "radio" | "textarea" | "text" | "number" | "date" | "select" {
  const el = resolveApplicationQuestionRoot(root);
  if (isNonNativeSelectQuestion(el)) return "select";
  if (isDateQuestionRoot(el)) return "date";
  if (el instanceof HTMLTextAreaElement) return "textarea";
  if (el instanceof HTMLInputElement) {
    return el.type === "number" ? "number" : "text";
  }
  if (el.querySelectorAll('input[type="radio"]').length > 0) return "radio";
  if (
    el.querySelector("textarea") ||
    document.querySelector(`textarea[data-testid="${CSS.escape(applicationQuestionId(el))}"]`)
  ) {
    return "textarea";
  }
  const input =
    el.querySelector<HTMLInputElement>("input[type='number']") ??
    document.querySelector<HTMLInputElement>(
      `input[data-testid="${CSS.escape(applicationQuestionId(el))}"]`
    );
  if (input?.type === "number") return "number";
  return "text";
}
