// Ensures a content script initializes at most once per page, even if the same
// file is injected more than once (executeScript can re-run an already-present
// script). The flag lives on `window`, shared by every injected copy.
export function runOnce(flag: string, fn: () => void): void {
  const store = window as unknown as Record<string, boolean>;
  if (store[flag]) return;
  store[flag] = true;
  fn();
}
