import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/google/adminSession";
import { disconnectAccount } from "@/lib/google/gmail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(): Promise<Response> {
  const { isAdmin } = await getAdminSession();
  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await disconnectAccount();
  return NextResponse.json({ ok: true });
}
