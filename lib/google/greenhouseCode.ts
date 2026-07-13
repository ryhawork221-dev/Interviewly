import { google } from "googleapis";
import type { GmailMessageDetail } from "./gmail";
import { loadStoredAccount } from "./gmail";
import { createOAuthClient } from "./gmail";

type OAuth2Client = InstanceType<typeof google.auth.OAuth2>;

const CODE_PATTERNS = [
  /security code field[^:]*:\s*([A-Za-z0-9]{8})/i,
  /paste this code[^:]*:\s*([A-Za-z0-9]{8})/i,
  /<h1[^>]*>\s*([A-Za-z0-9]{8})\s*<\/h1>/i,
  /\b([A-Za-z0-9]{8})\b/,
];

const SEARCH_WINDOW_MS = 60_000;

function decodeBase64Url(data: string): string {
  const normalized = data.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64").toString("utf8");
}

function collectBodyText(msg: GmailMessageDetail): string {
  const parts: string[] = [];
  if (typeof msg.snippet === "string") parts.push(msg.snippet);

  const payload = msg.payload as { body?: { data?: string }; parts?: unknown[] } | undefined;
  const walk = (part: { mimeType?: string; body?: { data?: string }; parts?: unknown[] }) => {
    if (part.body?.data) {
      const decoded = decodeBase64Url(part.body.data);
      if (part.mimeType === "text/html" || part.mimeType === "text/plain") {
        parts.push(decoded);
      }
    }
    part.parts?.forEach((p) => walk(p as typeof part));
  };
  if (payload) walk(payload as Parameters<typeof walk>[0]);

  return parts.join("\n");
}

function extractCode(text: string): string | null {
  for (const pattern of CODE_PATTERNS.slice(0, 3)) {
    const match = text.match(pattern);
    if (match?.[1]) return match[1];
  }
  return null;
}

function gmailSearchQuote(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function buildGreenhouseSecurityQuery(profileEmail: string, afterSeconds?: number): string {
  const parts = [
    "from:greenhouse-mail.io",
    `to:${gmailSearchQuote(profileEmail)}`,
    'subject:"Security code"',
  ];
  // Prefer a stable UTC epoch from the extension; fall back to a short server window.
  if (afterSeconds != null && afterSeconds > 0) {
    parts.push(`after:${afterSeconds}`);
  } else {
    parts.push(`after:${Math.floor((Date.now() - SEARCH_WINDOW_MS) / 1000)}`);
  }
  return parts.join(" ");
}

async function getAuthorizedClient(): Promise<OAuth2Client | null> {
  const account = await loadStoredAccount();
  if (!account) return null;

  const client = createOAuthClient();
  client.setCredentials({
    refresh_token: account.refreshToken,
    access_token: account.accessToken,
    expiry_date: account.expiryDate,
  });
  return client;
}

/**
 * Find an 8-character Greenhouse security code sent to profileEmail recently.
 * Returns null if not found in the latest matching inbox messages.
 */
export async function findGreenhouseSecurityCode(
  profileEmail: string,
  afterSeconds?: number
): Promise<string | null> {
  const client = await getAuthorizedClient();
  if (!client) throw new Error("Gmail not connected — connect in Admin → Gmail");

  const gmail = google.gmail({ version: "v1", auth: client });
  const q = buildGreenhouseSecurityQuery(profileEmail, afterSeconds);
  const list = await gmail.users.messages.list({
    userId: "me",
    maxResults: 15,
    q,
    labelIds: ["INBOX"],
  });

  const ids = (list.data.messages ?? [])
    .map((m) => m.id)
    .filter((id): id is string => Boolean(id));

  for (const id of ids) {
    const res = await gmail.users.messages.get({ userId: "me", id, format: "full" });
    const msg = res.data as GmailMessageDetail;

    const text = collectBodyText(msg);
    const code = extractCode(text);
    if (code) return code;
  }

  return null;
}
