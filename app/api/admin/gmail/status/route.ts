import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/google/adminSession";
import {
  ensureRefreshTokenObtainedAt,
  getRefreshTokenExpiryInfo,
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

  return NextResponse.json({
    connected: Boolean(account),
    email: account?.email ?? null,
    updatedAt: account?.updatedAt ?? null,
    refreshToken,
  });
}
