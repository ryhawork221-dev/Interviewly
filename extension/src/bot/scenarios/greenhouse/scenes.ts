import { DEFAULT_SCENES, type Scene } from "../../types";
import { looksUnreachable } from "../base";
import { bodyText, getForm, hasEmailVerification } from "./dom";
import { GREENHOUSE_SCENES } from "./scenes/constants";

/** Post-submit redirect, e.g. …/embed/job_app/confirmation?for=…&token=… */
function isConfirmationUrl(): boolean {
  try {
    const { pathname } = new URL(location.href);
    return /\/confirmation\/?$/i.test(pathname) || /\/job_app\/confirmation/i.test(pathname);
  } catch {
    return /\/confirmation/i.test(location.pathname);
  }
}

function isSuccessPage(): boolean {
  if (isConfirmationUrl()) return true;
  const text = bodyText();
  return (
    /thank you for applying/i.test(text) &&
    /your application has been received|application has been received/i.test(text)
  );
}

/** Inactive board redirect: /embed/job_board?for=…&error=true */
function isClosedUrl(): boolean {
  try {
    return new URL(location.href).searchParams.get("error") === "true";
  } catch {
    return /[?&]error=true(?:&|$|#)/i.test(location.href);
  }
}

/** Job removed / posting no longer available (Greenhouse 404 or explicit closed copy). */
function isClosedPage(): boolean {
  if (isClosedUrl()) return true;

  const errorMessage = document.querySelector(".error-message");
  if (errorMessage && /page not found|no longer active/i.test(errorMessage.textContent ?? "")) {
    return true;
  }

  const text = bodyText();
  return (
    /no longer accepting applications|this (job|posting) is closed|position (has been )?closed/i.test(text) ||
    /sorry,\s*but we can['']?t find that page/i.test(text) ||
    /can['']?t find that page/i.test(text) ||
    /job board you were viewing is no longer active/i.test(text)
  );
}

export function detectScene(): Scene {
  if (looksUnreachable()) {
    return DEFAULT_SCENES.unreachable;
  }

  if (isSuccessPage()) {
    return DEFAULT_SCENES.success;
  }

  // Job closed / posting removed.
  if (isClosedPage()) {
    return DEFAULT_SCENES.closed;
  }

  // Post-submit email verification (security code inputs).
  if (hasEmailVerification()) {
    return GREENHOUSE_SCENES.emailVerification;
  }

  // Application form present.
  if (getForm()) {
    return GREENHOUSE_SCENES.form;
  }

  return DEFAULT_SCENES.unknown;
}
