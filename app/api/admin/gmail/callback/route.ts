import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getAdminSession } from "@/lib/google/adminSession";
import { exchangeCodeAndStore } from "@/lib/google/gmail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATE_COOKIE = "gmail_oauth_state";
const POPUP_COOKIE = "gmail_oauth_popup";

function clearOauthCookies(res: NextResponse): void {
  res.cookies.delete(STATE_COOKIE);
  res.cookies.delete(POPUP_COOKIE);
}

function redirectToGmail(request: Request, params: Record<string, string>): Response {
  const url = new URL("/admin/gmail", request.url);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = NextResponse.redirect(url);
  clearOauthCookies(res);
  return res;
}

function popupResult(
  request: Request,
  result: { connected?: boolean; email?: string; error?: string }
): Response {
  const origin = new URL(request.url).origin;
  const payload = JSON.stringify({ type: "gmail-oauth", ...result });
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

export async function GET(request: Request): Promise<Response> {
  const { isAdmin, email } = await getAdminSession();
  if (!isAdmin) {
    return NextResponse.redirect(new URL("/admin/auth", request.url));
  }

  const requestUrl = new URL(request.url);
  const cookieStore = await cookies();
  const isPopup = cookieStore.get(POPUP_COOKIE)?.value === "1";
  const finish = (params: Record<string, string>) =>
    isPopup
      ? popupResult(request, {
          connected: params.connected === "1",
          email: params.email,
          error: params.error,
        })
      : redirectToGmail(request, params);

  const code = requestUrl.searchParams.get("code");
  const state = requestUrl.searchParams.get("state");
  const oauthError = requestUrl.searchParams.get("error");
  if (oauthError) {
    return finish({ error: oauthError });
  }

  const expectedState = cookieStore.get(STATE_COOKIE)?.value;
  if (!code || !state || !expectedState || state !== expectedState) {
    return finish({ error: "Invalid OAuth state. Please try connecting again." });
  }

  try {
    const account = await exchangeCodeAndStore(code, email);
    return finish({ connected: "1", email: account.email });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to connect Google account";
    return finish({ error: message });
  }
}
