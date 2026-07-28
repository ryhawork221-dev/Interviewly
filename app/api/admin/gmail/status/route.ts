import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/google/adminSession";
import {
  ensureRefreshTokenObtainedAt,
  getRefreshTokenExpiryInfo,
  getWatchStatus,
  loadStoredAccount,
} from "@/lib/google/gmail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const { isAdmin } = await getAdminSession();
  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const raw = await loadStoredAccount();
  const account = raw ? await ensureRefreshTokenObtainedAt(raw) : null;
  const refreshToken = account ? getRefreshTokenExpiryInfo(account) : null;
  const watch = getWatchStatus(account);

  return NextResponse.json({
    connected: Boolean(account),
    email: account?.email ?? null,
    updatedAt: account?.updatedAt ?? null,
    refreshToken,
    watch: {
      historyId: watch.historyId,
      watchExpiration: watch.watchExpiration,
      watchExpirationIso: watch.watchExpiration
        ? new Date(watch.watchExpiration).toISOString()
        : null,
      classifyFilters: watch.classifyFilters,
    },
    scopeHint:
      "Reconnect after deploy if labels fail — OAuth now requires gmail.modify.",
  });
}
