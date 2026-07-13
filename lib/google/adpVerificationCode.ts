import { google } from "googleapis";
import type { GmailMessageDetail } from "./gmail";
import { createOAuthClient, loadStoredAccount } from "./gmail";

type OAuth2Client = InstanceType<typeof google.auth.OAuth2>;

const CODE_PATTERNS = [
  /verification code\s+(\d{6})/i,
  /\b(\d{6})\b/,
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
  for (const pattern of CODE_PATTERNS) {
    const match = text.match(pattern);
    if (match?.[1]) return match[1];
  }
  return null;
}

function gmailSearchQuote(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function buildAdpVerificationQuery(profileEmail: string, afterSeconds?: number): string {
  const parts = [
    "from:SecurityServices_NoReply@adp.com",
    `to:${gmailSearchQuote(profileEmail)}`,
    'subject:"Here\'s your verification code from ADP"',
  ];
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
 * Find a 6-digit ADP verification code sent to profileEmail recently.
 */
export async function findAdpVerificationCode(
  profileEmail: string,
  afterSeconds?: number
): Promise<string | null> {
  const client = await getAuthorizedClient();
  if (!client) throw new Error("Gmail not connected — connect in Admin → Gmail");

  const gmail = google.gmail({ version: "v1", auth: client });
  const q = buildAdpVerificationQuery(profileEmail, afterSeconds);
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
    if (!/verification code/i.test(text)) continue;
    const code = extractCode(text);
    if (code) return code;
  }

  return null;
}
