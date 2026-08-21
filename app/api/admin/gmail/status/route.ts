import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/google/adminSession";
import {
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
  const accounts = rawAccounts.map((account) => {
    const watch = getWatchStatus(account);
    return {
      email: account.email,
      updatedAt: account.updatedAt ?? null,
      refreshToken: getRefreshTokenExpiryInfo(account),
      watch: {
        historyId: watch.historyId,
        watchExpiryDate: watch.watchExpiryDate
          ? watch.watchExpiryDate.toISOString()
          : null,
        classifyFilters: watch.classifyFilters,
      },
    };
  });

  const primary = accounts[0] ?? null;

  return NextResponse.json({
    connected: accounts.length > 0,
    accounts,
    email: primary?.email ?? null,
    updatedAt: primary?.updatedAt ?? null,
    refreshToken: primary?.refreshToken ?? null,
    watch: primary?.watch ?? {
      historyId: null,
      watchExpiryDate: null,
      classifyFilters: getWatchStatus(null).classifyFilters,
    },
    scopeHint:
      "Reconnect after deploy if labels fail — OAuth now requires gmail.modify.",
  });
}
