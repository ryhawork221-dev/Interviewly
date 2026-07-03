// Workday Careers DOM helpers (myworkdayjobs.com).

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function inputByAutomationId(id: string): HTMLInputElement | null {
  const el = document.querySelector<HTMLInputElement>(`input[data-automation-id="${id}"]`);
  return el instanceof HTMLInputElement ? el : null;
}

/** Set a native input value so React's onChange fires. */
export function setNativeValue(el: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

export function fillAutomationInput(id: string, value: string): boolean {
  const el = inputByAutomationId(id);
  if (!el) return false;
  el.focus();
  setNativeValue(el, value);
  el.blur();
  return el.value.trim().length > 0;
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

export function clickAutomationButton(id: string): boolean {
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

export function createAccountFormValid(): boolean {
  return (
    automationInputHasValue("email") &&
    automationInputHasValue("password") &&
    automationInputHasValue("verifyPassword") &&
    automationCheckboxChecked("createAccountCheckbox")
  );
}

export function signInFormValid(): boolean {
  return automationInputHasValue("email") && automationInputHasValue("password");
}

export function hasUploadResumePage(): boolean {
  return Boolean(
    document.querySelector('[data-automation-id="applyFlowAutoFillPage"]') ??
      document.querySelector('[data-automation-id="resumeUpload"]')
  );
}

export function hasAlreadyAppliedPage(): boolean {
  return Boolean(document.querySelector('[data-automation-id="alreadyAppliedPage"]'));
}

/** Attach resume PDF to Workday autofill upload input. */
export function attachWorkdayResume(dataBase64: string, filename: string): boolean {
  const input = document.querySelector<HTMLInputElement>(
    'input[data-automation-id="file-upload-input-ref"]'
  );
  if (!(input instanceof HTMLInputElement)) return false;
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

/** True when Workday shows a successfully uploaded resume file. */
export function resumeUploadComplete(): boolean {
  if (document.querySelector('[data-automation-id="file-upload-successful"]')) return true;
  const name = document.querySelector('[data-automation-id="file-upload-item-name"]');
  return (name?.textContent ?? "").trim().length > 0;
}
