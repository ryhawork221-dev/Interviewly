import { google } from "googleapis";
import type { GmailMessageDetail } from "./gmail";
import { createOAuthClient, loadStoredAccount } from "./gmail";

type OAuth2Client = InstanceType<typeof google.auth.OAuth2>;

const PASSWORD_RESET_LINK_PATTERN =
  /https:\/\/(?:www\.)?paycomonline\.net\/v4\/ats\/web\.php\/portal\/[^/\s<>"']+\/password-reset\/[^\s<>"']+/i;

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

function extractPasswordResetLink(text: string): string | null {
  const match = text.match(PASSWORD_RESET_LINK_PATTERN);
  if (!match?.[0]) return null;
  return match[0].replace(/&amp;/g, "&").replace(/[.,;)]+$/, "");
}

function gmailSearchQuote(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function buildPaycomPasswordResetQuery(profileEmail: string, afterSeconds?: number): string {
  const parts = [
    "from:systemmessage@paycomonline.com",
    `to:${gmailSearchQuote(profileEmail)}`,
    'subject:"Password Reset Request"',
  ];
  if (afterSeconds != null && afterSeconds > 0) {
    parts.push(`after:${afterSeconds}`);
  } else {
    parts.push("newer_than:1d");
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

/** Find a Paycom password-reset link sent to profileEmail recently. */
export async function findPaycomPasswordResetLink(
  profileEmail: string,
  afterSeconds?: number
): Promise<string | null> {
  const client = await getAuthorizedClient();
  if (!client) throw new Error("Gmail not connected — connect in Admin → Gmail");

  const gmail = google.gmail({ version: "v1", auth: client });
  const q = buildPaycomPasswordResetQuery(profileEmail, afterSeconds);
  const list = await gmail.users.messages.list({
    userId: "me",
    maxResults: 10,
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
    const link = extractPasswordResetLink(text);
    if (link) return link;
  }

  return null;
}
