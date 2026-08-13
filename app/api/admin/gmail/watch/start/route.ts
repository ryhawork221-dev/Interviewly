import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/google/adminSession";
import {
  loadStoredAccount,
  normalizeClassifyFilters,
  startOrRenewWatch,
} from "@/lib/google/gmail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Admin: start or renew Gmail users.watch → Pub/Sub, with optional classify filters. */
export async function POST(request: Request): Promise<Response> {
  const { isAdmin } = await getAdminSession();
  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let accountEmail: string | undefined;
  let classifyFilters: ReturnType<typeof normalizeClassifyFilters> | undefined;
  try {
    const body = (await request.json()) as {
      email?: unknown;
      classifyFilters?: unknown;
    };
    if (typeof body.email === "string" && body.email.trim()) {
      accountEmail = body.email.trim();
    }
    if (body.classifyFilters !== undefined) {
      classifyFilters = normalizeClassifyFilters(body.classifyFilters);
    }
  } catch {
    // Empty / non-JSON body → keep existing filters on renew.
    classifyFilters = undefined;
  }

  const account = await loadStoredAccount(accountEmail);
  if (!account) {
    return NextResponse.json({ error: "Gmail not connected" }, { status: 400 });
  }

  try {
    const watch = await startOrRenewWatch({
      accountEmail: account.email,
      ...(classifyFilters !== undefined ? { classifyFilters } : {}),
    });
    return NextResponse.json({
      ok: true,
      email: watch.email,
      historyId: watch.historyId,
      expiration: watch.expiration,
      expirationIso: watch.expiration
        ? new Date(watch.expiration).toISOString()
        : null,
      classifyFilters: watch.classifyFilters,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to start watch";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
