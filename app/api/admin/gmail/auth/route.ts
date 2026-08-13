import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { getAdminSession } from "@/lib/google/adminSession";
import { buildAuthUrl } from "@/lib/google/gmail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATE_COOKIE = "gmail_oauth_state";
const POPUP_COOKIE = "gmail_oauth_popup";

export async function GET(request: Request): Promise<Response> {
  const { isAdmin } = await getAdminSession();
  if (!isAdmin) {
    return NextResponse.redirect(new URL("/admin/auth", request.url));
  }

  const requestUrl = new URL(request.url);
  const popup = requestUrl.searchParams.get("popup") === "1";

  let url: string;
  const state = randomBytes(16).toString("hex");
  try {
    url = buildAuthUrl(state);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to build Google auth URL";
    if (popup) {
      const html = popupResultHtml(requestUrl.origin, { error: message });
      return new NextResponse(html, {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }
    return NextResponse.redirect(
      new URL(`/admin/gmail?error=${encodeURIComponent(message)}`, request.url)
    );
  }

  const res = NextResponse.redirect(url);
  const cookieOpts = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: 600,
  };
  res.cookies.set(STATE_COOKIE, state, cookieOpts);
  if (popup) {
    res.cookies.set(POPUP_COOKIE, "1", cookieOpts);
  } else {
    res.cookies.delete(POPUP_COOKIE);
  }
  return res;
}

function popupResultHtml(
  origin: string,
  result: { connected?: boolean; email?: string; error?: string }
): string {
  const payload = JSON.stringify({ type: "gmail-oauth", ...result });
  return `<!DOCTYPE html><html><head><title>Connecting…</title></head><body>
<script>
(function () {
  var payload = ${payload};
  try {
    if (window.opener) {
      window.opener.postMessage(payload, ${JSON.stringify(origin)});
    }
  } catch (e) {}
  window.close();
})();
</script>
<p>You can close this window.</p>
</body></html>`;
}
