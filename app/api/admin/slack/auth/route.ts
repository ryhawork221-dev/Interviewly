import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { getDb } from "@/lib/db";
import { getAdminSession } from "@/lib/google/adminSession";
import { buildSlackAuthUrl, loadSlackAppCredentials, publicAppOrigin, publicAppUrl } from "@/lib/slack";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATE_COOKIE = "slack_oauth_state";
const POPUP_COOKIE = "slack_oauth_popup";

export async function GET(request: NextRequest): Promise<Response> {
  const { isAdmin } = await getAdminSession();
  if (!isAdmin) {
    return NextResponse.redirect(publicAppUrl(request, "/admin/auth"));
  }

  const popup = request.nextUrl.searchParams.get("popup") === "1";

  let url: string;
  const state = randomBytes(16).toString("hex");
  try {
    const credentials = await loadSlackAppCredentials(await getDb());
    if (!credentials) throw new Error("Save the Slack client ID and secret first");
    url = buildSlackAuthUrl(credentials.clientId, state);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to build Slack auth URL";
    if (popup) {
      return new NextResponse(popupResultHtml(publicAppOrigin(request), { error: message }), {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }
    return NextResponse.redirect(
      publicAppUrl(request, `/admin/zadarma?slackError=${encodeURIComponent(message)}`)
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
  if (popup) res.cookies.set(POPUP_COOKIE, "1", cookieOpts);
  else res.cookies.delete(POPUP_COOKIE);
  return res;
}

function popupResultHtml(origin: string, result: { teamName?: string; error?: string }): string {
  const payload = JSON.stringify({ type: "slack-oauth", ...result });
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
