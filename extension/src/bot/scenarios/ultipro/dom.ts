// UltiPro / UKG recruiting ATS (recruiting.ultipro.com / recruiting2.ultipro.com) DOM helpers.

import { requestRealMouseClick } from "../../contentRequests";
import type { BotProfileDetail } from "../../types";

type InputWithTracker = (HTMLInputElement | HTMLTextAreaElement) & {
  _valueTracker?: { setValue(value: string): void };
};

/** Set value so Knockout / React controlled inputs pick up the change. */
function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const protoSetter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  const ownSetter = Object.getOwnPropertyDescriptor(el, "value")?.set;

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

function byAutomation<T extends Element = HTMLElement>(name: string): T | null {
  return document.querySelector<T>(`[data-automation="${name}"]`);
}

/** Pierce open shadow roots starting from `root`. */
function deepQuerySelector<T extends Element = Element>(
  root: ParentNode,
  selector: string
): T | null {
  const direct = root.querySelector<T>(selector);
  if (direct) return direct;
  if (root instanceof Element && root.shadowRoot) {
    const inOwn = deepQuerySelector<T>(root.shadowRoot, selector);
    if (inOwn) return inOwn;
  }
  for (const el of root.querySelectorAll("*")) {
    if (el.shadowRoot) {
      const found = deepQuerySelector<T>(el.shadowRoot, selector);
      if (found) return found;
    }
  }
  return null;
}

function fillInput(
  el: HTMLInputElement | HTMLTextAreaElement | null,
  value: string
): boolean {
  if (!el || !value) return false;
  el.focus();
  setNativeValue(el, value);
  el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  el.blur();
  return el.value.trim().length > 0;
}

function inputHasValue(
  el: HTMLInputElement | HTMLTextAreaElement | null | undefined
): boolean {
  return (el?.value ?? "").trim().length > 0;
}

/** `recruiting.ultipro.com` or `recruiting2.ultipro.com`. */
export function isUltiproHost(hostname: string): boolean {
  return /^recruiting2?\.ultipro\.com$/i.test(hostname);
}

/**
 * UKG identity hosts after Register / Apply:
 * - `signin.ultipro.com` (legacy passphrase)
 * - `signin-us.ultipro.com` (Auth0 ULP used by recruiting2)
 */
export function isUltiproSignInHost(hostname: string): boolean {
  return /^signin(?:-[a-z]+)?\.ultipro\.com$/i.test(hostname);
}

/**
 * UltiPro apply flow URLs:
 * - `https://[recruiting|recruiting2].ultipro.com/[tenant]/JobBoard/[boardId]/…`
 * - `https://[recruiting|recruiting2].ultipro.com/[tenant]/AuthCode/…` (post-Auth0 name/phone)
 * - `https://signin[.|-us].ultipro.com/…` (OAuth / Auth0 / passphrase sign-in)
 */
export function isUltiproJobUrl(url: string = location.href): boolean {
  try {
    const parsed = new URL(url);
    if (isUltiproSignInHost(parsed.hostname)) return true;
    if (!isUltiproHost(parsed.hostname)) return false;
    return /\/JobBoard\/[^/]+/i.test(parsed.pathname) || /\/AuthCode\//i.test(parsed.pathname);
  } catch {
    return (
      /signin(?:-[a-z]+)?\.ultipro\.com/i.test(url) ||
      /recruiting2?\.ultipro\.com\/[^/]+\/(?:JobBoard\/[^/]+|AuthCode\/)/i.test(url)
    );
  }
}

/** Opportunity detail (job description) path. */
export function isOpportunityDetailUrl(url: string = location.href): boolean {
  try {
    const parsed = new URL(url);
    if (!isUltiproHost(parsed.hostname)) return false;
    return /\/JobBoard\/[^/]+\/OpportunityDetail\/?$/i.test(parsed.pathname);
  } catch {
    return /recruiting2?\.ultipro\.com\/[^/]+\/JobBoard\/[^/]+\/OpportunityDetail/i.test(url);
  }
}

/**
 * Apply CTA on the opportunity detail page.
 * Tenants show either Apply now (`apply-now-button`) or Quick apply (`quick-apply-button`).
 */
export function findApplyNowButton(): HTMLElement | null {
  return (
    byAutomation("apply-now-button") ?? byAutomation("quick-apply-button")
  );
}

export function hasApplyNowButton(): boolean {
  return findApplyNowButton() != null;
}

/**
 * Opportunity detail shows a disabled Apply CTA: "You've already applied"
 * (`data-i18n="Opportunity.OpportunityDetail.AppliedAlready"`).
 */
export function hasAlreadyApplied(): boolean {
  const btn = findApplyNowButton();
  if (!btn || !isVisible(btn)) return false;
  const text = (btn.textContent ?? "").replace(/\s+/g, " ").trim();
  if (/already applied/i.test(text)) return true;
  if (/AppliedAlready/i.test(btn.getAttribute("data-i18n") ?? "")) return true;
  const appliedMsg = document.querySelector('[data-automation="applied-date-message"]');
  return (
    appliedMsg != null &&
    isVisible(appliedMsg) &&
    /applied/i.test((appliedMsg.textContent ?? "").trim())
  );
}

/** Job posting page — OpportunityDetail URL and/or Apply / Quick apply button. */
export function isJobDescriptionPage(url: string = location.href): boolean {
  if (isClosedPage()) return false;
  if (isApplyFormPage(url)) return false;
  if (hasApplyNowButton()) return true;
  if (!isOpportunityDetailUrl(url)) return false;
  return (
    document.querySelector("#opportunityDetailView, [data-automation='opportunity-title']") !=
    null
  );
}

/**
 * Unpublished opportunity detail keeps the X/Twitter share control and omits
 * Apply now / Quick apply (`OpportunityIsClosed` / `!isPublished()`).
 */
export function hasSharePostInsteadOfApply(): boolean {
  if (hasApplyNowButton() || !isOpportunityDetailUrl() || isApplyFormPage()) return false;
  return document.querySelector("[data-automation='twitter-share-button'], #twitterShare") != null;
}

/** Page data marks the posting closed (`"OpportunityIsClosed":true`). */
function opportunityMarkedClosed(): boolean {
  for (const script of document.scripts) {
    if (/"OpportunityIsClosed"\s*:\s*true/.test(script.textContent ?? "")) return true;
  }
  return false;
}

/** Sidebar "Closed:" label rendered when `!isPublished()`. */
function hasClosedStatusLabel(): boolean {
  const updated = document.querySelector("[data-automation='job-updated-date']");
  if (!updated) return false;
  const label = (updated.parentElement?.textContent ?? "").replace(/\s+/g, " ");
  return /\bClosed\s*:/.test(label);
}

/**
 * Opportunity unavailable / internal-only / removed posting.
 * (`data-automation="opportunity-internal-only-message"` —
 * "This opportunity is currently not available.")
 * Also an unpublished detail page that shows the X post link instead of Apply.
 */
export function isClosedPage(): boolean {
  const msg = document.querySelector<HTMLElement>(
    '[data-automation="opportunity-internal-only-message"]'
  );
  if (msg && isVisible(msg)) return true;
  if (opportunityMarkedClosed() || hasClosedStatusLabel() || hasSharePostInsteadOfApply()) {
    return true;
  }
  const text = (document.body?.innerText ?? "").replace(/\s+/g, " ");
  return (
    /this opportunity is currently not available/i.test(text) ||
    /opportunity (is )?(no longer|not) available/i.test(text)
  );
}

/**
 * Click Apply now / Quick apply on the host `ukg-button` so Knockout's data-bind
 * handler runs (`opportunityApplyRedirectUrl` or `QuickApplyLink()`).
 */
export function clickApplyNowButton(): boolean {
  const host = findApplyNowButton();
  if (!host || hasAlreadyApplied()) return false;
  if (host.hasAttribute("disabled") || host.getAttribute("aria-disabled") === "true") {
    return false;
  }
  host.scrollIntoView({ block: "center", inline: "nearest" });
  host.click();
  return true;
}

// --- Register / candidate consent ------------------------------------------

/** Account/Register path (consent + signup). */
export function isRegisterUrl(url: string = location.href): boolean {
  try {
    const parsed = new URL(url);
    if (!isUltiproHost(parsed.hostname)) return false;
    return /\/JobBoard\/[^/]+\/Account\/Register\/?$/i.test(parsed.pathname);
  } catch {
    return /recruiting2?\.ultipro\.com\/[^/]+\/JobBoard\/[^/]+\/Account\/Register/i.test(url);
  }
}

/** Consent CTA on the register consent step. */
export function findConsentAgreeButton(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-automation="consent-agree-button"]');
}

export function hasConsentAgreeButton(): boolean {
  return findConsentAgreeButton() != null;
}

/** Register consent step — Consent button visible. */
export function isRegisterPage(): boolean {
  return hasConsentAgreeButton();
}

/** Click Consent so Knockout's `acceptConsent` runs. */
export function clickConsentAgreeButton(): boolean {
  const host = findConsentAgreeButton();
  if (!host) return false;
  host.scrollIntoView({ block: "center", inline: "nearest" });
  host.click();
  return true;
}

// --- Register form ---------------------------------------------------------

export function getRegisterForm(): HTMLFormElement | null {
  return document.querySelector<HTMLFormElement>("form#register_form");
}

/** Post-consent account creation form (`#register_form`). */
export function isRegisterFormPage(): boolean {
  if (hasConsentAgreeButton()) return false;
  return getRegisterForm() != null || byAutomation("register-first-name") != null;
}

export function fillRegisterForm(profile: BotProfileDetail, password: string): void {
  const firstName = profile.firstName?.trim() ?? "";
  const lastName = profile.lastName?.trim() ?? "";
  const email = profile.email?.trim() ?? "";
  const phone = profile.phone?.trim() ?? "";

  if (firstName) fillInput(byAutomation<HTMLInputElement>("register-first-name"), firstName);
  if (lastName) fillInput(byAutomation<HTMLInputElement>("register-last-name"), lastName);
  if (email) fillInput(byAutomation<HTMLInputElement>("register-email"), email);
  if (password) {
    fillInput(byAutomation<HTMLInputElement>("register-password"), password);
    fillInput(byAutomation<HTMLInputElement>("register-confirm-password"), password);
  }

  const phoneInput = byAutomation<HTMLInputElement>("register-phone-number");
  if (phoneInput && phoneInput.required && phone) {
    fillInput(phoneInput, phone);
  }
}

/** True when required register fields have values. */
export function registerFormValid(): boolean {
  const first = byAutomation<HTMLInputElement>("register-first-name");
  const last = byAutomation<HTMLInputElement>("register-last-name");
  const email = byAutomation<HTMLInputElement>("register-email");
  const password = byAutomation<HTMLInputElement>("register-password");
  const confirm = byAutomation<HTMLInputElement>("register-confirm-password");

  if (!inputHasValue(first) || !inputHasValue(last) || !inputHasValue(email)) return false;
  if (!inputHasValue(password) || !inputHasValue(confirm)) return false;
  if ((password?.value ?? "") !== (confirm?.value ?? "")) return false;

  const phoneInput = byAutomation<HTMLInputElement>("register-phone-number");
  if (phoneInput?.required && !inputHasValue(phoneInput)) return false;

  return true;
}

export function findRegisterSubmitButton(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>("#btnGetStarted") ??
    getRegisterForm()?.querySelector<HTMLElement>('ukg-button[type="submit"]') ??
    null
  );
}

/** Click Register (`#btnGetStarted`) to submit the form. */
export function clickRegisterSubmit(): boolean {
  const btn = findRegisterSubmitButton();
  if (!btn) return false;
  if (btn.hasAttribute("disabled")) return false;
  btn.scrollIntoView({ block: "center", inline: "nearest" });
  btn.click();
  return true;
}

