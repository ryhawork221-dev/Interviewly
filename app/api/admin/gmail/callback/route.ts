import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getAdminSession } from "@/lib/google/adminSession";
import { exchangeCodeAndStore } from "@/lib/google/gmail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATE_COOKIE = "gmail_oauth_state";

function redirectToGmail(request: Request, params: Record<string, string>): Response {
  const url = new URL("/admin/gmail", request.url);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = NextResponse.redirect(url);
  res.cookies.delete(STATE_COOKIE);
  return res;
}

export async function GET(request: Request): Promise<Response> {
  const { isAdmin, email } = await getAdminSession();
  if (!isAdmin) {
    return NextResponse.redirect(new URL("/admin/auth", request.url));
  }

  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const state = requestUrl.searchParams.get("state");
  const oauthError = requestUrl.searchParams.get("error");
  if (oauthError) {
    return redirectToGmail(request, { error: oauthError });
  }

  const cookieStore = await cookies();
  const expectedState = cookieStore.get(STATE_COOKIE)?.value;
  if (!code || !state || !expectedState || state !== expectedState) {
    return redirectToGmail(request, { error: "Invalid OAuth state. Please try connecting again." });
  }

  try {
    await exchangeCodeAndStore(code, email);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to connect Google account";
    return redirectToGmail(request, { error: message });
  }

  return redirectToGmail(request, { connected: "1" });
}
