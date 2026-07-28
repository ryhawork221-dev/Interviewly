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

  const account = await loadStoredAccount();
  if (!account) {
    return NextResponse.json({ error: "Gmail not connected" }, { status: 400 });
  }

  let classifyFilters: ReturnType<typeof normalizeClassifyFilters> | undefined;
  try {
    const body = (await request.json()) as { classifyFilters?: unknown };
    if (body.classifyFilters !== undefined) {
      classifyFilters = normalizeClassifyFilters(body.classifyFilters);
    }
  } catch {
    // Empty / non-JSON body → keep existing filters on renew.
    classifyFilters = undefined;
  }

  try {
    const watch = await startOrRenewWatch(
      classifyFilters !== undefined ? { classifyFilters } : undefined
    );
    return NextResponse.json({
      ok: true,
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
