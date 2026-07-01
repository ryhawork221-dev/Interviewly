import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/google/adminSession";
import { listRecentMessages, loadStoredAccount } from "@/lib/google/gmail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const { isAdmin } = await getAdminSession();
  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const account = await loadStoredAccount();
  if (!account) {
    return NextResponse.json({ connected: false, messages: [] });
  }

  try {
    const messages = await listRecentMessages(3);
    return NextResponse.json({ connected: true, email: account.email, messages });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to fetch Gmail messages";
    return NextResponse.json({ connected: true, email: account.email, error: message }, { status: 502 });
  }
}
