import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { getAdminSession } from "@/lib/google/adminSession";
import { buildAuthUrl } from "@/lib/google/gmail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATE_COOKIE = "gmail_oauth_state";

export async function GET(request: Request): Promise<Response> {
  const { isAdmin } = await getAdminSession();
  if (!isAdmin) {
    return NextResponse.redirect(new URL("/admin/auth", request.url));
  }

  let url: string;
  const state = randomBytes(16).toString("hex");
  try {
    url = buildAuthUrl(state);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to build Google auth URL";
    return NextResponse.redirect(
      new URL(`/admin/gmail?error=${encodeURIComponent(message)}`, request.url)
    );
  }

  const res = NextResponse.redirect(url);
  res.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return res;
}