/** Register submit failed because this email already has an account. */
export function hasAlreadyRegisteredError(): boolean {
  const root = document.querySelector("#login_register_section") ?? getRegisterForm();
  if (!root) return false;

  const messages = root.querySelectorAll<HTMLElement>(
    '[data-automation="error-message"], [data-automation="error-messages"]'
  );
  for (const el of messages) {
    if (/account has already been created using this email/i.test(el.textContent ?? "")) {
      return true;
    }
  }
  return false;
}

/** Click "Sign In" on the register form (`[data-automation="sign-in-link"]`). */
export function clickRegisterSignInLink(): boolean {
  const root = document.querySelector("#login_register_section") ?? getRegisterForm();
  const link =
    root?.querySelector<HTMLAnchorElement>('[data-automation="sign-in-link"]') ??
    byAutomation<HTMLAnchorElement>("sign-in-link");
  if (!link) return false;
  link.scrollIntoView({ block: "center", inline: "nearest" });
  link.click();
  return true;
}

// --- AuthCode registration details (recruiting2 post-Auth0) -----------------

/** `/[tenant]/AuthCode/Register` — "Almost there!" name [/ phone] / privacy. */
export function isAuthCodeRegisterUrl(url: string = location.href): boolean {
  try {
    const parsed = new URL(url);
    if (!isUltiproHost(parsed.hostname)) return false;
    return /\/AuthCode\/Register\/?$/i.test(parsed.pathname);
  } catch {
    return /recruiting2?\.ultipro\.com\/[^/]+\/AuthCode\/Register/i.test(url);
  }
}

export function getRegistrationDetailsForm(): HTMLFormElement | null {
  return document.querySelector<HTMLFormElement>("form#registrationDetailsForm");
}

/** recruiting2 complete-signup card (`#regDetails` / registrationDetailsForm). */
export function isRegistrationDetailsPage(): boolean {
  if (getRegistrationDetailsForm()) return true;
  return (
    byAutomation("registrationDetails-firstName-input") != null ||
    document.querySelector("#regDetails") != null
  );
}

function registrationDetailsPhone(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length <= 15) return trimmed;
  return trimmed.replace(/\D/g, "").slice(0, 15);
}

function registrationDetailsPhoneInput(): Element | null {
  return byAutomation("registrationDetails-phoneNumber-input");
}

function registrationDetailsPrivacyCheckbox(): HTMLElement | null {
  return byAutomation<HTMLElement>("registrationDetails-privacy-checkbox");
}

/** True when privacy is checked, or when the tenant omits the checkbox entirely. */
function registrationDetailsPrivacyChecked(): boolean {
  const cb = registrationDetailsPrivacyCheckbox();
  // Privacy is tenant-configurable — many AuthCode Register pages omit it.
  if (!cb) return true;
  if (cb.getAttribute("aria-checked") === "true") return true;
  if (cb.getAttribute("checked") === "true" || (cb as HTMLInputElement).checked === true) {
    return true;
  }
  return false;
}

function ensureRegistrationDetailsPrivacyChecked(): void {
  const cb = registrationDetailsPrivacyCheckbox();
  if (!cb || registrationDetailsPrivacyChecked()) return;
  cb.scrollIntoView({ block: "center", inline: "nearest" });
  cb.click();
  // Some UKG builds need a second click on the icon/content.
  if (!registrationDetailsPrivacyChecked()) {
    const icon = cb.querySelector<HTMLElement>("ukg-checkbox-icon, .ukg-checkbox-item-container");
    icon?.click();
  }
}

/** Fill First/Last name (+ Phone when present); check privacy consent. */
export function fillRegistrationDetailsForm(profile: BotProfileDetail): void {
  const firstName = profile.firstName?.trim() ?? "";
  const lastName = profile.lastName?.trim() ?? "";
  const phone = registrationDetailsPhone(profile.phone?.trim() ?? "");

  fillUkgInput(byAutomation("registrationDetails-firstName-input"), firstName);
  fillUkgInput(byAutomation("registrationDetails-lastName-input"), lastName);
  // Phone is tenant-configurable — many AuthCode Register pages omit it.
  const phoneHost = registrationDetailsPhoneInput();
  if (phoneHost) fillUkgInput(phoneHost, phone);
  ensureRegistrationDetailsPrivacyChecked();
}

export function registrationDetailsFormValid(): boolean {
  if (!ukgInputHasValue(byAutomation("registrationDetails-firstName-input"))) return false;
  if (!ukgInputHasValue(byAutomation("registrationDetails-lastName-input"))) return false;
  // Only require phone / privacy when those controls are on the page.
  const phoneHost = registrationDetailsPhoneInput();
  if (phoneHost && !ukgInputHasValue(phoneHost)) return false;
  if (registrationDetailsPrivacyCheckbox() && !registrationDetailsPrivacyChecked()) {
    return false;
  }
  const btn = findRegistrationDetailsSubmitButton();
  // Create account stays disabled until UKG accepts the filled form.
  if (btn && !registrationDetailsSubmitEnabled(btn)) return false;
  return true;
}

export function findRegistrationDetailsSubmitButton(): HTMLElement | null {
  return byAutomation<HTMLElement>("registrationDetails-submit-button");
}

function registrationDetailsSubmitEnabled(btn: HTMLElement): boolean {
  if (btn.hasAttribute("disabled")) return false;
  if (btn.classList.contains("ukg-button-disabled")) return false;
  const native = btn.querySelector<HTMLButtonElement>("button.ukg-button-native, button");
  if (native?.disabled) return false;
  return true;
}

/** Click "Create account" once enabled. */
export function clickRegistrationDetailsSubmit(): boolean {
  const btn = findRegistrationDetailsSubmitButton();
  if (!btn) return false;
  if (!registrationDetailsSubmitEnabled(btn)) return false;
  btn.scrollIntoView({ block: "center", inline: "nearest" });
  btn.click();
  return true;
}

// --- Sign in (signin.ultipro.com / signin-us.ultipro.com Auth0) ------------

/** Native input inside a `ukg-input` host (or the host itself). */
function ukgNativeInput(host: Element | null): HTMLInputElement | null {
  if (!host) return null;
  if (host instanceof HTMLInputElement) return host;
  return host.querySelector<HTMLInputElement>("input.ukg-native-input, input");
}

function fillUkgInput(host: Element | null, value: string): boolean {
  const input = ukgNativeInput(host);
  if (!input || !value) return false;
  const ok = fillInput(input, value);
  if (host instanceof HTMLElement) {
    host.setAttribute("value", value);
    try {
      (host as HTMLElement & { value?: string }).value = value;
    } catch {
      /* ignore */
    }
  }
  return ok;
}

function ukgInputHasValue(host: Element | null): boolean {
  const input = ukgNativeInput(host);
  if (inputHasValue(input)) return true;
  const attr = host?.getAttribute("value")?.trim() ?? "";
  return attr.length > 0;
}

export function getSignInUsernameHost(): Element | null {
  return (
    document.querySelector(
      "#username, ukg-input#username, ukg-input[da='username'], input[name='username']"
    ) ?? null
  );
}

/** Legacy UKG `#passphrase` or Auth0 `#password`. */
export function getSignInPassphraseHost(): Element | null {
  return (
    document.querySelector(
      "#passphrase, ukg-input#passphrase, ukg-input[da='passphrase'], #password, input[name='password'][type='password']"
    ) ?? null
  );
}

/** UKGPro passphrase page or Auth0 ULP email/password login (`/u/login`). */
export function isSignInPage(): boolean {
  if (document.querySelector("auth-passphrase-page, #button-sign-in") != null) return true;

  // Auth0 Universal Login — login route only (not signup / password-reset).
  try {
    if (
      isUltiproSignInHost(location.hostname) &&
      /^\/u\/login\/?$/i.test(location.pathname)
    ) {
      return true;
    }
  } catch {
    /* ignore */
  }

  // Legacy passphrase UI is not under Auth0 `/u/*` paths.
  if (location.pathname.startsWith("/u/")) return false;

  return getSignInUsernameHost() != null && getSignInPassphraseHost() != null;
}

export function fillSignInForm(profile: BotProfileDetail, password: string): void {
  const email = profile.email?.trim() ?? "";
  if (email) fillUkgInput(getSignInUsernameHost(), email);
  if (password) fillUkgInput(getSignInPassphraseHost(), password);
}

export function signInFormValid(): boolean {
  return ukgInputHasValue(getSignInUsernameHost()) && ukgInputHasValue(getSignInPassphraseHost());
}

export function findSignInSubmitButton(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>(
      [
        "#button-sign-in",
        "ukg-button[da='sign-in']",
        // Auth0 ULP primary CTA
        'form[data-form-primary="true"] button[type="submit"][data-action-button-primary="true"]',
        'button[type="submit"][data-action-button-primary="true"]',
      ].join(", ")
    ) ?? null
  );
}

/** Click Sign in (UKG `#button-sign-in` or Auth0 primary submit). */
export function clickSignInSubmit(): boolean {
  const btn = findSignInSubmitButton();
  if (!btn) return false;
  if (btn.hasAttribute("disabled") || (btn instanceof HTMLButtonElement && btn.disabled)) {
    return false;
  }
  btn.scrollIntoView({ block: "center", inline: "nearest" });
  btn.click();
  return true;
}

/** Auth0 login alternate action → `/u/signup` ("Don't have an account? Sign up"). */
export function findAuth0SignUpLink(): HTMLAnchorElement | null {
  for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href*="/u/signup"]')) {
    if (isVisible(a)) return a;
  }
  for (const a of document.querySelectorAll<HTMLAnchorElement>("a")) {
    if (!isVisible(a)) continue;
    if (/^sign\s*up$/i.test((a.textContent ?? "").trim())) return a;
  }
  return null;
}

export function hasAuth0SignUpLink(): boolean {
  return findAuth0SignUpLink() != null;
}

export function clickAuth0SignUpLink(): boolean {
  const link = findAuth0SignUpLink();
  if (!link) return false;
  markAuth0SignupDone();
  link.scrollIntoView({ block: "center", inline: "nearest" });
  link.click();
  return true;
}

/**
 * Auth0 login → Sign up redirect gate.
 * `false` (default): redirect to Sign up once.
 * `true`: stay on Sign in (after signup attempt or "user already exists").
 * Stored in sessionStorage so content-script reinject on navigation does not loop.
 */
const AUTH0_SIGNUP_DONE_KEY = "ultipro.auth0SignupDone";
let auth0SignupDoneMemory = false;

