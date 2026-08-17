import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/google/adminSession";
import { loadStoredAccount } from "@/lib/google/gmail";
import { findWorkdayPasswordResetLink } from "@/lib/google/workdayPasswordResetLink";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const { isAdmin } = await getAdminSession();
  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const email = searchParams.get("email")?.trim();
  const afterRaw = searchParams.get("after")?.trim();
  const afterSeconds = afterRaw ? Number.parseInt(afterRaw, 10) : undefined;

  if (!email) {
    return NextResponse.json({ ok: false, error: "email is required" }, { status: 400 });
  }

  const account = await loadStoredAccount(email);
  if (!account) {
    return NextResponse.json(
      { ok: false, error: `Gmail not connected for ${email}` },
      { status: 503 }
    );
  }

  try {
    const link = await findWorkdayPasswordResetLink(
      email,
      afterSeconds != null && Number.isFinite(afterSeconds) ? afterSeconds : undefined
    );
    return NextResponse.json({ ok: true, link });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to search Gmail";
    return NextResponse.json({ ok: false, error: message }, { status: 502 });
  }
}
