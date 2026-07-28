import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/google/adminSession";
import { loadStoredAccount, stopWatch } from "@/lib/google/gmail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Admin: stop Gmail users.watch push notifications. */
export async function POST(): Promise<Response> {
  const { isAdmin } = await getAdminSession();
  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const account = await loadStoredAccount();
  if (!account) {
    return NextResponse.json({ error: "Gmail not connected" }, { status: 400 });
  }

  try {
    await stopWatch();
    return NextResponse.json({ ok: true });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to stop watch";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
