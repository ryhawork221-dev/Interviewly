import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/google/adminSession";
import { disconnectAccount, loadStoredAccount, stopWatch } from "@/lib/google/gmail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const { isAdmin } = await getAdminSession();
  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let email = "";
  try {
    const body = (await request.json()) as { email?: unknown };
    if (typeof body.email === "string") email = body.email.trim();
  } catch {
    // empty body
  }

  if (!email) {
    const fallback = await loadStoredAccount();
    email = fallback?.email ?? "";
  }
  if (!email) {
    return NextResponse.json({ error: "Account email is required" }, { status: 400 });
  }

  try {
    await stopWatch(email);
  } catch {
    // Account may already have watch stopped or tokens revoked.
  }
  await disconnectAccount(email);
  return NextResponse.json({ ok: true, email });
}
