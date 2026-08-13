import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/google/adminSession";
import { listInboxEmails, listStoredAccounts } from "@/lib/google/gmail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Webhook-classified inbox rows (not live Gmail API polling). */
export async function GET(request: Request): Promise<Response> {
  const { isAdmin } = await getAdminSession();
  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const accounts = await listStoredAccounts();
  if (accounts.length === 0) {
    return NextResponse.json({ connected: false, emails: [], accounts: [] });
  }

  const url = new URL(request.url);
  const limit = Number(url.searchParams.get("limit") ?? 40);
  const since = url.searchParams.get("since") ?? undefined;
  const monitor = url.searchParams.get("monitor") ?? undefined;

  try {
    const emails = await listInboxEmails(limit, since, monitor);
    return NextResponse.json({
      connected: true,
      email: monitor ?? accounts[0]?.email ?? null,
      accounts: accounts.map((a) => a.email),
      emails,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to load inbox";
    return NextResponse.json(
      {
        connected: true,
        email: monitor ?? accounts[0]?.email ?? null,
        accounts: accounts.map((a) => a.email),
        emails: [],
        error: message,
      },
      { status: 502 }
    );
  }
}
