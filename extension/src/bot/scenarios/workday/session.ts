/** Per-host Workday account-created flag (sessionStorage). */
function accountCreatedKey(): string {
  return `botApply.workday.accountCreated.${location.hostname}`;
}

export function isWorkdayAccountCreated(): boolean {
  try {
    return window.sessionStorage.getItem(accountCreatedKey()) === "1";
  } catch {
    return false;
  }
}

export function setWorkdayAccountCreated(created: boolean): void {
  try {
    if (created) window.sessionStorage.setItem(accountCreatedKey(), "1");
    else window.sessionStorage.removeItem(accountCreatedKey());
    console.log("[bot] workday session accountCreated", { created, host: location.hostname });
  } catch {
    /* ignore */
  }
}
