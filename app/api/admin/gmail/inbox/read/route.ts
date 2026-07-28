import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/google/adminSession";
import { loadStoredAccount, setInboxMessagesRead } from "@/lib/google/gmail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Admin: mark webhook inbox message(s) read or unread. */
export async function POST(request: Request): Promise<Response> {
  const { isAdmin } = await getAdminSession();
  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const account = await loadStoredAccount();
  if (!account) {
    return NextResponse.json({ error: "Gmail not connected" }, { status: 400 });
  }

  let messageIds: string[] = [];
  let read = true;
  try {
    const body = (await request.json()) as {
      messageIds?: unknown;
      messageId?: unknown;
      read?: unknown;
    };
    if (Array.isArray(body.messageIds)) {
      messageIds = body.messageIds.filter((id): id is string => typeof id === "string");
    } else if (typeof body.messageId === "string") {
      messageIds = [body.messageId];
    }
    read = body.read !== false;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (messageIds.length === 0) {
    return NextResponse.json({ error: "messageIds required" }, { status: 400 });
  }

  try {
    const updated = await setInboxMessagesRead(messageIds, read);
    return NextResponse.json({ ok: true, updated, read, messageIds });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to update read state";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