export function isAuth0SignupDone(): boolean {
  if (auth0SignupDoneMemory) return true;
  try {
    if (sessionStorage.getItem(AUTH0_SIGNUP_DONE_KEY) === "1") {
      auth0SignupDoneMemory = true;
      return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}

/** Mark signup as already handled — Sign in must authenticate, not redirect again. */
export function markAuth0SignupDone(): void {
  auth0SignupDoneMemory = true;
  try {
    sessionStorage.setItem(AUTH0_SIGNUP_DONE_KEY, "1");
  } catch {
    /* ignore */
  }
}

/** Redirect to Auth0 Sign up only while the signup-done flag is still false. */
export function shouldAuth0RedirectToSignUp(): boolean {
  if (isAuth0SignupDone()) return false;
  return hasAuth0SignUpLink();
}

/** Auth0 Universal Login create-account page (`/u/signup`). */
export function isAuth0SignUpPage(): boolean {
  try {
    return (
      isUltiproSignInHost(location.hostname) && /^\/u\/signup\/?$/i.test(location.pathname)
    );
  } catch {
    return false;
  }
}

function getAuth0PrimaryForm(): HTMLFormElement | null {
  return document.querySelector<HTMLFormElement>('form[data-form-primary="true"]');
}

function auth0Field(
  root: ParentNode | null,
  ...selectors: string[]
): HTMLInputElement | null {
  const scope = root ?? document;
  for (const sel of selectors) {
    const el = scope.querySelector<HTMLInputElement>(sel);
    if (el && isVisible(el)) return el;
  }
  return null;
}

/** Auth0 marks weak passwords with this class (blocks Continue). */
function auth0PasswordLooksWeak(passwordInput: HTMLInputElement | null): boolean {
  if (!passwordInput) return true;
  if (passwordInput.classList.contains("c01abcf7f")) return true;
  const wrap = passwordInput.closest(".ulp-field, .input-wrapper, div");
  if (wrap?.classList.contains("c1d60a88d")) return true;
  return false;
}

/**
 * recruiting2 Auth0 signup: Email (`#email`) + Password (`#password`) → Continue.
 * Password must satisfy Auth0 "excellent" policy (ULTIPRO_PASSWORD does).
 */
export function fillAuth0SignUpForm(profile: BotProfileDetail, password: string): void {
  const form = getAuth0PrimaryForm();
  const email = profile.email?.trim() ?? "";

  const emailInput = auth0Field(form, "#email", "input[name='email']");
  if (emailInput && email) fillInput(emailInput, email);

  const passwordInput = auth0Field(form, "#password", "input[name='password'][type='password']");
  if (passwordInput && password) {
    fillInput(passwordInput, password);
    // Re-fire input so Auth0 password-sheriff clears the weak-password class.
    passwordInput.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        cancelable: true,
        inputType: "insertText",
        data: password,
      })
    );
  }
}

export function auth0SignUpFormValid(): boolean {
  const form = getAuth0PrimaryForm();
  const emailInput = auth0Field(form, "#email", "input[name='email']");
  const passwordInput = auth0Field(form, "#password", "input[name='password'][type='password']");
  if (!inputHasValue(emailInput) || !inputHasValue(passwordInput)) return false;
  if (auth0PasswordLooksWeak(passwordInput)) return false;
  return true;
}

export function findAuth0SignUpSubmitButton(): HTMLElement | null {
  const form = getAuth0PrimaryForm();
  return (
    form?.querySelector<HTMLElement>(
      'button[type="submit"][data-action-button-primary="true"]'
    ) ??
    document.querySelector<HTMLElement>(
      'button[type="submit"][data-action-button-primary="true"]'
    )
  );
}

/** Click Auth0 signup primary CTA ("Continue"). */
export function clickAuth0SignUpSubmit(): boolean {
  const form = getAuth0PrimaryForm();
  const btn = findAuth0SignUpSubmitButton();
  if (!btn) return false;
  if (btn.hasAttribute("disabled") || (btn instanceof HTMLButtonElement && btn.disabled)) {
    return false;
  }
  btn.scrollIntoView({ block: "center", inline: "nearest" });
  if (form && typeof form.requestSubmit === "function") {
    try {
      form.requestSubmit(btn instanceof HTMLButtonElement ? btn : undefined);
      return true;
    } catch {
      /* fall through to click */
    }
  }
  btn.click();
  return true;
}

/** Auth0 signup alternate action → `/u/login` when account already exists. */
export function findAuth0LogInLink(): HTMLAnchorElement | null {
  for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href*="/u/login"]')) {
    if (isVisible(a)) return a;
  }
  for (const a of document.querySelectorAll<HTMLAnchorElement>("a")) {
    if (!isVisible(a)) continue;
    if (/^log\s*in$/i.test((a.textContent ?? "").trim())) return a;
  }
  return null;
}

export function clickAuth0LogInLink(): boolean {
  const link = findAuth0LogInLink();
  if (!link) return false;
  markAuth0SignupDone();
  link.scrollIntoView({ block: "center", inline: "nearest" });
  link.click();
  return true;
}

/**
 * Auth0 signup rejected because email is taken
 * (`data-error-code="email-in-use"` / "The user already exists.").
 */
export function hasAuth0UserAlreadyExistsError(): boolean {
  const byCode = document.querySelector<HTMLElement>(
    '[data-error-code="email-in-use"], #error-element-email'
  );
  if (byCode && /user already exists/i.test(byCode.textContent ?? "")) return true;

  for (const el of document.querySelectorAll<HTMLElement>(
    ".ulp-input-error-message, #ulp-error-announcer"
  )) {
    if (/user already exists/i.test(el.textContent ?? "")) return true;
  }
  return false;
}

// --- Opportunity apply form -------------------------------------------------

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const TYPE_CHAR_DELAY_MS = 45;

/** Type into an input character-by-character (UKG date segments, etc.). */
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

function normalizeChoice(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function isVisible(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.hidden || el.getAttribute("aria-hidden") === "true") return false;
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") return false;
  return el.getClientRects().length > 0;
}

function controlIsRequired(el: Element): boolean {
  if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
    if (el.required || el.getAttribute("required") != null) return true;
  }
  const label =
    el instanceof HTMLElement
      ? el.closest(".form-group")?.querySelector("label.control-label, label")
      : null;
  return Boolean(label?.classList.contains("required"));
}

function selectOptionEntries(select: HTMLSelectElement): { value: string; text: string }[] {
  return [...select.options]
    .map((o) => ({ value: o.value, text: (o.textContent ?? "").trim() }))
    .filter((o) => o.value.length > 0);
}

/**
 * Pick a select option by preferred label/value matchers, else last option.
 * Returns true when a value is selected (already selected counts).
 */
function fillSelectByPreference(
  select: HTMLSelectElement | null,
  prefer: Array<string | RegExp>,
  opts: { allowLast?: boolean; requiredOnly?: boolean; skipIfHidden?: boolean } = {}
): boolean {
  if (!select) return true;
  if (opts.skipIfHidden !== false && !isVisible(select)) return true;
  if (opts.requiredOnly && !controlIsRequired(select) && !selectHasValue(select)) return true;

  const options = selectOptionEntries(select);
  if (options.length === 0) return !controlIsRequired(select);

  if (selectHasValue(select)) return true;

  let match =
    options.find((o) =>
      prefer.some((p) =>
        typeof p === "string"
          ? normalizeChoice(o.text) === normalizeChoice(p) ||
            normalizeChoice(o.value) === normalizeChoice(p) ||
            normalizeChoice(o.text).includes(normalizeChoice(p))
          : p.test(o.text) || p.test(o.value)
      )
    ) ?? null;

  if (!match && opts.allowLast !== false) {
    match = options[options.length - 1] ?? null;
  }
  if (!match) return false;

  setSelectValue(select, match.value);
  return selectHasValue(select);
}

function selectHasValue(select: HTMLSelectElement | null | undefined): boolean {
  if (!select) return false;
  return (select.value ?? "").trim().length > 0;
}

function fillRadioByPreference(
  radios: HTMLInputElement[],
  prefer: Array<string | RegExp>
): boolean {
  const visible = radios.filter((r) => isVisible(r) || isVisible(r.closest("label")));
  if (visible.length === 0) return true;
  if (visible.some((r) => r.checked)) return true;

  const labeled = visible.map((r) => {
    const label =
      r.closest("label")?.innerText?.trim() ||
      document.querySelector(`label[for="${CSS.escape(r.id)}"]`)?.textContent?.trim() ||
      r.value;
    return { radio: r, label };
  });

  let match =
    labeled.find(({ label, radio }) =>
      prefer.some((p) =>
        typeof p === "string"
          ? normalizeChoice(label).includes(normalizeChoice(p)) ||
            normalizeChoice(radio.value) === normalizeChoice(p)
          : p.test(label) || p.test(radio.value)
      )
    ) ?? labeled[labeled.length - 1];

  if (!match) return false;
  match.radio.click();
  setNativeChecked(match.radio, true);
  return match.radio.checked;
}

/** OpportunityApply URL. */
export function isOpportunityApplyUrl(url: string = location.href): boolean {
  try {
    const parsed = new URL(url);
    if (!isUltiproHost(parsed.hostname)) return false;
    return /\/JobBoard\/[^/]+\/OpportunityApply\/?$/i.test(parsed.pathname);
  } catch {
    return /recruiting2?\.ultipro\.com\/[^/]+\/JobBoard\/[^/]+\/OpportunityApply/i.test(url);
  }
}

/** Post-submit confirmation URL (`…/OpportunityApply/ApplicationSubmitted`). */
export function isApplicationSubmittedUrl(url: string = location.href): boolean {
  try {
    const parsed = new URL(url);
    if (!isUltiproHost(parsed.hostname)) return false;
    return /\/JobBoard\/[^/]+\/OpportunityApply\/ApplicationSubmitted\/?$/i.test(parsed.pathname);
  } catch {
    return /recruiting2?\.ultipro\.com\/[^/]+\/JobBoard\/[^/]+\/OpportunityApply\/ApplicationSubmitted/i.test(
      url
    );
  }
}

/** Application submitted confirmation page (or already applied on job detail). */
export function isSuccessPage(url: string = location.href): boolean {
  if (hasAlreadyApplied()) return true;
  if (isApplicationSubmittedUrl(url)) return true;
  if (document.getElementById("ApplicationSubmitted") != null) return true;
  const quickBanner =
    byAutomation("quick-apply-success-banner") ?? document.getElementById("Successbanner");
  if (quickBanner && isVisible(quickBanner) && (quickBanner.textContent ?? "").trim().length > 0) {
    return true;
  }
  const header = byAutomation("header");
  const subheader = byAutomation("subheader");
  const headerText = `${header?.textContent ?? ""} ${subheader?.textContent ?? ""}`;
  return (
    /you applied for/i.test(headerText) ||
    /your application was submitted/i.test(headerText) ||
    /thank you!?\s*your application was submitted/i.test(document.body?.innerText ?? "")
  );
}

export function getOpportunityApplyRoot(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>("#OpportunityApply") ??
    getQuickApplyRoot()
  );
}

/** Quick apply tab form (`/JobBoard/.../QuickApply`). */
export function getQuickApplyRoot(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>("#opportunityapplicationform") ??
    document.querySelector<HTMLElement>("#quickApplyForm") ??
    byAutomation("quick-apply-card-tab")
  );
}

export function isQuickApplyForm(): boolean {
  return (
    getQuickApplyRoot() != null ||
    byAutomation("quickapply-submit-button") != null ||
    byAutomation("quickApply-tab") != null
  );
}

/** Shown in layout, including UKG hosts whose box lives in a shadow root. */
function isShown(el: HTMLElement | null): boolean {
  if (!el || el.hidden || el.getAttribute("aria-hidden") === "true") return false;
  let node: HTMLElement | null = el;
  while (node) {
    const style = window.getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden") return false;
    node = node.parentElement;
  }
  return true;
}

/**
 * Quick apply consent gate, shown inside the Quick apply tab before the form.
 * Checkbox `#hasAcceptedConsentMessage` plus Continue (`agree-continue-button`).
 */
export function findQuickApplyConsentContinue(): HTMLElement | null {
  const btn = byAutomation("agree-continue-button");
  return btn && isShown(btn) ? btn : null;
}

export function isQuickApplyConsentPage(): boolean {
  return findQuickApplyConsentContinue() != null;
}

function quickApplyConsentCheckbox(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>("#hasAcceptedConsentMessage") ??
    byAutomation("quickapply-checkbox")
  );
}

function ukgCheckboxChecked(el: HTMLElement): boolean {
  const prop = (el as HTMLElement & { checked?: boolean | string }).checked;
  if (prop === true || prop === "true") return true;
  if (el.getAttribute("aria-checked") === "true") return true;
  return el.getAttribute("checked") === "true";
}

