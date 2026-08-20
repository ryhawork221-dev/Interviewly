import { NextResponse } from "next/server";
import { collections, getDb } from "@/lib/db";
import { getGmailInboxSession } from "@/lib/google/adminSession";
import {
  extractEmailAddress,
  listAccessibleMailboxProfiles,
  setInboxMessagesRead,
  type ProcessedGmailMessage,
} from "@/lib/google/gmail";
import type { UserAccessFields } from "@/lib/userAccess";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Mark webhook inbox message(s) read or unread. */
export async function POST(request: Request): Promise<Response> {
  const { email: sessionEmail, isAdmin, isBidder } = await getGmailInboxSession();
  if (!sessionEmail) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isAdmin && !isBidder) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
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
      messageIds = body.messageIds.filter((id): id is string => typeof id === "string" && Boolean(id.trim()));
    } else if (typeof body.messageId === "string") {
      messageIds = [body.messageId.trim()].filter(Boolean);
    }
    read = body.read !== false;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (messageIds.length === 0) {
    return NextResponse.json({ error: "messageIds required" }, { status: 400 });
  }

  let allowedIds = [...new Set(messageIds.map((id) => id.trim()).filter(Boolean))];
  if (!isAdmin) {
    const db = await getDb();
    const user = (await db.collection(collections.users).findOne({
      email: sessionEmail,
    })) as UserAccessFields | null;
    const mailboxes = user ? await listAccessibleMailboxProfiles(user) : [];
    const allowedTos = new Set(mailboxes.map((row) => row.email));
    if (allowedTos.size === 0) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const rows = await db
      .collection<ProcessedGmailMessage>(collections.gmailProcessedMessages)
      .find({ _id: { $in: allowedIds } })
      .project({ _id: 1, to: 1 })
      .toArray();
    allowedIds = rows
      .filter((row) => {
        const to = extractEmailAddress(String(row.to ?? ""));
        return Boolean(to && allowedTos.has(to));
      })
      .map((row) => row._id);
    if (allowedIds.length === 0) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  try {
    const updated = await setInboxMessagesRead(allowedIds, read);
    return NextResponse.json({ ok: true, updated, read, messageIds: allowedIds });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to update read state";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
