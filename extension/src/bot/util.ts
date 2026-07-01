// Shared, dependency-free helpers usable from anywhere in the bot content script.

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
