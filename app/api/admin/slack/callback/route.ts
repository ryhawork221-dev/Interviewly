import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import { getAdminSession } from "@/lib/google/adminSession";
import { exchangeSlackCode, publicAppOrigin, publicAppUrl } from "@/lib/slack";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATE_COOKIE = "slack_oauth_state";
const POPUP_COOKIE = "slack_oauth_popup";

function clearOauthCookies(res: NextResponse): void {
  res.cookies.delete(STATE_COOKIE);
  res.cookies.delete(POPUP_COOKIE);
}

function redirectToZadarma(request: Request, params: Record<string, string>): Response {
  const url = publicAppUrl(request, "/admin/zadarma");
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const res = NextResponse.redirect(url);
  clearOauthCookies(res);
  return res;
}

function popupResult(request: Request, result: { teamName?: string; error?: string }): Response {
  const origin = publicAppOrigin(request);
  const payload = JSON.stringify({ type: "slack-oauth", ...result });
  const html = `<!DOCTYPE html><html><head><title>Connecting…</title></head><body>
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
  const res = new NextResponse(html, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
  clearOauthCookies(res);
  return res;
}

export async function GET(request: NextRequest): Promise<Response> {
  const { isAdmin, email } = await getAdminSession();
  if (!isAdmin) {
    return NextResponse.redirect(publicAppUrl(request, "/admin/auth"));
  }

  const requestUrl = request.nextUrl;
  const cookieStore = await cookies();
  const isPopup = cookieStore.get(POPUP_COOKIE)?.value === "1";
  const finish = (result: { teamName?: string; error?: string }) =>
    isPopup
      ? popupResult(request, result)
      : redirectToZadarma(request, {
          ...(result.teamName ? { slackTeam: result.teamName } : {}),
          ...(result.error ? { slackError: result.error } : {}),
        });

  const code = requestUrl.searchParams.get("code");
  const state = requestUrl.searchParams.get("state");
  const oauthError = requestUrl.searchParams.get("error");
  if (oauthError) return finish({ error: oauthError });

  const expectedState = cookieStore.get(STATE_COOKIE)?.value;
  if (!code || !state || !expectedState || state !== expectedState) {
    return finish({ error: "Invalid OAuth state. Please try connecting again." });
  }

  try {
    const db = await getDb();
    const workspace = await exchangeSlackCode(db, code, email);
    return finish({ teamName: workspace.teamName });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to connect Slack workspace";
    return finish({ error: message });
  }
}
