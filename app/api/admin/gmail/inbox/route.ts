import { NextResponse } from "next/server";
import { collections, getDb } from "@/lib/db";
import { getGmailInboxSession } from "@/lib/google/adminSession";
import {
  extractEmailAddress,
  listAccessibleMailboxProfiles,
  listInboxEmails,
  listStoredAccounts,
} from "@/lib/google/gmail";
import type { UserAccessFields } from "@/lib/userAccess";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function searchParamList(url: URL, name: string): string[] {
  const raw = [...url.searchParams.getAll(name), ...url.searchParams.getAll(`${name}[]`)];
  return [...new Set(raw.flatMap((value) => value.split(",")).map((part) => part.trim()).filter(Boolean))];
}

function normalizeEmails(values: string[]): string[] {
  return [
    ...new Set(
      values
        .map((value) => extractEmailAddress(value) || value.trim().toLowerCase())
        .filter(Boolean)
    ),
  ];
}

function parsePositiveInt(value: string | null, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

type InboxPayload = {
  connected: boolean;
  email: string | null;
  accounts: string[];
  mailboxes: Awaited<ReturnType<typeof listAccessibleMailboxProfiles>>;
  selected: string;
  emails: unknown[];
  total: number;
  page: number;
  limit: number;
  labels: string[];
  monitors: string[];
  tos: string[];
  error?: string;
};

function inboxPayload(
  base: Omit<InboxPayload, "emails" | "total" | "error"> & {
    emails?: InboxPayload["emails"];
    total?: number;
    error?: string;
  }
): InboxPayload {
  return {
    connected: base.connected,
    email: base.email,
    accounts: base.accounts,
    mailboxes: base.mailboxes,
    selected: base.selected,
    emails: base.emails ?? [],
    total: base.total ?? 0,
    page: base.page,
    limit: base.limit,
    labels: base.labels,
    monitors: base.monitors,
    tos: base.tos,
    ...(base.error ? { error: base.error } : {}),
  };
}

/** Webhook-classified inbox rows (not live Gmail API polling). */
export async function GET(request: Request): Promise<Response> {
  const { email: sessionEmail, isAdmin, isBidder } = await getGmailInboxSession();
  if (!sessionEmail) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isAdmin && !isBidder) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const url = new URL(request.url);
  const labels = searchParamList(url, "labels");
  let monitors = normalizeEmails(searchParamList(url, "monitors"));
  let tos = normalizeEmails(searchParamList(url, "tos"));
  const requestedMonitors = monitors.length > 0;
  const page = parsePositiveInt(url.searchParams.get("page"), 1);
  const limit = parsePositiveInt(
    url.searchParams.get("limit") ?? url.searchParams.get("pageSize"),
    40
  );
  const since = url.searchParams.get("since")?.trim() || undefined;

  let mailboxes: Awaited<ReturnType<typeof listAccessibleMailboxProfiles>> = [];

  if (isBidder && !isAdmin) {
    const db = await getDb();
    const user = (await db.collection(collections.users).findOne({
      email: sessionEmail,
    })) as UserAccessFields | null;
    mailboxes = user ? await listAccessibleMailboxProfiles(user) : [];
    const allowed = new Set(mailboxes.map((row) => row.email));
    monitors = requestedMonitors
      ? monitors.filter((email) => allowed.has(email))
      : mailboxes[0]?.email
        ? [mailboxes[0].email]
        : [];
    tos = tos.filter((email) => allowed.has(email));
  }

  const accounts = isAdmin ? await listStoredAccounts() : [];
  const meta = {
    connected: true,
    email: monitors[0] ?? accounts[0]?.email ?? null,
    accounts: accounts.map((a) => a.email),
    mailboxes,
    selected: monitors[0] ?? mailboxes[0]?.email ?? "",
    page,
    limit,
    labels,
    monitors,
    tos,
  };

  if (isAdmin && accounts.length === 0) {
    return NextResponse.json(inboxPayload({ ...meta, connected: false }));
  }
  if (isBidder && !isAdmin && monitors.length === 0) {
    return NextResponse.json(inboxPayload(meta));
  }

  try {
    const result = await listInboxEmails({ labels, monitors, tos, page, limit, since });
    return NextResponse.json(
      inboxPayload({
        ...meta,
        emails: result.emails,
        total: result.total,
        page: result.page,
        limit: result.limit,
      })
    );
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to load inbox";
    return NextResponse.json(inboxPayload({ ...meta, error: message }), { status: 502 });
  }
}