/** Check the Quick apply consent box so Continue can advance. */
export function checkQuickApplyConsent(): boolean {
  const cb = quickApplyConsentCheckbox();
  if (!cb) return true;
  if (ukgCheckboxChecked(cb)) return true;

  cb.scrollIntoView({ block: "center", inline: "nearest" });
  cb.click();
  if (!ukgCheckboxChecked(cb)) {
    cb.querySelector<HTMLElement>("ukg-checkbox-icon, .ukg-checkbox-item-container")?.click();
  }
  if (!ukgCheckboxChecked(cb)) {
    const host = cb as HTMLElement & { checked?: boolean };
    host.checked = true;
    cb.setAttribute("checked", "true");
    cb.setAttribute("aria-checked", "true");
    cb.dispatchEvent(
      new CustomEvent("ukgChange", {
        bubbles: true,
        composed: true,
        detail: { checked: true },
      })
    );
  }
  return ukgCheckboxChecked(cb);
}

export function quickApplyConsentChecked(): boolean {
  const cb = quickApplyConsentCheckbox();
  if (!cb || !isShown(cb)) return true;
  return ukgCheckboxChecked(cb);
}

/** Click Quick apply Continue (`agree-continue-button`). */
export function clickQuickApplyConsentContinue(): boolean {
  const btn = findQuickApplyConsentContinue();
  if (!btn || !quickApplyConsentChecked()) return false;
  btn.scrollIntoView({ block: "center", inline: "nearest" });
  const native = btn.shadowRoot?.querySelector<HTMLElement>("button.ukg-button-native, button");
  (native ?? btn).click();
  return true;
}

export function isQuickApplyUrl(url: string = location.href): boolean {
  try {
    const parsed = new URL(url);
    if (!isUltiproHost(parsed.hostname)) return false;
    return /\/JobBoard\/[^/]+\/QuickApply\/?$/i.test(parsed.pathname);
  } catch {
    return /recruiting2?\.ultipro\.com\/[^/]+\/JobBoard\/[^/]+\/QuickApply/i.test(url);
  }
}

export function findSubmitApplicationButton(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>('[data-automation="btn-submit"]') ??
    byAutomation("quickapply-submit-button")
  );
}

/** Full opportunity apply form (contact + documents + questions + Submit). */
export function isApplyFormPage(url: string = location.href): boolean {
  if (isQuickApplyForm()) return true;
  if (document.querySelector("#OpportunityApply") != null && findSubmitApplicationButton() != null) {
    return true;
  }
  if (isQuickApplyUrl(url)) return true;
  if (!isOpportunityApplyUrl(url)) return false;
  return getOpportunityApplyRoot() != null || byAutomation("contact-information-panel") != null;
}

function documentsRoot(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>("#AppDocuments, [data-automation='application-documents']") ??
    null
  );
}

function documentsFileInput(): HTMLInputElement | null {
  const root = documentsRoot();
  if (!root) return null;
  return (
    root.querySelector<HTMLInputElement>('[data-automation="upload-file-input"]') ??
    root.querySelector<HTMLInputElement>('input[type="file"][name="file"]')
  );
}

function quickApplyUploadHost(): HTMLElement | null {
  const root = getQuickApplyRoot() ?? document;
  return (
    root.querySelector<HTMLElement>("ukg-upload, [data-tag-name='upload']") ??
    document.querySelector<HTMLElement>(".resumeUpload ukg-upload, ukg-upload")
  );
}

function quickApplyFileInput(): HTMLInputElement | null {
  const upload = quickApplyUploadHost();
  if (!upload) return null;
  return deepQuerySelector<HTMLInputElement>(upload, 'input[type="file"]');
}

function fileFromBase64(dataBase64: string, filename: string): File {
  const bytes = Uint8Array.from(atob(dataBase64), (c) => c.charCodeAt(0));
  const lower = (filename || "resume.pdf").toLowerCase();
  const type = lower.endsWith(".doc")
    ? "application/msword"
    : lower.endsWith(".docx")
      ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      : "application/pdf";
  return new File([bytes], filename || "resume.pdf", { type });
}

let quickApplyResumeAttached = false;
let quickApplyResumeSawProgress = false;
let quickApplyResumeAttachedAt = 0;

function ukgUploadHasFile(upload: HTMLElement): boolean {
  const input = deepQuerySelector<HTMLInputElement>(upload, 'input[type="file"]');
  if ((input?.files?.length ?? 0) > 0) return true;
  if (
    deepQuerySelector(
      upload,
      ".ukg-file-list, ukg-chip, [class*='file-item'], [class*='file-list'], [part='file-list']"
    )
  ) {
    return true;
  }
  const text = `${upload.shadowRoot?.textContent ?? ""} ${upload.textContent ?? ""}`;
  return /\.(pdf|docx?)\b/i.test(text);
}

export function resumeUploading(): boolean {
  const upload = quickApplyUploadHost();
  if (upload?.hasAttribute("ukg-in-progress")) {
    quickApplyResumeSawProgress = true;
    return true;
  }
  const root = documentsRoot();
  if (!root) return false;
  return (
    root.querySelector('[data-automation="cancel-file-upload-link"]') != null ||
    root.querySelector(".cancel-upload-column .fa-spinner") != null
  );
}

export function resumeUploadComplete(): boolean {
  const upload = quickApplyUploadHost();
  if (upload) {
    if (upload.hasAttribute("ukg-in-progress")) {
      quickApplyResumeSawProgress = true;
      return false;
    }
    if (upload.getAttribute("error") === "true") return false;
    if (quickApplyResumeAttached && !quickApplyResumeSawProgress) {
      // File assigned; wait for UKG parse to start, then finish.
      if (Date.now() - quickApplyResumeAttachedAt < 5000) return false;
    }
    if (ukgUploadHasFile(upload)) return true;
    return (
      quickApplyResumeAttached &&
      quickApplyResumeSawProgress &&
      upload.getAttribute("error") !== "true"
    );
  }
  const root = documentsRoot();
  if (!root) return false;
  if (resumeUploading()) return false;
  const rows = root.querySelectorAll('[data-automation="file-row"]');
  return rows.length > 0;
}

/** Always required for Ultipro apply — attach a resume in Documents. */
export function resumeIsSatisfied(): boolean {
  return resumeUploadComplete();
}

/** Attach resume into Documents `upload-file-input` or Quick apply `ukg-upload`. */
export function attachResumeFile(dataBase64: string, filename: string): boolean {
  if (resumeUploadComplete() || resumeUploading()) return true;

  const quickInput = quickApplyFileInput();
  const input = quickInput ?? documentsFileInput();
  if (!(input instanceof HTMLInputElement)) return false;

  try {
    const file = fileFromBase64(dataBase64, filename);
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    const upload = quickApplyUploadHost();
      if (upload) {
      upload.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
      upload.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
      quickApplyResumeAttached = true;
      quickApplyResumeAttachedAt = Date.now();
    }
    return true;
  } catch {
    return false;
  }
}

/** After upload: set Document Type = Resume and include file in application. */
export function finalizeUploadedResume(): void {
  const root = documentsRoot();
  if (!root) return;

  for (const select of root.querySelectorAll<HTMLSelectElement>('[data-automation="file-type"]')) {
    if (!isVisible(select)) continue;
    fillSelectByPreference(select, [/^resume$/i, /resume/i], { allowLast: false });
  }

  for (const checkbox of root.querySelectorAll<HTMLInputElement>(
    '[data-automation="select-document-checkbox"]'
  )) {
    if (!isVisible(checkbox) && !checkbox.offsetParent) continue;
    if (checkbox.disabled) continue;
    if (!checkbox.checked) {
      checkbox.click();
      checkbox.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }
}

function contactRoot(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>(
      "#ApplyContactSection, [data-automation='contact-information-panel']"
    ) ?? null
  );
}

function contactAutomation<T extends Element = HTMLElement>(name: string): T | null {
  const root = contactRoot() ?? document;
  return root.querySelector<T>(`[data-automation="${name}"]`);
}

/** Pencil control that opens the contact editor (`aria-label="Edit Contact Information"`). */
function contactEditButton(): HTMLButtonElement | null {
  const root = contactRoot();
  if (!root) return null;
  for (const btn of root.querySelectorAll<HTMLButtonElement>(
    '[data-automation="primary-action-button"]'
  )) {
    if (!/edit contact information/i.test(btn.getAttribute("aria-label") ?? "")) continue;
    if (!isVisible(btn)) continue;
    return btn;
  }
  return null;
}

function contactSaveButton(): HTMLButtonElement | null {
  const btn = contactRoot()?.querySelector<HTMLButtonElement>(
    '[data-automation="save-button"]'
  );
  return btn && isVisible(btn) ? btn : null;
}

/** Contact uses single-edit-panel (Edit → fill → Save), not always-open address form. */
function contactHasSaveWorkflow(): boolean {
  return contactRoot()?.querySelector('[data-automation="save-button"]') != null;
}

function isContactEditing(): boolean {
  if (contactSaveButton()) return true;
  const phone = contactAutomation<HTMLInputElement>("primary-phone-number-textbox");
  return Boolean(phone && isVisible(phone));
}

function contactReadonlyPhonePresent(): boolean {
  const label = contactAutomation("primary-phone-label");
  return Boolean(label && isVisible(label) && (label.textContent ?? "").trim().length > 0);
}

/**
 * When Country is set, Ultipro shows city/state/zip as `printedAddress`.
 * Missing state looks like "Columbus 43209" (no `OH`); complete looks like "Columbus OH 43209".
 */
function contactReadonlyAddressMissingState(): boolean {
  const countryLabel = contactAutomation("address-country-label");
  if (!countryLabel || !isVisible(countryLabel)) return false;
  if (!(countryLabel.textContent ?? "").trim()) return false;
  const printed = (contactAutomation("address-city-state-zip-label")?.textContent ?? "").trim();
  if (!printed) return true;
  return !/\b[A-Z]{2}\b/.test(printed);
}

function contactPanelHasError(): boolean {
  // Class is applied by KO `css` binding — only match the live classList, not the data-bind string.
  const root = contactRoot();
  if (!root) return false;
  return Array.from(root.querySelectorAll("[role='region']")).some((el) =>
    el.classList.contains("panel-has-error")
  );
}

/**
 * Skip Edit when readonly already has phone + (if country shown) a state code,
 * and required editor fields (e.g. Prefix) already have values in the DOM.
 * Hidden editor markup stays in the page while read-only — do not treat
 * "phone only, no address labels" as complete when Prefix is still empty.
 */
function contactReadonlyLooksComplete(): boolean {
  if (!contactReadonlyPhonePresent()) return false;
  if (contactPanelHasError()) return false;
  if (contactReadonlyAddressMissingState()) return false;

  // Editor may be collapsed (height:0) but still in DOM with required attrs.
  const prefix = contactAutomation<HTMLSelectElement>("prefix-dropdown");
  if (prefix && controlIsRequired(prefix) && !selectHasValue(prefix)) return false;

  return true;
}

/** Expand Contact Information panel body when the chevron is collapsed. */
async function ensureContactPanelExpanded(): Promise<void> {
  const root = contactRoot();
  if (!root) return;
  const indicator = root.querySelector<HTMLElement>(
    '[data-automation="expand-toggle"] i[aria-expanded]'
  );
  if (!indicator || indicator.getAttribute("aria-expanded") === "true") return;

  console.log("[bot] Ultipro contact — expanding Contact Information panel");
  const heading = root.querySelector<HTMLElement>(".panel-heading");
  (heading ?? indicator).click();
  await sleep(250);
}

/**
 * Collapsed contact (Edit pencil, no Save in DOM) must only Edit→Save once per opportunity.
 * Otherwise every make()/validate retry reopens the panel forever.
 */
let contactCollapsedSaveDoneKey: string | null = null;

function contactOpportunityKey(): string {
  try {
    return new URL(location.href).searchParams.get("opportunityId") ?? location.pathname;
  } catch {
    return location.href;
  }
}

function contactCollapsedSaveDone(): boolean {
  return contactCollapsedSaveDoneKey === contactOpportunityKey();
}

function markContactCollapsedSaveDone(): void {
  contactCollapsedSaveDoneKey = contactOpportunityKey();
}

