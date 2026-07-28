import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/google/adminSession";
import { loadStoredAccount, saveClassifyFilters } from "@/lib/google/gmail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Admin: update OpenAI classify filters without renewing watch. */
export async function POST(request: Request): Promise<Response> {
  const { isAdmin } = await getAdminSession();
  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const account = await loadStoredAccount();
  if (!account) {
    return NextResponse.json({ error: "Gmail not connected" }, { status: 400 });
  }

  let raw: unknown;
  try {
    const body = (await request.json()) as { classifyFilters?: unknown };
    raw = body.classifyFilters;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  try {
    const classifyFilters = await saveClassifyFilters(raw);
    return NextResponse.json({ ok: true, classifyFilters });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to save filters";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
