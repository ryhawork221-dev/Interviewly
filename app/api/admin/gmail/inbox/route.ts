import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/google/adminSession";
import { listInboxEmails, loadStoredAccount } from "@/lib/google/gmail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Webhook-classified inbox rows (not live Gmail API polling). */
export async function GET(request: Request): Promise<Response> {
  const { isAdmin } = await getAdminSession();
  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const account = await loadStoredAccount();
  if (!account) {
    return NextResponse.json({ connected: false, emails: [] });
  }

  const url = new URL(request.url);
  const limit = Number(url.searchParams.get("limit") ?? 40);
  const since = url.searchParams.get("since") ?? undefined;

  try {
    const emails = await listInboxEmails(limit, since);
    return NextResponse.json({
      connected: true,
      email: account.email,
      emails,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to load inbox";
    return NextResponse.json(
      { connected: true, email: account.email, emails: [], error: message },
      { status: 502 }
    );
  }
}