/** Collapsed read-only: Edit pencil visible, editor not open. */
function contactIsCollapsedReadonly(): boolean {
  return Boolean(contactEditButton() && !isContactEditing() && !contactSaveButton());
}

const CONTACT_EDIT_WAIT_MS = 5000;
const CONTACT_SAVE_WAIT_MS = 8000;
const CONTACT_ADDRESS_WAIT_MS = 8000;

/** Open contact editor when collapsed / read-only (click Edit Contact Information). */
async function ensureContactEditing(): Promise<boolean> {
  if (isContactEditing() && contactSaveButton()) return true;
  if (isContactEditing() && !contactHasSaveWorkflow()) return true;

  await ensureContactPanelExpanded();

  const edit = contactEditButton();
  if (!edit) return isContactEditing();

  console.log("[bot] Ultipro contact — opening Edit Contact Information");
  edit.scrollIntoView({ block: "center", inline: "nearest" });
  edit.click();

  const deadline = Date.now() + CONTACT_EDIT_WAIT_MS;
  while (Date.now() < deadline) {
    await sleep(100);
    if (isContactEditing()) return true;
  }
  return isContactEditing();
}

/** Persist contact editor via `[data-automation="save-button"]`. */
async function saveContactInformation(): Promise<boolean> {
  const save = contactSaveButton();
  if (!save) return true;

  console.log("[bot] Ultipro contact — saving contact information");
  save.scrollIntoView({ block: "center", inline: "nearest" });
  save.click();

  const deadline = Date.now() + CONTACT_SAVE_WAIT_MS;
  while (Date.now() < deadline) {
    await sleep(150);
    // Saved when editor closes and Edit pencil returns (or save workflow gone).
    if (!contactSaveButton() && (contactEditButton() != null || !isContactEditing())) {
      markContactCollapsedSaveDone();
      return true;
    }
  }
  if (!contactSaveButton()) {
    markContactCollapsedSaveDone();
    return true;
  }
  return false;
}

function matchStateOption(
  select: HTMLSelectElement,
  state: string
): { value: string; text: string } | null {
  const needle = normalizeChoice(state);
  if (!needle) return null;
  const options = selectOptionEntries(select);
  return (
    options.find((o) => normalizeChoice(o.value) === needle) ??
    options.find((o) => normalizeChoice(o.text) === needle) ??
    options.find(
      (o) =>
        normalizeChoice(o.text).startsWith(needle) ||
        normalizeChoice(o.value).startsWith(needle) ||
        needle.startsWith(normalizeChoice(o.value))
    ) ??
    null
  );
}

function notifyPageChange(el: Element): void {
  const id = el.id || "";
  const automation = el.getAttribute("data-automation") || "";
  if (!id && !automation) return;
  const value = "value" in el ? String((el as HTMLInputElement | HTMLSelectElement).value ?? "") : "";
  const checked = el instanceof HTMLInputElement ? el.checked : null;
  const script = document.createElement("script");
  script.textContent = `(function(id, automation, value, checked){
    var el = id ? document.getElementById(id) : null;
    if (!el && automation) el = document.querySelector("[data-automation=" + JSON.stringify(automation) + "]");
    if (!el) return;
    var jq = window.jQuery || window.$;
    var ko = window.ko;
    var tag = (el.tagName || "").toUpperCase();
    var type = (el.type || "").toLowerCase();
    function writeKoBinding() {
      if (!ko || !ko.contextFor) return;
      var ctx;
      try { ctx = ko.contextFor(el); } catch (e) { return; }
      if (!ctx || !ko.bindingProvider || !ko.bindingProvider.instance) return;
      var bindings;
      try { bindings = ko.bindingProvider.instance.getBindings(el, ctx); } catch (e) { return; }
      if (!bindings) return;
      function unwrapWrite(accessor, val) {
        if (accessor == null) return;
        if (ko.isWriteableObservable(accessor)) {
          accessor(val);
          return;
        }
        var obs = typeof accessor === "function" ? accessor() : accessor;
        if (ko.isWriteableObservable(obs)) {
          obs(val);
          return;
        }
        if (typeof accessor === "function" && accessor.length) {
          try { accessor(val); } catch (e2) {}
        }
      }
      if (bindings.value) unwrapWrite(bindings.value, value);
      if (bindings.selectedText && tag === "SELECT") {
        var text = el.options && el.selectedIndex >= 0 && el.options[el.selectedIndex]
          ? el.options[el.selectedIndex].text
          : "";
        unwrapWrite(bindings.selectedText, text);
      }
      if (bindings.checked) {
        unwrapWrite(bindings.checked, type === "radio" ? value : !!checked);
      }
    }
    if (tag === "SELECT") {
      el.value = value;
      if (jq) jq(el).val(value);
    } else if (type === "checkbox" || type === "radio") {
      el.checked = !!checked;
      if (jq) jq(el).prop("checked", !!checked);
    }
    writeKoBinding();
    if (jq) {
      try { jq(el).trigger("input").trigger("change").trigger("blur"); } catch (e) {}
    }
    if (ko && ko.utils && ko.utils.triggerEvent) {
      try { ko.utils.triggerEvent(el, "change"); } catch (e) {}
    }
  })(${JSON.stringify(id)}, ${JSON.stringify(automation)}, ${JSON.stringify(value)}, ${
    checked === null ? "null" : checked ? "true" : "false"
  });`;
  (document.documentElement || document.head).appendChild(script);
  script.remove();
}

function setSelectValue(select: HTMLSelectElement, value: string): void {
  select.focus();
  const option = [...select.options].find((opt) => opt.value === value);
  if (option) option.selected = true;
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
  if (setter) setter.call(select, value);
  else select.value = value;
  select.dispatchEvent(new Event("input", { bubbles: true }));
  select.dispatchEvent(new Event("change", { bubbles: true }));
  select.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  notifyPageChange(select);
  select.blur();
}

function setNativeChecked(el: HTMLInputElement, checked: boolean): void {
  el.focus();
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "checked")?.set;
  if (setter) setter.call(el, checked);
  else el.checked = checked;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  notifyPageChange(el);
  el.blur();
}

/**
 * Address block expands after Country (`collapse: !addressRequired && !CountryId`).
 * State / Province appears only after GetStates fills `stateChoices` (`visible: length > 0`).
 */
async function waitForContactAddressAfterCountry(): Promise<void> {
  const deadline = Date.now() + CONTACT_ADDRESS_WAIT_MS;
  let sawAddress = false;

  while (Date.now() < deadline) {
    const line1 = contactAutomation("address-line1-textbox");
    if (line1 && isVisible(line1)) {
      sawAddress = true;
      const stateSelect = contactAutomation<HTMLSelectElement>("state-dropdown");
      if (stateSelect && isVisible(stateSelect) && selectOptionEntries(stateSelect).length > 0) {
        return;
      }
      // Address open but state still loading — keep waiting a bit.
      await sleep(150);
      continue;
    }
    await sleep(150);
  }

  if (!sawAddress) {
    console.warn("[bot] Ultipro contact — address fields did not expand after Country");
  }
}

/** Ensure Country is set, then wait for address (+ state options when applicable). */
async function ensureContactCountryThenAddress(): Promise<void> {
  const country = contactAutomation<HTMLSelectElement>("country-dropdown");
  if (!country || !isVisible(country)) return;

  const hadCountry = selectHasValue(country);
  if (!hadCountry) {
    fillSelectByPreference(
      country,
      [/united states/i, /^usa$/i, /^us$/i],
      { allowLast: true }
    );
  } else {
    // Editor just opened: re-trigger GetStates so State / Province options populate.
    country.dispatchEvent(new Event("change", { bubbles: true }));
  }

  if (!selectHasValue(country)) return;
  await waitForContactAddressAfterCountry();
}

function fillContactState(select: HTMLSelectElement, state: string): void {
  if (selectHasValue(select)) return;
  const match = state ? matchStateOption(select, state) : null;
  if (match) {
    setSelectValue(select, match.value);
    return;
  }
  if (controlIsRequired(select)) {
    fillSelectByPreference(select, [], { allowLast: true });
  }
}

function contactEditorFieldsComplete(): boolean {
  const checks: Array<HTMLInputElement | HTMLSelectElement | null> = [
    contactAutomation("prefix-dropdown"),
    contactAutomation("middle-name-textbox"),
    contactAutomation("primary-phone-number-textbox"),
    contactAutomation("country-dropdown"),
    contactAutomation("address-line1-textbox"),
    contactAutomation("city-textbox"),
    contactAutomation("state-dropdown"),
    contactAutomation("postal-code-textbox"),
  ];
  return !checks.some((el) => requiredVisibleEmpty(el));
}

function fillQuickApplyContact(profile: BotProfileDetail): void {
  const firstName = profile.firstName?.trim() ?? "";
  const lastName = profile.lastName?.trim() ?? "";
  const phone = registrationDetailsPhone(profile.phone?.trim() ?? "");
  const email = profile.email?.trim() ?? "";

  const first = byAutomation("quickapply-firstName-input");
  const last = byAutomation("quickapply-familyName-input");
  const phoneHost = byAutomation("quickapply-phoneNumber-input");
  const emailHost = byAutomation("quickapply-email-input");

  if (first && firstName && !ukgInputHasValue(first)) fillUkgInput(first, firstName);
  if (last && lastName && !ukgInputHasValue(last)) fillUkgInput(last, lastName);
  if (phoneHost && phone && !ukgInputHasValue(phoneHost)) fillUkgInput(phoneHost, phone);
  if (emailHost && email && !ukgInputHasValue(emailHost)) fillUkgInput(emailHost, email);
}

function quickApplyContactComplete(): boolean {
  const first = byAutomation("quickapply-firstName-input");
  const last = byAutomation("quickapply-familyName-input");
  const phone = byAutomation("quickapply-phoneNumber-input");
  if (!first && !last && !phone) return false;
  if (first && !ukgInputHasValue(first)) return false;
  if (last && !ukgInputHasValue(last)) return false;
  if (phone && !ukgInputHasValue(phone)) return false;
  return true;
}

const UKG_POINTER_SEQUENCE = [
  "pointerover",
  "pointerenter",
  "mouseover",
  "mouseenter",
  "pointerdown",
  "mousedown",
  "pointerup",
  "mouseup",
  "click",
] as const;

