import { google } from "googleapis";
import { getDb, collections } from "@/lib/db";

// Derive the client/credentials types from the exact OAuth2 constructor bundled
// with `googleapis` to avoid clashing with a second copy of google-auth-library.
type OAuth2Client = InstanceType<typeof google.auth.OAuth2>;
type Credentials = Parameters<OAuth2Client["setCredentials"]>[0];

/** Single monitored mailbox stored as a singleton doc. */
const GMAIL_MONITOR_ID = "gmailMonitor";

/** Read-only Gmail access is enough to list and read messages. */
const SCOPES = ["https://www.googleapis.com/auth/gmail.readonly"];

export interface StoredGoogleAccount {
  _id: string;
  email: string;
  refreshToken: string;
  /** When the current refresh token was issued (connect or Google rotation). */
  refreshTokenObtainedAt?: Date;
  accessToken?: string;
  expiryDate?: number;
  scope?: string;
  connectedByEmail?: string;
  updatedAt: Date;
}

export interface GmailMessageDetail {
  /** Full Gmail API users.messages resource (format=full). */
  [key: string]: unknown;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

/**
 * Google Testing-mode refresh tokens expire ~7 days after issuance. Published
 * apps may not expire; override via GOOGLE_REFRESH_TOKEN_TTL_DAYS (0 = no expiry).
 */
export function getRefreshTokenTtlDays(): number {
  const raw = process.env.GOOGLE_REFRESH_TOKEN_TTL_DAYS;
  if (raw === "0") return 0;
  const n = Number(raw ?? 7);
  return Number.isFinite(n) && n > 0 ? n : 7;
}

export function computeRefreshTokenExpiresAt(obtainedAt: Date): Date | null {
  const ttlDays = getRefreshTokenTtlDays();
  if (ttlDays === 0) return null;
  return new Date(obtainedAt.getTime() + ttlDays * 24 * 60 * 60 * 1000);
}

export function getRefreshTokenExpiryInfo(account: StoredGoogleAccount): {
  obtainedAt: string | null;
  expiresAt: string | null;
  ttlDays: number;
} {
  const obtained = account.refreshTokenObtainedAt;
  const obtainedAt = obtained ? new Date(obtained).toISOString() : null;
  const expires = obtained ? computeRefreshTokenExpiresAt(new Date(obtained)) : null;
  return {
    obtainedAt,
    expiresAt: expires?.toISOString() ?? null,
    ttlDays: getRefreshTokenTtlDays(),
  };
}

/** OAuth redirect URI — explicit env, otherwise derived from NEXTAUTH_URL. */
export function getRedirectUri(): string {
  if (process.env.GOOGLE_OAUTH_REDIRECT_URI) return process.env.GOOGLE_OAUTH_REDIRECT_URI;
  const base = (process.env.NEXTAUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return `${base}/api/admin/gmail/callback`;
}

export function createOAuthClient(): OAuth2Client {
  return new google.auth.OAuth2(
    requireEnv("GOOGLE_CLIENT_ID"),
    requireEnv("GOOGLE_CLIENT_SECRET"),
    getRedirectUri()
  );
}

/** Consent URL. `prompt=consent` + `access_type=offline` forces a refresh token. */
export function buildAuthUrl(state: string): string {
  const client = createOAuthClient();
  return client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: SCOPES,
    state,
    include_granted_scopes: true,
  });
}

