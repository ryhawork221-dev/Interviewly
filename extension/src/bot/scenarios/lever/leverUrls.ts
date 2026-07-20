/** DOM-free Lever URL helpers (usable from content script and side panel). */

/**
 * Company-site thank-you redirect after Lever submit
 * (e.g. standtogether.org/...?LeverAppId=…).
 */
export function isLeverExternalSuccessUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (/jobs\.lever\.co$/i.test(parsed.hostname)) return false;
    return parsed.searchParams.has("LeverAppId") || parsed.searchParams.has("leverAppId");
  } catch {
    return /[?&]LeverAppId=/i.test(url);
  }
}