function elementCenter(el: Element): { x: number; y: number } | null {
  const r = el.getBoundingClientRect();
  if (r.width < 1 || r.height < 1) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function ukgPointerInit(
  el: Element,
  type: (typeof UKG_POINTER_SEQUENCE)[number]
): PointerEventInit & MouseEventInit {
  const center = elementCenter(el);
  const x = center?.x ?? 0;
  const y = center?.y ?? 0;
  return {
    bubbles: true,
    cancelable: true,
    composed: true,
    view: window,
    clientX: x,
    clientY: y,
    screenX: window.screenX + x,
    screenY: window.screenY + y,
    button: 0,
    buttons: type.includes("down") ? 1 : 0,
    detail: type === "click" || type === "mouseup" || type === "pointerup" ? 1 : 0,
    pointerId: 1,
    pointerType: "mouse",
    isPrimary: true,
    width: 1,
    height: 1,
  };
}

function dispatchUkgPointerClick(el: Element): void {
  for (const type of UKG_POINTER_SEQUENCE) {
    const EventClass = type.startsWith("pointer") || type === "click" ? PointerEvent : MouseEvent;
    el.dispatchEvent(new EventClass(type, ukgPointerInit(el, type)));
  }
}

function dispatchUkgKey(el: HTMLElement, key: string): void {
  const code = key === " " ? "Space" : key;
  const keyCode = key === "ArrowDown" ? 40 : key === "Enter" ? 13 : key === " " ? 32 : key === "Escape" ? 27 : 0;
  const opts: KeyboardEventInit = {
    key,
    code,
    keyCode,
    which: keyCode,
    bubbles: true,
    cancelable: true,
    composed: true,
  };
  el.dispatchEvent(new KeyboardEvent("keydown", opts));
  el.dispatchEvent(new KeyboardEvent("keyup", opts));
}

function ukgSelectIsOnScreen(select: HTMLElement): boolean {
  if (select.hidden) return false;
  const style = window.getComputedStyle(select);
  if (style.display === "none" || style.visibility === "hidden") return false;
  return select.getClientRects().length > 0;
}

async function trustedClickAt(el: HTMLElement): Promise<boolean> {
  el.scrollIntoView({ block: "center", inline: "nearest" });
  await sleep(120);
  const center = elementCenter(el);
  if (!center) return false;
  try {
    await requestRealMouseClick(center.x, center.y);
    return true;
  } catch {
    return false;
  }
}

/** Expand collapsed `ukg-accordion-panel` hosts (EEO, veteran, disability, questions). */
export async function expandUkgAccordions(): Promise<void> {
  let opened = 0;
  for (const panel of document.querySelectorAll<HTMLElement>("ukg-accordion-panel")) {
    const btn = deepQuerySelector<HTMLElement>(
      panel,
      "button.ukg-accordion-panel-button, button[aria-expanded]"
    );
    if (btn?.getAttribute("aria-expanded") === "true") continue;
    if (!btn && (panel.hasAttribute("active") || panel.getAttribute("aria-expanded") === "true")) {
      continue;
    }
    const target = btn ?? panel;
    target.scrollIntoView({ block: "center", inline: "nearest" });
    dispatchUkgPointerClick(target);
    opened += 1;
  }
  if (opened > 0) await sleep(400);
}

function ukgSelectDisplayedLabel(select: HTMLElement): string {
  return (
    select.querySelector(".ukg-select-value .ukg-select-option")?.textContent ??
    select.querySelector(".ukg-select-option")?.textContent ??
    select.querySelector(".ukg-select-text")?.textContent ??
    ""
  )
    .replace(/\s+/g, " ")
    .trim();
}

function ukgSelectHasValue(select: HTMLElement | null | undefined): boolean {
  if (!select) return false;
  const shown = ukgSelectDisplayedLabel(select);
  return shown.length > 0 && !/^choose/i.test(shown);
}

function ukgSelectIsRequired(select: HTMLElement): boolean {
  if (select.hasAttribute("required") || select.getAttribute("required") === "true") return true;
  const label = select.closest(".form-group")?.querySelector("label.control-label, label");
  return Boolean(label?.classList.contains("required"));
}

function closeUkgSelectPopover(): void {
  const active = document.activeElement;
  if (active instanceof HTMLElement) dispatchUkgKey(active, "Escape");
  dispatchUkgKey(document.body, "Escape");
}

function ukgSelectItemLabel(item: HTMLElement): string {
  return (item.querySelector(".inner-label")?.textContent ?? item.textContent ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

function presentedUkgSelectItems(): HTMLElement[] {
  const items: HTMLElement[] = [];
  for (const pop of document.querySelectorAll("ukg-interactive-popover.ukg-overlay-presented")) {
    items.push(...pop.querySelectorAll<HTMLElement>("ukg-select-item"));
    if (pop.shadowRoot) items.push(...pop.shadowRoot.querySelectorAll<HTMLElement>("ukg-select-item"));
  }
  return items;
}

async function waitForUkgSelectItems(timeoutMs: number): Promise<HTMLElement[]> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const items = presentedUkgSelectItems();
    if (items.length > 0) return items;
    await sleep(40);
  }
  return [];
}

type UkgSelectChoice = { value: string; label: string };

function ukgSelectChoices(select: HTMLElement): UkgSelectChoice[] {
  return [...select.querySelectorAll("ukg-select-option")].map((opt) => {
    const value = (opt.getAttribute("value") ?? "").trim();
    const label = (opt.getAttribute("label") ?? opt.textContent ?? "").replace(/\s+/g, " ").trim();
    return { value, label };
  });
}

function pickUkgChoice(
  choices: UkgSelectChoice[],
  prefer: Array<string | RegExp>
): UkgSelectChoice | undefined {
  const usable = choices.filter(({ value, label }) => {
    const text = label || value;
    return text.length > 0 && !/^choose/i.test(text);
  });
  const matches = (text: string) =>
    prefer.some((p) =>
      typeof p === "string"
        ? normalizeChoice(text).includes(normalizeChoice(p))
        : p.test(text)
    );
  return usable.find(({ value, label }) => matches(label) || matches(value)) ?? usable[usable.length - 1];
}

function setUkgSelectHostValue(select: HTMLElement, value: string): void {
  const proto = Object.getPrototypeOf(select) as object;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setter) setter.call(select, value);
  else {
    try {
      (select as HTMLElement & { value?: string }).value = value;
    } catch {
      /* ignore */
    }
  }
  if (value) select.setAttribute("value", value);
  select.dispatchEvent(
    new CustomEvent("ukgChange", {
      bubbles: true,
      composed: true,
      detail: { value },
    })
  );
}

async function ensureUkgSelectOnScreen(select: HTMLElement): Promise<boolean> {
  const deadline = Date.now() + 2000;
  while (Date.now() < deadline) {
    if (ukgSelectIsOnScreen(select)) return true;
    select.scrollIntoView({ block: "center", inline: "nearest" });
    await sleep(80);
  }
  return ukgSelectIsOnScreen(select);
}

/**
 * One gesture per attempt. Extra pointer/click sequences toggle UKG's overlay closed
 * (present on pointerdown, dismiss on the following click).
 */
async function openUkgSelectPopover(select: HTMLElement): Promise<HTMLElement[]> {
  if (presentedUkgSelectItems().length > 0) closeUkgSelectPopover();
  await sleep(80);

  if (!(await ensureUkgSelectOnScreen(select))) {
    console.log(
      "[bot] Ultipro ukg-select — trigger not on screen",
      select.getAttribute("name") ?? select.id
    );
    return [];
  }

  if (await trustedClickAt(select)) {
    const items = await waitForUkgSelectItems(2000);
    if (items.length > 0) return items;
  }

  const center = elementCenter(select);
  if (center) {
    select.focus();
    select.dispatchEvent(
      new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        composed: true,
        view: window,
        detail: 1,
        button: 0,
        clientX: center.x,
        clientY: center.y,
      })
    );
    const items = await waitForUkgSelectItems(800);
    if (items.length > 0) return items;
  }

  select.focus();
  dispatchUkgKey(select, "ArrowDown");
  return waitForUkgSelectItems(600);
}

async function fillUkgSelectByPreference(
  select: HTMLElement | null,
  prefer: Array<string | RegExp>
): Promise<boolean> {
  if (!select) return true;
  if (ukgSelectHasValue(select)) return true;

  const choice = pickUkgChoice(ukgSelectChoices(select), prefer);
  const items = await openUkgSelectPopover(select);
  if (items.length === 0) {
    if (choice?.value) {
      setUkgSelectHostValue(select, choice.value);
      await sleep(150);
      if (ukgSelectHasValue(select)) return true;
    }
    console.log(
      "[bot] Ultipro ukg-select — popover did not open",
      select.getAttribute("name") ?? select.id
    );
    return false;
  }

  const labeled = items
    .map((item) => ({ item, label: ukgSelectItemLabel(item) }))
    .filter(({ label }) => label.length > 0 && !/^choose/i.test(label));

  const match =
    labeled.find(({ label }) =>
      prefer.some((p) =>
        typeof p === "string"
          ? normalizeChoice(label).includes(normalizeChoice(p))
          : p.test(label)
      )
    ) ?? labeled[labeled.length - 1];

  if (!match) {
    closeUkgSelectPopover();
    return false;
  }

  const clickTarget =
    match.item.querySelector<HTMLElement>(
      ".inner-label, .ukg-single-select-inner-container, .single-select-wrapper"
    ) ?? match.item;

  if (!(await trustedClickAt(clickTarget))) {
    dispatchUkgPointerClick(clickTarget);
  }

  const waitUntil = Date.now() + 2000;
  while (Date.now() < waitUntil) {
    if (ukgSelectHasValue(select)) return true;
    await sleep(40);
  }

  if (choice?.value) {
    setUkgSelectHostValue(select, choice.value);
    await sleep(150);
  }
  if (!ukgSelectHasValue(select)) closeUkgSelectPopover();
  return ukgSelectHasValue(select);
}

async function fillAnySelect(
  el: HTMLElement | null,
  prefer: Array<string | RegExp>,
  opts: { allowLast?: boolean; skipIfHidden?: boolean } = {}
): Promise<boolean> {
  if (!el) return true;
  el.scrollIntoView({ block: "center", inline: "nearest" });
  const selectOpts = { allowLast: opts.allowLast !== false, skipIfHidden: opts.skipIfHidden };
  if (el instanceof HTMLSelectElement) {
    return fillSelectByPreference(el, prefer, selectOpts);
  }
  const innerSelect = el.matches("ukg-select, [data-tag-name='select']")
    ? el
    : el.querySelector<HTMLElement>("ukg-select, [data-tag-name='select'], select");
  if (innerSelect instanceof HTMLSelectElement) {
    return fillSelectByPreference(innerSelect, prefer, selectOpts);
  }
  if (innerSelect) return fillUkgSelectByPreference(innerSelect, prefer);
  return true;
}

function disabilityChoiceChecked(host: Element | null): boolean {
  if (!host) return false;
  if (host instanceof HTMLInputElement) return host.checked;
  if (host.getAttribute("checked") === "true") return true;
  const native = host.querySelector<HTMLInputElement>('input[type="radio"]');
  return Boolean(native?.checked);
}

function disabilityRadioFromHost(host: Element): HTMLInputElement | null {
  if (host instanceof HTMLInputElement && host.type === "radio") return host;
  return host.querySelector<HTMLInputElement>('input[type="radio"]');
}

function fillDisabilityStatus(): void {
  const no = byAutomation("disability-status-no");
  const yes = byAutomation("disability-status-yes");
  const decline = byAutomation("disability-status-decline");
  if (no || yes || decline) {
    if (
      disabilityChoiceChecked(no) ||
      disabilityChoiceChecked(yes) ||
      disabilityChoiceChecked(decline)
    ) {
      return;
    }
    const target = no ?? decline ?? yes;
    if (!target) return;
    target.scrollIntoView({ block: "center", inline: "nearest" });
    target.click();
    const native = disabilityRadioFromHost(target);
    if (native) setNativeChecked(native, true);
    return;
  }

  const disabilityRadios = [
    ...document.querySelectorAll<HTMLInputElement>('input[type="radio"][name="AreYouDisabled"]'),
  ];
  if (disabilityRadios.length > 0) {
    fillRadioByPreference(disabilityRadios, [
      /NotDisabled/i,
      /do not have a disability/i,
      /don't have/i,
      /do not have/i,
    ]);
  }
}

