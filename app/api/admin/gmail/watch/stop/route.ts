import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/google/adminSession";
import { loadStoredAccount, stopWatch } from "@/lib/google/gmail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Admin: stop Gmail users.watch push notifications. */
export async function POST(request: Request): Promise<Response> {
  const { isAdmin } = await getAdminSession();
  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let accountEmail: string | undefined;
  try {
    const body = (await request.json()) as { email?: unknown };
    if (typeof body.email === "string" && body.email.trim()) {
      accountEmail = body.email.trim();
    }
  } catch {
    // empty body
  }

  const account = await loadStoredAccount(accountEmail);
  if (!account) {
    return NextResponse.json({ error: "Gmail not connected" }, { status: 400 });
  }

  try {
    await stopWatch(account.email);
    return NextResponse.json({ ok: true, email: account.email });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to stop watch";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
