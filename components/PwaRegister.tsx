"use client";

import { useEffect } from "react";

/**
 * Registers the service worker so Chromium can treat the site as installable (with manifest).
 */
export function PwaRegister() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
  }, []);
  return null;
}