/** Fill contact / address fields. Country first so state options can load. */
export async function fillContactInformation(profile: BotProfileDetail): Promise<void> {
  if (isQuickApplyForm() && byAutomation("quickapply-firstName-input")) {
    fillQuickApplyContact(profile);
    return;
  }

  // Collapsed panel: Edit→Save at most once (make() may call this twice per tick).
  // Note: when collapsed, Save is often absent from the DOM — do not require save-button for skip.
  if (contactIsCollapsedReadonly()) {
    if (contactCollapsedSaveDone() || contactReadonlyLooksComplete()) {
      return;
    }
  }

  if (contactHasSaveWorkflow() || contactEditButton()) {
    const opened = await ensureContactEditing();
    if (!opened) {
      throw new Error("Ultipro contact editor did not open after Edit Contact Information");
    }
  }

  const phone = profile.phone?.trim() ?? "";
  const line1 = profile.addressLine1?.trim() ?? "";
  const line2 = "";
  const city = profile.city?.trim() ?? "";
  const state = profile.state?.trim() ?? "";
  const zip = profile.zipCode?.trim() ?? "";

  // Title: Mr. / Dr. / last — only when required.
  const prefix = contactAutomation<HTMLSelectElement>("prefix-dropdown");
  if (prefix && isVisible(prefix) && controlIsRequired(prefix) && !selectHasValue(prefix)) {
    fillSelectByPreference(prefix, [/^mr\.?$/i, /^dr\.?$/i], { allowLast: true });
  }

  // Middle name: profile has no middleName field — use NA when required/empty.
  const middleInput = contactAutomation<HTMLInputElement>("middle-name-textbox");
  if (
    middleInput &&
    isVisible(middleInput) &&
    !middleInput.readOnly &&
    !middleInput.disabled &&
    !inputHasValue(middleInput) &&
    controlIsRequired(middleInput)
  ) {
    fillInput(middleInput, "NA");
  }

  const phoneInput = contactAutomation<HTMLInputElement>("primary-phone-number-textbox");
  if (phoneInput && isVisible(phoneInput) && phone) {
    if (controlIsRequired(phoneInput) || !inputHasValue(phoneInput)) {
      fillInput(phoneInput, phone);
    }
  }

  await ensureContactCountryThenAddress();

  const address1 = contactAutomation<HTMLInputElement>("address-line1-textbox");
  if (address1 && isVisible(address1) && line1 && (controlIsRequired(address1) || !inputHasValue(address1))) {
    fillInput(address1, line1);
  }

  const address2 = contactAutomation<HTMLInputElement>("address-line2-textbox");
  if (address2 && isVisible(address2) && line2) {
    fillInput(address2, line2);
  }

  const cityInput = contactAutomation<HTMLInputElement>("city-textbox");
  if (cityInput && isVisible(cityInput) && city && (controlIsRequired(cityInput) || !inputHasValue(cityInput))) {
    fillInput(cityInput, city);
  }

  const stateSelect = contactAutomation<HTMLSelectElement>("state-dropdown");
  if (stateSelect && isVisible(stateSelect)) {
    // Options may still be loading after Country — wait once more if needed.
    if (selectOptionEntries(stateSelect).length === 0) {
      await waitForContactAddressAfterCountry();
    }
    const ready = contactAutomation<HTMLSelectElement>("state-dropdown");
    if (ready && isVisible(ready)) {
      fillContactState(ready, state);
    }
  }

  const postal = contactAutomation<HTMLInputElement>("postal-code-textbox");
  if (postal && isVisible(postal) && zip && (controlIsRequired(postal) || !inputHasValue(postal))) {
    fillInput(postal, zip);
  }

  if (contactSaveButton()) {
    const saved = await saveContactInformation();
    if (!saved) {
      throw new Error("Ultipro contact information Save did not complete");
    }
  }
}

function requiredVisibleEmpty(
  el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null
): boolean {
  if (!el || !isVisible(el)) return false;
  if (!controlIsRequired(el)) return false;
  if (el instanceof HTMLSelectElement) return !selectHasValue(el);
  return !inputHasValue(el as HTMLInputElement);
}

/** True when contact is saved / required fields filled (not left open mid-edit). */
export function contactInformationComplete(): boolean {
  if (isQuickApplyForm() && byAutomation("quickapply-firstName-input")) {
    return quickApplyContactComplete();
  }

  // Mid Edit→Save only when that workflow exists. Always-open address forms
  // (recruiting2 / addressRequired) keep phone visible with no Edit/Save —
  // treating that as mid-edit made contact "incomplete" forever.
  if (contactSaveButton()) return false;
  if (contactHasSaveWorkflow() && isContactEditing() && !contactEditButton()) {
    return false;
  }
  if (contactPanelHasError()) return false;

  // Collapsed (Edit pencil): complete after one successful Save, or when readonly looks filled.
  if (contactEditButton()) {
    if (contactCollapsedSaveDone()) return true;
    return contactReadonlyLooksComplete();
  }

  // Always-open address form (no Edit pencil).
  return contactEditorFieldsComplete();
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Calendar date `days` from today (local), as MM/DD/YYYY parts + ISO. */
function datePartsPlusDays(days: number): {
  month: string;
  day: string;
  year: string;
  iso: string;
} {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const month = pad2(d.getMonth() + 1);
  const day = pad2(d.getDate());
  const year = String(d.getFullYear());
  return { month, day, year, iso: `${year}-${month}-${day}` };
}

function availableStartDateRoot(): HTMLElement | null {
  const root = byAutomation("available-start-date-datepicker");
  return root && isVisible(root) ? root : null;
}

function availableStartDateParts(): {
  month: HTMLInputElement;
  day: HTMLInputElement;
  year: HTMLInputElement;
} | null {
  const root = availableStartDateRoot();
  if (!root) return null;

  const host =
    root.querySelector<HTMLElement>("ukg-date-input-text") ??
    root.querySelector<HTMLElement>('[data-tag-name="date-input-text"]');
  const scope: ParentNode = host?.shadowRoot ?? root;

  const month = scope.querySelector<HTMLInputElement>(
    '[data-automation="ukg-date-input-text-month"]'
  );
  const day = scope.querySelector<HTMLInputElement>(
    '[data-automation="ukg-date-input-text-day"]'
  );
  const year = scope.querySelector<HTMLInputElement>(
    '[data-automation="ukg-date-input-text-year"]'
  );
  if (!month || !day || !year) return null;
  return { month, day, year };
}

function availableStartDateHasValue(): boolean {
  const root = availableStartDateRoot();
  if (!root) return true;

  const ukg = root.querySelector<HTMLElement>('[data-automation="ukg-datepicker-input"]');
  const iso = (ukg?.getAttribute("data-date-value") ?? ukg?.getAttribute("value") ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return true;

  const parts = availableStartDateParts();
  if (!parts) return false;
  return (
    parts.month.value.trim().length > 0 &&
    parts.day.value.trim().length > 0 &&
    parts.year.value.trim().length >= 4
  );
}

function tabFrom(el: HTMLElement): void {
  el.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Tab", code: "Tab", keyCode: 9, bubbles: true })
  );
  el.dispatchEvent(
    new KeyboardEvent("keyup", { key: "Tab", code: "Tab", keyCode: 9, bubbles: true })
  );
}

/** Fill available start date (MM/DD/YYYY) via UKG date-input-text segments. */
async function fillAvailableStartDate(daysFromToday = 7): Promise<boolean> {
  const root = availableStartDateRoot();
  const parts = availableStartDateParts();
  if (!root || !parts) return true;

  const target = datePartsPlusDays(daysFromToday);
  root.scrollIntoView({ block: "center", inline: "nearest" });

  await typingText(parts.month, target.month, { blur: false });
  tabFrom(parts.month);
  await sleep(30);

  await typingText(parts.day, target.day, { blur: false });
  tabFrom(parts.day);
  await sleep(30);

  await typingText(parts.year, target.year, { blur: false });
  tabFrom(parts.year);
  parts.year.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  parts.year.blur();

  const ukg = root.querySelector<HTMLElement>('[data-automation="ukg-datepicker-input"]');
  if (ukg) {
    ukg.setAttribute("value", target.iso);
    ukg.setAttribute("data-date-value", target.iso);
    ukg.dispatchEvent(new Event("input", { bubbles: true }));
    ukg.dispatchEvent(new Event("change", { bubbles: true }));
  }

  await sleep(200);
  return availableStartDateHasValue();
}

/** Applicant source, employee referral No, available start date (+7 days). */
export async function fillApplicationMetaFields(): Promise<void> {
  const source = byAutomation<HTMLSelectElement>("applicant-source-dropdown");
  if (source && isVisible(source) && !selectHasValue(source)) {
    fillSelectByPreference(
      source,
      [/glassdoor/i, /indeed/i, /linkedin/i],
      { allowLast: true }
    );
  }

  const noReferral = byAutomation<HTMLInputElement>("no-employee-referral-radio");
  if (noReferral && isVisible(noReferral.closest(".radio") ?? noReferral) && !noReferral.checked) {
    noReferral.click();
    noReferral.dispatchEvent(new Event("change", { bubbles: true }));
  }

  await fillAvailableStartDate(7);
}

function findGenderSelect(): HTMLElement | null {
  return (
    byAutomation<HTMLElement>("country-questions-gender") ??
    document.querySelector<HTMLElement>("#Gender, ukg-select[name='Gender']")
  );
}

function findHispanicOriginSelect(): HTMLElement | null {
  return (
    byAutomation<HTMLElement>("country-questions-ethnic-origin") ??
    document.querySelector<HTMLElement>("#HispanicOrigin, ukg-select[name='isHispanic']")
  );
}

/** Quick apply Race is `#EthnicOrigin` (not HispanicOrigin). Classic apply uses `country-questions-race`. */
function findRaceSelect(): HTMLElement | null {
  return (
    byAutomation<HTMLElement>("country-questions-race") ??
    document.querySelector<HTMLElement>("ukg-select#EthnicOrigin, select#EthnicOrigin") ??
    document
      .querySelector("label[data-automation='ethnic-origin-question-label']")
      ?.closest(".form-group")
      ?.querySelector<HTMLElement>("ukg-select, select") ??
    null
  );
}

function findVeteranSelect(): HTMLElement | null {
  return (
    byAutomation<HTMLElement>("country-questions-us-federal-contractor") ??
    document.querySelector<HTMLElement>("#USFederalContractor")
  );
}

/** Voluntary Self-Identification / country questions. */
export async function fillCountryQuestions(): Promise<void> {
  await expandUkgAccordions();

  const countryOpts = { allowLast: true, skipIfHidden: false };

  await fillAnySelect(findGenderSelect(), [/\bmale\b/i, /\bman\b/i], countryOpts);
  await fillAnySelect(findHispanicOriginSelect(), [/not hispanic/i, /not latino/i], countryOpts);

  await sleep(250);
  const raceDeadline = Date.now() + 4000;
  let race = findRaceSelect();
  while (Date.now() < raceDeadline) {
    race = findRaceSelect();
    if (race && (isVisible(race) || hispanicOriginIsNotHispanic())) break;
    await sleep(100);
  }
  if (race || hispanicOriginIsNotHispanic()) {
    await fillAnySelect(findRaceSelect(), [/\bwhite\b/i], countryOpts);
  }

  await fillAnySelect(findVeteranSelect(), [/^no$/i, /not a/i], countryOpts);

  fillDisabilityStatus();
}

function anySelectHasValue(el: HTMLElement | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLSelectElement) return selectHasValue(el);
  const inner =
    el.matches("ukg-select, [data-tag-name='select']")
      ? el
      : el.querySelector<HTMLElement>("ukg-select, [data-tag-name='select'], select");
  if (inner instanceof HTMLSelectElement) return selectHasValue(inner);
  if (inner) return ukgSelectHasValue(inner);
  return ukgSelectHasValue(el);
}

function anySelectIsRequired(el: HTMLElement | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLSelectElement) return controlIsRequired(el);
  const inner =
    el.matches("ukg-select, [data-tag-name='select']")
      ? el
      : el.querySelector<HTMLElement>("ukg-select, [data-tag-name='select'], select");
  if (inner instanceof HTMLSelectElement) return controlIsRequired(inner);
  if (inner) return ukgSelectIsRequired(inner);
  return ukgSelectIsRequired(el);
}

function countryQuestionDeclined(select: Element | null): boolean {
  if (!select) return false;
  const group = select.closest(".form-group");
  const box =
    group?.querySelector<HTMLInputElement>(
      'input[type="checkbox"][data-automation$="-decline-checkbox"], input[type="checkbox"][data-automation*="decline"]'
    ) ?? null;
  return Boolean(box?.checked);
}