/** Exchange the OAuth code for tokens and persist the monitored account. */
export async function exchangeCodeAndStore(
  code: string,
  connectedByEmail: string
): Promise<StoredGoogleAccount> {
  const client = createOAuthClient();
  const { tokens } = await client.getToken(code);
  client.setCredentials(tokens);

  const gmail = google.gmail({ version: "v1", auth: client });
  const profile = await gmail.users.getProfile({ userId: "me" });
  const email = profile.data.emailAddress ?? "";

  const db = await getDb();
  const coll = db.collection<StoredGoogleAccount>(collections.googleAccounts);

  // Google only returns a refresh token on first consent; keep the old one if
  // this exchange didn't include a new one.
  const existing = await coll.findOne({ _id: GMAIL_MONITOR_ID });
  const refreshToken = tokens.refresh_token ?? existing?.refreshToken;
  if (!refreshToken) {
    throw new Error(
      "Google did not return a refresh token. Remove this app's access at myaccount.google.com/permissions, then reconnect."
    );
  }

  const refreshTokenObtainedAt = tokens.refresh_token
    ? new Date()
    : existing?.refreshTokenObtainedAt ?? new Date();

  const doc: StoredGoogleAccount = {
    _id: GMAIL_MONITOR_ID,
    email,
    refreshToken,
    refreshTokenObtainedAt,
    accessToken: tokens.access_token ?? undefined,
    expiryDate: tokens.expiry_date ?? undefined,
    scope: tokens.scope ?? undefined,
    connectedByEmail,
    updatedAt: new Date(),
  };
  await coll.updateOne({ _id: GMAIL_MONITOR_ID }, { $set: doc }, { upsert: true });
  return doc;
}

export async function loadStoredAccount(): Promise<StoredGoogleAccount | null> {
  const db = await getDb();
  return db
    .collection<StoredGoogleAccount>(collections.googleAccounts)
    .findOne({ _id: GMAIL_MONITOR_ID });
}

export async function disconnectAccount(): Promise<void> {
  const db = await getDb();
  await db
    .collection<StoredGoogleAccount>(collections.googleAccounts)
    .deleteOne({ _id: GMAIL_MONITOR_ID });
}

async function persistRefreshedTokens(tokens: Credentials): Promise<void> {
  const db = await getDb();
  const update: Partial<StoredGoogleAccount> = {};
  if (tokens.access_token) update.accessToken = tokens.access_token;
  if (tokens.expiry_date) update.expiryDate = tokens.expiry_date;
  if (tokens.refresh_token) {
    update.refreshToken = tokens.refresh_token;
    update.refreshTokenObtainedAt = new Date();
  }
  if (Object.keys(update).length === 0) return;
  await db
    .collection<StoredGoogleAccount>(collections.googleAccounts)
    .updateOne({ _id: GMAIL_MONITOR_ID }, { $set: update });
}

/** Backfill obtained-at for accounts connected before this field existed. */
export async function ensureRefreshTokenObtainedAt(
  account: StoredGoogleAccount
): Promise<StoredGoogleAccount> {
  if (account.refreshTokenObtainedAt) return account;
  const obtainedAt = account.updatedAt ?? new Date();
  const db = await getDb();
  await db
    .collection<StoredGoogleAccount>(collections.googleAccounts)
    .updateOne({ _id: GMAIL_MONITOR_ID }, { $set: { refreshTokenObtainedAt: obtainedAt } });
  return { ...account, refreshTokenObtainedAt: obtainedAt };
}

/** Authorized client for the stored account; auto-refreshes and persists tokens. */
async function getAuthorizedClient(): Promise<OAuth2Client | null> {
  const account = await loadStoredAccount();
  if (!account) return null;

  const client = createOAuthClient();
  client.setCredentials({
    refresh_token: account.refreshToken,
    access_token: account.accessToken,
    expiry_date: account.expiryDate,
  });
  client.on("tokens", (tokens) => {
    void persistRefreshedTokens(tokens);
  });
  return client;
}

/** Latest N inbox messages with full Gmail API detail (format=full). */
export async function listRecentMessages(max = 3): Promise<GmailMessageDetail[]> {
  const client = await getAuthorizedClient();
  if (!client) return [];

  const gmail = google.gmail({ version: "v1", auth: client });
  const list = await gmail.users.messages.list({
    userId: "me",
    maxResults: max,
    labelIds: ["INBOX"],
  });

  const ids = (list.data.messages ?? [])
    .map((m) => m.id)
    .filter((id): id is string => Boolean(id));

  const messages: GmailMessageDetail[] = [];
  for (const id of ids) {
    const msg = await gmail.users.messages.get({
      userId: "me",
      id,
      format: "full",
    });
    messages.push(msg.data as GmailMessageDetail);
  }
  return messages;
}
