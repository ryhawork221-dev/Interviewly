export function getBaseUrl(): string {
  return (__APP_BASE_URL__ || "http://localhost:3000").replace(/\/$/, "");
}

export async function getSessionCookie(): Promise<string> {
  const baseUrl = await getBaseUrl();
  const origin = new URL(baseUrl).origin;
  const cookies = await chrome.cookies.getAll({ url: origin });
  const sessionCookie = cookies.find(
    (c) =>
      c.name === "next-auth.session-token" ||
      c.name === "__Secure-next-auth.session-token"
  );
  return sessionCookie ? `${sessionCookie.name}=${sessionCookie.value}` : "";
}

export async function fetchWithAuth(
  path: string,
  options: RequestInit = {}
): Promise<Response> {
  const baseUrl = await getBaseUrl();
  const cookie = await getSessionCookie();
  const url = path.startsWith("http") ? path : `${baseUrl.replace(/\/$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
  const headers = new Headers(options.headers);
  if (cookie) headers.set("Cookie", cookie);
  return fetch(url, { ...options, headers, credentials: "include" });
}

export async function checkAuth(): Promise<boolean> {
  const { gqlCheckAuth } = await import("./graphql");
  return gqlCheckAuth();
}

const NEXTAUTH_COOKIE_NAMES = new Set([
  "next-auth.session-token",
  "__Secure-next-auth.session-token",
  "next-auth.csrf-token",
  "__Host-next-auth.csrf-token",
  "next-auth.callback-url",
  "__Secure-next-auth.callback-url",
]);

async function originCookieHeader(): Promise<{ origin: string; cookieHeader: string }> {
  const baseUrl = await getBaseUrl();
  const origin = new URL(baseUrl).origin;
  const cookies = await chrome.cookies.getAll({ url: origin });
  return {
    origin,
    cookieHeader: cookies.map((c) => `${c.name}=${c.value}`).join("; "),
  };
}

async function nextAuthCsrfToken(origin: string, cookieHeader: string): Promise<string> {
  const csrfRes = await fetch(`${origin}/api/auth/csrf`, {
    headers: cookieHeader ? { Cookie: cookieHeader } : undefined,
    credentials: "include",
  });
  const csrfJson = (await csrfRes.json()) as { csrfToken?: string };
  if (csrfJson.csrfToken) return csrfJson.csrfToken;

  const cookies = await chrome.cookies.getAll({ url: origin });
  const csrfCookie = cookies.find(
    (c) => c.name === "next-auth.csrf-token" || c.name === "__Host-next-auth.csrf-token"
  );
  return csrfCookie?.value.split("|")[0] ?? "";
}

async function waitForSessionCookie(timeoutMs = 1500): Promise<boolean> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await getSessionCookie()) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return Boolean(await getSessionCookie());
}

/** Sign in with NextAuth credentials and persist the session cookie for the app origin. */
export async function signIn(email: string, password: string): Promise<void> {
  const { origin, cookieHeader: initialCookies } = await originCookieHeader();
  const csrfToken = await nextAuthCsrfToken(origin, initialCookies);
  if (!csrfToken) {
    throw new Error("Could not start sign in. Check BASE_URL.");
  }

  await new Promise((resolve) => setTimeout(resolve, 50));
  const { cookieHeader } = await originCookieHeader();
  const res = await fetch(`${origin}/api/auth/callback/credentials`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      ...(cookieHeader ? { Cookie: cookieHeader } : {}),
    },
    body: new URLSearchParams({
      csrfToken,
      email,
      password,
      json: "true",
      callbackUrl: origin,
    }),
    credentials: "include",
  });

  const data = (await res.json().catch(() => null)) as
    | { error?: string; url?: string }
    | null;
  const failed =
    !res.ok ||
    Boolean(data?.error) ||
    (typeof data?.url === "string" && data.url.includes("error="));
  if (failed) {
    throw new Error("Invalid email or password, or account is banned.");
  }

  if (!(await waitForSessionCookie())) {
    throw new Error("Signed in, but the session cookie was not saved. Try again.");
  }
}

/** End the NextAuth session and drop its cookies so the extension returns to login. */
export async function signOut(): Promise<void> {
  const { origin, cookieHeader } = await originCookieHeader();
  const cookies = await chrome.cookies.getAll({ url: origin });

  try {
    const csrfToken = await nextAuthCsrfToken(origin, cookieHeader);
    if (csrfToken) {
      await fetch(`${origin}/api/auth/signout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          ...(cookieHeader ? { Cookie: cookieHeader } : {}),
        },
        body: new URLSearchParams({ csrfToken, json: "true" }),
        credentials: "include",
      });
    }
  } catch {
    // Cookie removal below still logs the extension out.
  }

  await Promise.all(
    cookies
      .filter((c) => NEXTAUTH_COOKIE_NAMES.has(c.name))
      .map((c) => chrome.cookies.remove({ url: origin, name: c.name }))
  );
}