function hispanicOriginIsNotHispanic(): boolean {
  const hispanic = findHispanicOriginSelect();
  if (!hispanic) return false;
  if (hispanic instanceof HTMLSelectElement) {
    const text = hispanic.selectedOptions[0]?.textContent ?? hispanic.value;
    return /not hispanic|not latino/i.test(text) || hispanic.value === "No";
  }
  const text = hispanic.textContent ?? "";
  return /not hispanic|not latino/i.test(text) || hispanic.getAttribute("value") === "No";
}

function countrySelectAnswered(
  select: HTMLElement | null,
  opts?: { evenIfHidden?: boolean }
): boolean {
  if (!select) return true;
  if (anySelectHasValue(select)) return true;
  if (countryQuestionDeclined(select)) return true;
  if (!anySelectIsRequired(select) && !opts?.evenIfHidden) return true;
  if (
    !opts?.evenIfHidden &&
    !isVisible(select) &&
    !isVisible(select.closest(".form-group") ?? select)
  ) {
    return true;
  }
  return false;
}

export function countryQuestionsComplete(): boolean {
  if (!countrySelectAnswered(findGenderSelect())) return false;
  if (!countrySelectAnswered(findHispanicOriginSelect())) return false;
  if (!countrySelectAnswered(findVeteranSelect())) return false;

  if (hispanicOriginIsNotHispanic()) {
    const race = findRaceSelect();
    if (!race || !countrySelectAnswered(race, { evenIfHidden: true })) return false;
  }

  const disabilityHosts = [
    byAutomation("disability-status-yes"),
    byAutomation("disability-status-no"),
    byAutomation("disability-status-decline"),
  ].filter((el): el is HTMLElement => Boolean(el));
  if (disabilityHosts.length > 0 && !disabilityHosts.some(disabilityChoiceChecked)) {
    const named = [
      ...document.querySelectorAll<HTMLInputElement>('input[type="radio"][name="AreYouDisabled"]'),
    ];
    if (named.length === 0 || !named.some((r) => r.checked)) return false;
  }

  return true;
}

export type UltiproQuestionControl = "radio" | "textarea" | "text";

export interface UltiproQuestion {
  id: string;
  label: string;
  control: UltiproQuestionControl;
  element: HTMLElement;
  required: boolean;
}

/**
 * UltiPro ships inactive KO template copies (`stopBindings`) inside each
 * question row. Those still contain radios/textareas — ignore them so text
 * questions are not misclassified as multiple-choice.
 */
function isInStoppedTemplate(el: Element): boolean {
  return el.closest('[data-bind*="stopBindings"]') != null;
}

function questionRadios(container: HTMLElement): HTMLInputElement[] {
  return [
    ...container.querySelectorAll<HTMLInputElement>(
      '[data-automation="multiple-choice-response"], input[type="radio"]'
    ),
  ].filter((el) => !isInStoppedTemplate(el));
}

function questionTextarea(container: HTMLElement): HTMLTextAreaElement | null {
  return (
    [...container.querySelectorAll<HTMLTextAreaElement>(
      '[data-automation="text-response"], textarea'
    )].find((el) => !isInStoppedTemplate(el) && isVisible(el)) ??
    [...container.querySelectorAll<HTMLTextAreaElement>(
      '[data-automation="text-response"], textarea'
    )].find((el) => !isInStoppedTemplate(el)) ??
    null
  );
}

function questionNumeric(container: HTMLElement): HTMLInputElement | null {
  return (
    [...container.querySelectorAll<HTMLInputElement>(
      '[data-automation="numeric-response"]'
    )].find((el) => !isInStoppedTemplate(el) && isVisible(el)) ??
    [...container.querySelectorAll<HTMLInputElement>(
      '[data-automation="numeric-response"]'
    )].find((el) => !isInStoppedTemplate(el)) ??
    null
  );
}

function questionTitle(element: HTMLElement, index: number): string {
  const titles = [
    ...element.querySelectorAll<HTMLElement>(
      '[data-automation="question-title"], [data-automation="application-question-title"]'
    ),
  ].filter((el) => !isInStoppedTemplate(el));
  const label =
    titles.find((el) => (el.textContent ?? "").trim().length > 0)?.textContent?.trim() ||
    [...element.querySelectorAll<HTMLElement>("label.control-label")]
      .filter((el) => !isInStoppedTemplate(el))
      .find((el) => (el.textContent ?? "").trim().length > 0)
      ?.textContent?.trim();
  return label || `Question ${index + 1}`;
}

function questionIdFromElement(el: HTMLElement, index: number, label: string): string {
  const textarea = questionTextarea(el);
  const numeric = questionNumeric(el);
  const radios = questionRadios(el);
  const named = textarea?.id || numeric?.id || radios[0]?.name || radios[0]?.id;
  if (named) return `ultipro-q:${named}`;
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
  return `ultipro-q:${index}:${slug || "question"}`;
}

function collectQuestionFromElement(
  element: HTMLElement,
  index: number,
  out: UltiproQuestion[]
): void {
  const label = questionTitle(element, index);

  const radios = questionRadios(element);
  const textarea = questionTextarea(element);
  const numeric = questionNumeric(element);

  let control: UltiproQuestionControl = "text";
  if (radios.length > 0) control = "radio";
  else if (textarea) control = "textarea";
  else if (numeric) control = "text";
  else return;

  const requiredLabel = [...element.querySelectorAll("label.control-label.required")].some(
    (el) => !isInStoppedTemplate(el)
  );
  const required =
    requiredLabel ||
    radios.some((r) => r.required) ||
    Boolean(textarea?.required) ||
    Boolean(numeric?.required);

  out.push({
    id: questionIdFromElement(element, index, label),
    label,
    control,
    element,
    required,
  });
}

/** Application knockout / screening questions (not EEO / contact). */
export function applicationQuestions(): UltiproQuestion[] {
  const out: UltiproQuestion[] = [];
  const seen = new Set<HTMLElement>();

  const knockout = [
    ...document.querySelectorAll<HTMLElement>('[data-automation="application-knockout-question"]'),
  ];
  knockout.forEach((element, index) => {
    if (!isVisible(element)) return;
    seen.add(element);
    collectQuestionFromElement(element, index, out);
  });

  const quickTitles = [
    ...document.querySelectorAll<HTMLElement>('[data-automation="application-question-title"]'),
  ];
  quickTitles.forEach((title, index) => {
    const element = title.closest<HTMLElement>(".form-group") ?? title.parentElement;
    if (!element || seen.has(element) || isInStoppedTemplate(title)) return;
    seen.add(element);
    collectQuestionFromElement(element, knockout.length + index, out);
  });

  return out;
}

export function extractRadioOptions(container: HTMLElement): string[] {
  const labels: string[] = [];
  for (const input of questionRadios(container)) {
    const text =
      input.closest("label")?.querySelector(".radio-text")?.textContent?.trim() ||
      input.closest("label")?.innerText?.trim() ||
      "";
    if (text && !labels.includes(text)) labels.push(text);
  }
  return labels;
}

export function questionHasValue(question: UltiproQuestion): boolean {
  if (question.control === "radio") {
    return questionRadios(question.element).some((r) => r.checked);
  }
  const textarea = questionTextarea(question.element);
  if (textarea) return textarea.value.trim().length > 0;
  const numeric = questionNumeric(question.element);
  return (numeric?.value ?? "").trim().length > 0;
}

export function fillQuestionRadio(container: HTMLElement, answer: string): boolean {
  const needle = normalizeChoice(answer);
  if (!needle) return false;
  const inputs = questionRadios(container);
  const match =
    inputs.find((input) => {
      const text =
        input.closest("label")?.querySelector(".radio-text")?.textContent?.trim() ||
        input.closest("label")?.innerText?.trim() ||
        "";
      const n = normalizeChoice(text);
      return n === needle || n.includes(needle) || needle.includes(n);
    }) ?? null;
  if (!match) return false;
  match.click();
  match.dispatchEvent(new Event("change", { bubbles: true }));
  return match.checked;
}

export function fillQuestionText(container: HTMLElement, answer: string): boolean {
  const textarea = questionTextarea(container);
  if (textarea) {
    // Knockout TextResponse uses value + valueUpdate — focus/input/change/blur.
    textarea.scrollIntoView({ block: "center", inline: "nearest" });
    textarea.focus();
    setNativeValue(textarea, answer);
    textarea.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true }));
    textarea.dispatchEvent(new Event("change", { bubbles: true }));
    textarea.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    textarea.blur();
    const host = textarea.closest("ukg-textarea");
    if (host instanceof HTMLElement) {
      host.setAttribute("value", answer);
      try {
        (host as HTMLElement & { value?: string }).value = answer;
      } catch {
        /* ignore */
      }
    }
    return textarea.value.trim().length > 0;
  }

  const numeric = questionNumeric(container);
  if (numeric) return fillInput(numeric, answer);
  return false;
}

export function metaFieldsComplete(): boolean {
  const source = byAutomation<HTMLSelectElement>("applicant-source-dropdown");
  if (source && isVisible(source) && controlIsRequired(source) && !selectHasValue(source)) {
    return false;
  }

  const referralRoot = byAutomation("employee-referral");
  if (referralRoot && isVisible(referralRoot)) {
    const no = byAutomation<HTMLInputElement>("no-employee-referral-radio");
    const yes = byAutomation<HTMLInputElement>("yes-employee-referral-radio");
    if (!no?.checked && !yes?.checked) return false;
  }

  const startLabel = byAutomation("start-date-label");
  if (
    startLabel &&
    isVisible(startLabel) &&
    (startLabel.classList.contains("required") || availableStartDateRoot() != null) &&
    !availableStartDateHasValue()
  ) {
    return false;
  }

  return true;
}

export function isSubmitButtonEnabled(): boolean {
  const btn = findSubmitApplicationButton();
  if (!btn) return false;
  if (btn.hasAttribute("disabled") || btn.getAttribute("aria-disabled") === "true") return false;
  if (btn.classList.contains("ukg-button-disabled") || btn.classList.contains("btn-disabled")) {
    return false;
  }
  const native = btn.querySelector<HTMLButtonElement>("button.ukg-button-native, button");
  if (native?.disabled) return false;
  return true;
}

/** Submit in progress (`btn-loading` / spinner on Submit). */
export function isSubmitApplicationLoading(): boolean {
  const btn = findSubmitApplicationButton();
  if (!btn) return false;
  if (btn.classList.contains("btn-loading") || btn.hasAttribute("ukg-in-progress")) return true;
  const spinner = btn.querySelector<HTMLElement>("i.fa-spinner, .btn-spinner, .fa-spin");
  return spinner != null && isVisible(spinner);
}

/** Click Submit (`[data-automation="btn-submit"]`). */
export function clickSubmitApplication(): boolean {
  const btn = findSubmitApplicationButton();
  if (!btn || !isSubmitButtonEnabled() || isSubmitApplicationLoading()) return false;
  btn.scrollIntoView({ block: "center", inline: "nearest" });
  btn.click();
  return true;
}

/** Post-submit modal: save document changes to candidate presence. */
export function hasAttachmentsChangedModal(): boolean {
  const modal = document.getElementById("AttachmentsChangedModal");
  if (!modal || !isVisible(modal)) return false;
  return (
    modal.querySelector('[data-automation="attachments-modal-yes"]') != null ||
    modal.querySelector('[data-automation="attachments-modal-text"]') != null
  );
}

/** Click Yes on `#AttachmentsChangedModal`. */
export function clickAttachmentsChangedModalYes(): boolean {
  const modal = document.getElementById("AttachmentsChangedModal");
  const btn: HTMLElement | null =
    modal?.querySelector('[data-automation="attachments-modal-yes"]') ??
    byAutomation("attachments-modal-yes");
  if (!btn || !isVisible(btn)) return false;
  btn.scrollIntoView({ block: "center", inline: "nearest" });
  btn.click();
  return true;
}
