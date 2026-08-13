import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/google/adminSession";
import {
  ensureRefreshTokenObtainedAt,
  getRefreshTokenExpiryInfo,
  getWatchStatus,
  listStoredAccounts,
} from "@/lib/google/gmail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const { isAdmin } = await getAdminSession();
  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const rawAccounts = await listStoredAccounts();
  const accounts = await Promise.all(
    rawAccounts.map(async (raw) => {
      const account = await ensureRefreshTokenObtainedAt(raw);
      const watch = getWatchStatus(account);
      return {
        email: account.email,
        updatedAt: account.updatedAt ?? null,
        refreshToken: getRefreshTokenExpiryInfo(account),
        watch: {
          historyId: watch.historyId,
          watchExpiration: watch.watchExpiration,
          watchExpirationIso: watch.watchExpiration
            ? new Date(watch.watchExpiration).toISOString()
            : null,
          classifyFilters: watch.classifyFilters,
        },
      };
    })
  );

  const primary = accounts[0] ?? null;

  return NextResponse.json({
    connected: accounts.length > 0,
    accounts,
    // Legacy single-account fields (first mailbox) for older clients.
    email: primary?.email ?? null,
    updatedAt: primary?.updatedAt ?? null,
    refreshToken: primary?.refreshToken ?? null,
    watch: primary?.watch ?? {
      historyId: null,
      watchExpiration: null,
      watchExpirationIso: null,
      classifyFilters: getWatchStatus(null).classifyFilters,
    },
    scopeHint:
      "Reconnect after deploy if labels fail — OAuth now requires gmail.modify.",
  });
}
