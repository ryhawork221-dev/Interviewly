import { google } from "googleapis";
import { getDb, collections } from "@/lib/db";
import {
  type ClassifyFilters,
  normalizeClassifyFilters,
} from "@/lib/google/classifyFilters";
import { userProfileIds, type UserAccessFields } from "@/lib/userAccess";

export type {
  ClassifyFilters,
  ClassifyFilterGroup,
  FieldFilterRules,
} from "@/lib/google/classifyFilters";
export {
  emptyClassifyFilters,
  emptyClassifyFilterGroup,
  isClassifyFiltersEmpty,
  classifyFiltersRuleCount,
  messageMatchesClassifyFilters,
  normalizeClassifyFilters,
  summarizeClassifyFilters,
  DEFAULT_CLASSIFY_MODEL,
  DEFAULT_CLASSIFY_PROMPT,
  CLASSIFY_MODEL_OPTIONS,
} from "@/lib/google/classifyFilters";

// Derive the client/credentials types from the exact OAuth2 constructor bundled
// with `googleapis` to avoid clashing with a second copy of google-auth-library.
type OAuth2Client = InstanceType<typeof google.auth.OAuth2>;
type Credentials = Parameters<OAuth2Client["setCredentials"]>[0];
type GmailClient = ReturnType<typeof google.gmail>;

/** Legacy singleton id from single-mailbox builds. Migrated to email-keyed docs. */
const LEGACY_MONITOR_ID = "gmailMonitor";

/** Parent label used by older builds (nested as AI/Leaf). Kept for legacy reads. */
export const AI_LABEL_PARENT = "AI";

/** Modify scope required to apply labels (reconnect after upgrading from readonly). */
const SCOPES = ["https://www.googleapis.com/auth/gmail.modify"];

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
  /** Last processed Gmail history id for push sync. */
  historyId?: string;
  /** users.watch expiration as epoch ms. */
  watchExpiration?: number;
  /**
   * Classify gate set when starting watch. Empty = send all new mail to OpenAI.
   * Legacy single-object / string[] shapes are normalized on read.
   */
  classifyFilters?: ClassifyFilters | Record<string, unknown> | string[];
}

export function accountIdFromEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** One-shot: rewrite legacy `_id: gmailMonitor` to email-keyed id. */
async function migrateLegacyMonitorAccount(): Promise<void> {
  const db = await getDb();
  const coll = db.collection<StoredGoogleAccount>(collections.googleAccounts);
  const legacy = await coll.findOne({ _id: LEGACY_MONITOR_ID });
  if (!legacy?.email?.trim()) return;

  const id = accountIdFromEmail(legacy.email);
  if (id === LEGACY_MONITOR_ID) return;

  const existing = await coll.findOne({ _id: id });
  if (!existing) {
    const { _id: _legacyId, ...rest } = legacy;
    await coll.insertOne({ ...rest, _id: id, email: id });
    // Attribute pre-multi-account inbox rows to this mailbox.
    await db.collection(collections.gmailProcessedMessages).updateMany(
      {
        $or: [
          { monitorEmail: { $exists: false } },
          { monitorEmail: null },
          { monitorEmail: "" },
        ],
      },
      { $set: { monitorEmail: id } }
    );
  }
  await coll.deleteOne({ _id: LEGACY_MONITOR_ID });
}

export interface GmailMessageDetail {
  /** Full Gmail API users.messages resource (format=full). */
  [key: string]: unknown;
}

export interface GmailClassifyPayload {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  /** Gmail internalDate as epoch ms when available. */
  internalDateMs: number | null;
  /** Plain text for OpenAI / search. */
  textBody: string;
  /** HTML body with cid: images inlined as data URLs when possible. */
  htmlBody: string;
  snippet: string;
  labelIds: string[];
}

export interface GmailWatchStatus {
  historyId: string | null;
  watchExpiration: number | null;
  classifyFilters: ClassifyFilters;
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

/** Exchange the OAuth code for tokens and upsert by mailbox email. */
export async function exchangeCodeAndStore(
  code: string,
  connectedByEmail: string
): Promise<StoredGoogleAccount> {
  await migrateLegacyMonitorAccount();

  const client = createOAuthClient();
  const { tokens } = await client.getToken(code);
  client.setCredentials(tokens);

  const gmail = google.gmail({ version: "v1", auth: client });
  const profile = await gmail.users.getProfile({ userId: "me" });
  const emailRaw = profile.data.emailAddress ?? "";
  const email = accountIdFromEmail(emailRaw);
  if (!email) throw new Error("Google profile did not return an email address");

  const db = await getDb();
  const coll = db.collection<StoredGoogleAccount>(collections.googleAccounts);

  // Google only returns a refresh token on first consent; keep the old one if
  // this exchange didn't include a new one.
  const existing = await coll.findOne({ _id: email });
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
    _id: email,
    email,
    refreshToken,
    refreshTokenObtainedAt,
    accessToken: tokens.access_token ?? undefined,
    expiryDate: tokens.expiry_date ?? undefined,
    scope: tokens.scope ?? undefined,
    connectedByEmail,
    updatedAt: new Date(),
    // Preserve watch/history across reconnect for the same mailbox only.
    historyId: existing?.historyId,
    watchExpiration: existing?.watchExpiration,
    classifyFilters: existing?.classifyFilters,
  };
  await coll.updateOne({ _id: email }, { $set: doc }, { upsert: true });
  return doc;
}

/** All connected Gmail monitor accounts (email-keyed). */
export async function listStoredAccounts(): Promise<StoredGoogleAccount[]> {
  await migrateLegacyMonitorAccount();
  const db = await getDb();
  return db
    .collection<StoredGoogleAccount>(collections.googleAccounts)
    .find({ _id: { $ne: LEGACY_MONITOR_ID } })
    .sort({ email: 1 })
    .toArray();
}

/**
 * Load one account by email. With no email, returns the first connected account
 * (legacy single-mailbox callers).
 */
export async function loadStoredAccount(
  email?: string | null
): Promise<StoredGoogleAccount | null> {
  await migrateLegacyMonitorAccount();
  const db = await getDb();
  const coll = db.collection<StoredGoogleAccount>(collections.googleAccounts);
  if (email?.trim()) {
    return coll.findOne({ _id: accountIdFromEmail(email) });
  }
  return coll.findOne(
    { _id: { $ne: LEGACY_MONITOR_ID } },
    { sort: { email: 1 } }
  );
}

export async function disconnectAccount(email: string): Promise<void> {
  const id = accountIdFromEmail(email);
  if (!id) throw new Error("Account email is required");
  const db = await getDb();
  await db.collection<StoredGoogleAccount>(collections.googleAccounts).deleteOne({ _id: id });
}

async function persistMonitorFields(
  accountEmail: string,
  update: Partial<
    Pick<
      StoredGoogleAccount,
      "historyId" | "watchExpiration" | "classifyFilters" | "updatedAt"
    >
  >,
  unset: Array<"watchExpiration" | "classifyFilters"> = []
): Promise<void> {
  const id = accountIdFromEmail(accountEmail);
  const db = await getDb();
  const op: {
    $set: Record<string, unknown>;
    $unset?: Record<string, "">;
  } = {
    $set: { ...update, updatedAt: new Date() },
  };
  if (unset.length > 0) {
    op.$unset = Object.fromEntries(unset.map((k) => [k, ""] as const));
  }
  await db
    .collection<StoredGoogleAccount>(collections.googleAccounts)
    .updateOne({ _id: id }, op);
}

async function persistRefreshedTokens(
  accountEmail: string,
  tokens: Credentials
): Promise<void> {
  const id = accountIdFromEmail(accountEmail);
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
    .updateOne({ _id: id }, { $set: update });
}

/** Backfill obtained-at for accounts connected before this field existed. */
export async function ensureRefreshTokenObtainedAt(
  account: StoredGoogleAccount
): Promise<StoredGoogleAccount> {
  if (account.refreshTokenObtainedAt) return account;
  const obtainedAt = account.updatedAt ?? new Date();
  const id = accountIdFromEmail(account.email || account._id);
  const db = await getDb();
  await db
    .collection<StoredGoogleAccount>(collections.googleAccounts)
    .updateOne({ _id: id }, { $set: { refreshTokenObtainedAt: obtainedAt } });
  return { ...account, refreshTokenObtainedAt: obtainedAt };
}

/** Authorized client for a mailbox; auto-refreshes and persists tokens. */
export async function getAuthorizedClient(
  accountEmail?: string | null
): Promise<OAuth2Client | null> {
  const account = await loadStoredAccount(accountEmail);
  if (!account) return null;
  const email = accountIdFromEmail(account.email || account._id);

  const client = createOAuthClient();
  client.setCredentials({
    refresh_token: account.refreshToken,
    access_token: account.accessToken,
    expiry_date: account.expiryDate,
  });
  client.on("tokens", (tokens) => {
    void persistRefreshedTokens(email, tokens);
  });
  return client;
}

async function getGmail(accountEmail?: string | null): Promise<GmailClient | null> {
  const client = await getAuthorizedClient(accountEmail);
  if (!client) return null;
  return google.gmail({ version: "v1", auth: client });
}

function decodeBase64Url(data: string): string {
  const normalized = data.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64").toString("utf8");
}

function decodeBase64UrlBuffer(data: string): Buffer {
  const normalized = data.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64");
}

function headerValue(
  headers: Array<{ name?: string | null; value?: string | null }> | null | undefined,
  name: string
): string {
  const found = headers?.find((h) => (h.name ?? "").toLowerCase() === name.toLowerCase());
  return (found?.value ?? "").trim();
}

type MimePart = {
  mimeType?: string | null;
  filename?: string | null;
  body?: { data?: string | null; size?: number | null; attachmentId?: string | null } | null;
  parts?: MimePart[] | null;
  headers?: Array<{ name?: string | null; value?: string | null }> | null;
};

function contentIdKey(raw: string): string {
  return raw.replace(/^<|>$/g, "").trim().toLowerCase();
}

function collectMimeParts(root: MimePart | undefined): {
  textParts: string[];
  htmlParts: string[];
  inlineImages: Map<string, { mimeType: string; data: Buffer }>;
} {
  const textParts: string[] = [];
  const htmlParts: string[] = [];
  const inlineImages = new Map<string, { mimeType: string; data: Buffer }>();

  const walk = (part: MimePart | undefined | null) => {
    if (!part) return;
    const mime = (part.mimeType ?? "").toLowerCase();
    const headers = part.headers ?? undefined;
    const cid = headerValue(headers, "Content-ID") || headerValue(headers, "Content-Id");
    const disposition = headerValue(headers, "Content-Disposition").toLowerCase();

    if (part.body?.data) {
      if (mime === "text/plain") {
        textParts.push(decodeBase64Url(part.body.data));
      } else if (mime === "text/html") {
        htmlParts.push(decodeBase64Url(part.body.data));
      } else if (mime.startsWith("image/")) {
        const key = cid ? contentIdKey(cid) : "";
        if (key || disposition.includes("inline")) {
          inlineImages.set(key || `inline-${inlineImages.size}`, {
            mimeType: mime,
            data: decodeBase64UrlBuffer(part.body.data),
          });
        }
      }
    }

    part.parts?.forEach((p) => walk(p));
  };

  walk(root);
  return { textParts, htmlParts, inlineImages };
}

function inlineCidImages(
  html: string,
  inlineImages: Map<string, { mimeType: string; data: Buffer }>
): string {
  if (!html || inlineImages.size === 0) return html;
  return html.replace(
    /(?:src|SRC)\s*=\s*(["'])cid:([^"']+)\1/gi,
    (full, quote: string, cid: string) => {
      const img = inlineImages.get(contentIdKey(cid));
      if (!img) return full;
      const b64 = img.data.toString("base64");
      return `src=${quote}data:${img.mimeType};base64,${b64}${quote}`;
    }
  );
}

const MAX_HTML_CHARS = 400_000;
const MAX_TEXT_CHARS = 100_000;

function extractBodies(msg: GmailMessageDetail): {
  textBody: string;
  htmlBody: string;
  snippet: string;
} {
  const payload = msg.payload as MimePart | undefined;
  const { textParts, htmlParts, inlineImages } = collectMimeParts(payload);

  let textBody = textParts.join("\n\n").trim();
  let htmlBody = htmlParts.join("\n").trim();
  htmlBody = inlineCidImages(htmlBody, inlineImages);

  if (!textBody && htmlBody) {
    textBody = htmlBody.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  }
  if (!htmlBody && textBody) {
    htmlBody = `<pre style="white-space:pre-wrap;font-family:inherit;margin:0">${textBody
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")}</pre>`;
  }

  textBody = textBody.slice(0, MAX_TEXT_CHARS);
  htmlBody = htmlBody.slice(0, MAX_HTML_CHARS);

  const snippet =
    (typeof msg.snippet === "string" ? msg.snippet.trim() : "") ||
    textBody.replace(/\s+/g, " ").slice(0, 240);

  return { textBody, htmlBody, snippet };
}

/** Latest N inbox messages with full Gmail API detail (format=full). */
export async function listRecentMessages(
  max = 3,
  accountEmail?: string | null
): Promise<GmailMessageDetail[]> {
  const gmail = await getGmail(accountEmail);
  if (!gmail) return [];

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

export function getWatchStatus(account: StoredGoogleAccount | null): GmailWatchStatus {
  return {
    historyId: account?.historyId ?? null,
    watchExpiration: account?.watchExpiration ?? null,
    classifyFilters: normalizeClassifyFilters(account?.classifyFilters),
  };
}

/**
 * Start or renew Gmail push notifications to the configured Pub/Sub topic.
 * Watch expires within ~7 days — renew from Admin or opportunistically on push.
 * Pass classifyFilters when starting/renewing from the Admin modal.
 */
export async function startOrRenewWatch(options?: {
  accountEmail?: string | null;
  classifyFilters?: ClassifyFilters | unknown;
}): Promise<{
  historyId: string;
  expiration: number;
  classifyFilters: ClassifyFilters;
  email: string;
}> {
  const account = await loadStoredAccount(options?.accountEmail);
  if (!account) throw new Error("Gmail not connected");
  const email = accountIdFromEmail(account.email || account._id);

  const gmail = await getGmail(email);
  if (!gmail) throw new Error("Gmail not connected");

  const topicName = requireEnv("GMAIL_PUBSUB_TOPIC");
  const res = await gmail.users.watch({
    userId: "me",
    requestBody: {
      topicName,
      labelIds: ["INBOX"],
      labelFilterBehavior: "include",
    },
  });

  const historyId = res.data.historyId != null ? String(res.data.historyId) : "";
  const expiration = res.data.expiration ? Number(res.data.expiration) : 0;
  if (!historyId) throw new Error("users.watch did not return historyId");

  // Keep an older start cursor if we already have one; only seed when missing.
  const nextHistoryId = account.historyId ?? historyId;
  const classifyFilters =
    options?.classifyFilters !== undefined
      ? normalizeClassifyFilters(options.classifyFilters)
      : normalizeClassifyFilters(account.classifyFilters);

  await persistMonitorFields(email, {
    historyId: nextHistoryId,
    watchExpiration: expiration || undefined,
    classifyFilters,
  });

  return { historyId: nextHistoryId, expiration, classifyFilters, email };
}

/** Persist classify filters without renewing Gmail watch. */
export async function saveClassifyFilters(
  raw: unknown,
  accountEmail?: string | null
): Promise<ClassifyFilters> {
  const account = await loadStoredAccount(accountEmail);
  if (!account) throw new Error("Gmail not connected");
  const email = accountIdFromEmail(account.email || account._id);
  const classifyFilters = normalizeClassifyFilters(raw);
  await persistMonitorFields(email, { classifyFilters });
  return classifyFilters;
}

/** Renew watch when within `withinMs` of expiry (default 2 days). No-op if watch is stopped. */
export async function renewWatchIfExpiringSoon(
  accountEmail: string,
  withinMs = 2 * 24 * 60 * 60 * 1000
): Promise<boolean> {
  const account = await loadStoredAccount(accountEmail);
  // Missing watchExpiration means watch was never started or was stopped.
  if (!account?.watchExpiration) return false;
  if (account.watchExpiration - Date.now() > withinMs) return false;

  await startOrRenewWatch({ accountEmail });
  return true;
}

/** Stop Gmail push notifications (`users.stop`). Keeps historyId for a later restart. */
export async function stopWatch(accountEmail?: string | null): Promise<void> {
  const account = await loadStoredAccount(accountEmail);
  if (!account) throw new Error("Gmail not connected");
  const email = accountIdFromEmail(account.email || account._id);

  const gmail = await getGmail(email);
  if (!gmail) throw new Error("Gmail not connected");

  await gmail.users.stop({ userId: "me" });
  await persistMonitorFields(email, {}, ["watchExpiration"]);
}

/** Extract all bare email addresses from a From/To header (supports lists). */
export function extractEmailAddresses(raw: string): string[] {
  if (!raw.trim()) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of raw.matchAll(/[^\s<>",]+@[^\s<>",]+/g)) {
    const email = m[0].toLowerCase();
    if (seen.has(email)) continue;
    seen.add(email);
    out.push(email);
  }
  return out;
}

/** Extract the first bare email address from a From/To header value. */
export function extractEmailAddress(raw: string): string {
  return extractEmailAddresses(raw)[0] ?? "";
}

export type MailboxProfile = { id: string; name: string; email: string };

/** Profile mailboxes a bidder (or admin) may open in the webhook inbox. */
export async function listAccessibleMailboxProfiles(
  user: UserAccessFields
): Promise<MailboxProfile[]> {
  const profileIds = userProfileIds(user);
  if (!profileIds.length) return [];
  const db = await getDb();
  const docs = await db
    .collection(collections.profiles)
    .find({ _id: { $in: profileIds } })
    .project({
      "profile.info.name": 1,
      "profile.info.email": 1,
      "detail.firstName": 1,
      "detail.lastName": 1,
      "detail.email": 1,
    })
    .toArray();
  const mailboxes: MailboxProfile[] = [];
  for (const doc of docs) {
    const detail = (doc as { detail?: { firstName?: unknown; lastName?: unknown; email?: unknown } }).detail;
    const info = (doc as { profile?: { info?: { name?: unknown; email?: unknown } } }).profile?.info;
    const email = extractEmailAddress(String(detail?.email ?? info?.email ?? ""));
    if (!email) continue;
    const infoName = String(info?.name ?? "").trim();
    const detailName = [detail?.firstName, detail?.lastName]
      .map((part) => String(part ?? "").trim())
      .filter(Boolean)
      .join(" ");
    mailboxes.push({
      id: String(doc._id),
      name: infoName || detailName || email,
      email,
    });
  }
  return mailboxes;
}

/**
 * Pick a known profile address from a To header (supports recipient lists).
 * Returns null when none of the addresses match a profile — callers must not label.
 */
export function pickLabelToAddress(
  toHeader: string,
  profileEmails: ReadonlySet<string>
): string | null {
  if (profileEmails.size === 0) return null;
  const addresses = extractEmailAddresses(toHeader);
  return addresses.find((a) => profileEmails.has(a)) ?? null;
}

/** All profile emails used to nest Gmail labels under the right recipient. */
export async function loadProfileEmails(): Promise<Set<string>> {
  const db = await getDb();
  const docs = await db
    .collection(collections.profiles)
    .find({}, { projection: { "detail.email": 1, "profile.info.email": 1 } })
    .toArray();
  const set = new Set<string>();
  for (const doc of docs) {
    const detail = (doc as { detail?: { email?: unknown } }).detail;
    const info = (doc as { profile?: { info?: { email?: unknown } } }).profile
      ?.info;
    for (const raw of [detail?.email, info?.email]) {
      if (typeof raw !== "string" || !raw.trim()) continue;
      const email = extractEmailAddress(raw);
      if (email) set.add(email);
    }
  }
  return set;
}

/** Sanitize one Gmail label path segment (no slashes). */
function sanitizeLabelSegment(raw: string): string {
  const cleaned = raw
    .replace(/[/\\]/g, " ")
    .replace(/[^\w\s.&+\-()]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
  if (!cleaned) return "";
  return cleaned.replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Sanitize a Gmail label path. `/` is nesting
 * (`interview/schedule` → Interview/Schedule).
 */
export function sanitizeLabelName(raw: string): string {
  const segments = raw
    .replace(/^AI\//i, "")
    .replace(/\\/g, "/")
    .split("/")
    .map(sanitizeLabelSegment)
    .filter(Boolean);
  if (segments.length === 0) return "Uncategorized";
  return segments.join("/");
}

/** Ancestor paths first, then the full name (`Interview`, `Interview/Schedule`). */
function labelPathPrefixes(name: string): string[] {
  const parts = name.split("/").filter(Boolean);
  return parts.map((_, i) => parts.slice(0, i + 1).join("/"));
}

/** Sanitize a recipient email for use as a Gmail parent label. */
export function sanitizeLabelParent(raw: string): string {
  const email = extractEmailAddress(raw) || raw.trim().toLowerCase();
  const cleaned = email
    .replace(/[/\\]/g, ".")
    .replace(/[^\w.@+\-]/g, "")
    .replace(/\.+/g, ".")
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 64);
  return cleaned;
}

/** @deprecated Use sanitizeLabelName */
export function sanitizeLabelLeaf(raw: string): string {
  return sanitizeLabelName(raw);
}

type GmailLabelListItem = { id?: string | null; name?: string | null };

function findLabelByName(
  labels: GmailLabelListItem[],
  name: string
): GmailLabelListItem | undefined {
  const needle = name.toLowerCase();
  return labels.find((l) => (l.name ?? "").toLowerCase() === needle);
}

/** Gmail returns 409 when create races or the name already exists. */
function isLabelConflictError(e: unknown): boolean {
  if (!e || typeof e !== "object") return false;
  const err = e as { code?: number | string; status?: number; message?: string };
  if (Number(err.code) === 409 || err.status === 409) return true;
  return typeof err.message === "string" && /label name exists or conflicts/i.test(err.message);
}

async function ensureGmailLabel(
  gmail: GmailClient,
  name: string,
  listed?: GmailLabelListItem[]
): Promise<{ labelId: string; name: string }> {
  const labels =
    listed ??
    (await gmail.users.labels.list({ userId: "me" })).data.labels ??
    [];
  const existing = findLabelByName(labels, name);
  if (existing?.id) return { labelId: existing.id, name: existing.name ?? name };

  try {
    const created = await gmail.users.labels.create({
      userId: "me",
      requestBody: {
        name,
        labelListVisibility: "labelShow",
        messageListVisibility: "show",
      },
    });
    const labelId = created.data.id;
    if (!labelId) throw new Error(`Failed to create label ${name}`);
    return { labelId, name };
  } catch (e) {
    if (!isLabelConflictError(e)) throw e;
    // Concurrent create or stale list — reuse the existing label.
    const refreshed =
      (await gmail.users.labels.list({ userId: "me" })).data.labels ?? [];
    const found = findLabelByName(refreshed, name);
    if (found?.id) return { labelId: found.id, name: found.name ?? name };
    throw e;
  }
}

/**
 * Find or create a Gmail label from the classifier name.
 * Classifier `/` becomes nested labels (`interview/schedule` → Interview/Schedule).
 * When `to` matches a profile email, Gmail gets `<to email>/<label>` — except when the
 * connected monitor mailbox itself is a profile email, in which case the leaf is used
 * with no email parent (`other`, not `user@x.com/other`).
 * `leaf` is the category path. `to` must resolve to a profile email or we throw.
 */
export async function findOrCreateLabel(
  leafName: string,
  options?: {
    to?: string;
    profileEmails?: ReadonlySet<string>;
    accountEmail?: string | null;
  }
): Promise<{
  labelId: string;
  /** Full Gmail label path (may include `<to email>/`). */
  name: string;
  /** Category leaf only — use this for DB storage. */
  leaf: string;
  /** Bare To address used as the parent label (empty when not nested). */
  toAddress: string;
}> {
  const gmail = await getGmail(options?.accountEmail);
  if (!gmail) throw new Error("Gmail not connected");

  const leaf = sanitizeLabelName(leafName);
  let toAddress = "";
  let parent = "";
  if (options?.to) {
    const profileEmails =
      options.profileEmails ?? (await loadProfileEmails());
    const matched = pickLabelToAddress(options.to, profileEmails);
    if (!matched) {
      throw new Error("No profile email in To — skip label");
    }
    toAddress = matched;
    const monitor = accountIdFromEmail(options.accountEmail ?? "");
    const monitorIsProfile = Boolean(monitor && profileEmails.has(monitor));
    // Profile-owned mailbox: flat labels. Shared/ops mailbox: nest under To profile.
    if (!monitorIsProfile) {
      parent = sanitizeLabelParent(toAddress);
    }
  }
  const name = parent ? `${parent}/${leaf}` : leaf;

  let listed = (await gmail.users.labels.list({ userId: "me" })).data.labels ?? [];
  let created = { labelId: "", name };
  for (const prefix of labelPathPrefixes(name)) {
    created = await ensureGmailLabel(gmail, prefix, listed);
    if (!findLabelByName(listed, created.name)) {
      listed = [...listed, { id: created.labelId, name: created.name }];
    }
  }
  return { ...created, leaf, toAddress };
}

export async function applyLabel(
  messageId: string,
  labelId: string,
  accountEmail?: string | null
): Promise<void> {
  const gmail = await getGmail(accountEmail);
  if (!gmail) throw new Error("Gmail not connected");
  await gmail.users.messages.modify({
    userId: "me",
    id: messageId,
    requestBody: { addLabelIds: [labelId] },
  });
}

export async function getMessageForClassify(
  messageId: string,
  maxTextChars = 6000,
  accountEmail?: string | null
): Promise<GmailClassifyPayload | null> {
  const gmail = await getGmail(accountEmail);
  if (!gmail) return null;

  const res = await gmail.users.messages.get({
    userId: "me",
    id: messageId,
    format: "full",
  });
  const msg = res.data as GmailMessageDetail;
  const payload = msg.payload as MimePart | undefined;
  const headers = payload?.headers;
  const bodies = extractBodies(msg);

  return {
    id: messageId,
    threadId:
      typeof msg.threadId === "string" && msg.threadId.trim()
        ? msg.threadId.trim()
        : messageId,
    subject: headerValue(headers, "Subject"),
    from: headerValue(headers, "From"),
    to: headerValue(headers, "To") || headerValue(headers, "Delivered-To"),
    date: headerValue(headers, "Date"),
    internalDateMs:
      typeof msg.internalDate === "string" && /^\d+$/.test(msg.internalDate)
        ? Number(msg.internalDate)
        : typeof msg.internalDate === "number"
          ? msg.internalDate
          : null,
    textBody: bodies.textBody.slice(0, maxTextChars),
    htmlBody: bodies.htmlBody,
    snippet: bodies.snippet,
    labelIds: Array.isArray(msg.labelIds)
      ? (msg.labelIds as unknown[]).filter((x): x is string => typeof x === "string")
      : [],
  };
}

/** True when the message already has a legacy AI/* user label. */
export async function messageHasAiLabel(
  messageId: string,
  accountEmail?: string | null
): Promise<boolean> {
  const msg = await getMessageForClassify(messageId, 0, accountEmail);
  if (!msg || msg.labelIds.length === 0) return false;

  const gmail = await getGmail(accountEmail);
  if (!gmail) return false;

  const listed = await gmail.users.labels.list({ userId: "me" });
  const aiIds = new Set(
    (listed.data.labels ?? [])
      .filter((l) => (l.name ?? "").toLowerCase().startsWith(`${AI_LABEL_PARENT.toLowerCase()}/`))
      .map((l) => l.id)
      .filter((id): id is string => Boolean(id))
  );
  return msg.labelIds.some((id) => aiIds.has(id));
}

/**
 * List message ids added since startHistoryId.
 * Returns the latest historyId from the response (or start if empty).
 */
export async function listHistoryMessageIds(
  startHistoryId: string,
  accountEmail: string
): Promise<{
  messageIds: string[];
  historyId: string;
}> {
  const email = accountIdFromEmail(accountEmail);
  const gmail = await getGmail(email);
  if (!gmail) throw new Error("Gmail not connected");

  const messageIds = new Set<string>();
  let pageToken: string | undefined;
  let latestHistoryId = startHistoryId;

  try {
    do {
      const res = await gmail.users.history.list({
        userId: "me",
        startHistoryId,
        historyTypes: ["messageAdded"],
        labelId: "INBOX",
        pageToken,
      });

      if (res.data.historyId != null) {
        latestHistoryId = String(res.data.historyId);
      }

      for (const entry of res.data.history ?? []) {
        for (const added of entry.messagesAdded ?? []) {
          const id = added.message?.id;
          if (id) messageIds.add(id);
        }
      }

      pageToken = res.data.nextPageToken ?? undefined;
    } while (pageToken);
  } catch (e: unknown) {
    const status =
      e && typeof e === "object" && "code" in e ? Number((e as { code?: number }).code) : 0;
    // Stale historyId — reset cursor from profile and skip this batch.
    if (status === 404) {
      const profile = await gmail.users.getProfile({ userId: "me" });
      const fresh = profile.data.historyId != null ? String(profile.data.historyId) : startHistoryId;
      await persistMonitorFields(email, { historyId: fresh });
      return { messageIds: [], historyId: fresh };
    }
    throw e;
  }

  return { messageIds: [...messageIds], historyId: latestHistoryId };
}

export async function advanceHistoryId(
  historyId: string,
  accountEmail: string
): Promise<void> {
  await persistMonitorFields(accountEmail, { historyId });
}

export interface ProcessedGmailMessage {
  _id: string;
  /** Connected mailbox that received / labeled this message. */
  monitorEmail?: string;
  /** Gmail thread id; falls back to message id for legacy rows. */
  threadId?: string;
  labelName: string;
  processedAt: Date;
  /** Admin inbox read state; missing/false = unread. */
  read?: boolean;
  subject?: string;
  from?: string;
  to?: string;
  date?: string;
  snippet?: string;
  textBody?: string;
  htmlBody?: string;
  reason?: string;
}

export interface InboxEmailItem {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  snippet: string;
  textBody: string;
  htmlBody: string;
  labelName: string;
  reason?: string;
  processedAt: string;
  read: boolean;
  monitorEmail: string;
}

export async function wasMessageProcessed(
  messageId: string,
  monitorEmail?: string | null
): Promise<boolean> {
  const db = await getDb();
  const filter: Record<string, unknown> = { _id: messageId };
  if (monitorEmail?.trim()) {
    filter.monitorEmail = accountIdFromEmail(monitorEmail);
  }
  const found = await db
    .collection<ProcessedGmailMessage>(collections.gmailProcessedMessages)
    .findOne(filter, { projection: { _id: 1 } });
  return Boolean(found);
}

export type ThreadLabelResolution =
  | { action: "inherit"; leaf: string }
  /** Same thread + To already has processed mail, but no label to copy. */
  | { action: "skip" }
  /** No prior processed mail in this thread + To — classify as new. */
  | { action: "classify" };

/**
 * Resolve labeling for a message in a Gmail thread (same To address).
 * Replies inherit a prior label; if none exists, skip (no OpenAI).
 * First message in the thread still goes to classify.
 */
export async function resolveThreadLabel(
  threadId: string,
  toAddress: string,
  excludeMessageId?: string,
  monitorEmail?: string | null
): Promise<ThreadLabelResolution> {
  const tid = threadId.trim();
  const to = toAddress.trim().toLowerCase();
  if (!tid || !to) return { action: "classify" };

  const db = await getDb();
  const filter: Record<string, unknown> = {
    threadId: tid,
    to,
  };
  if (monitorEmail?.trim()) {
    filter.monitorEmail = accountIdFromEmail(monitorEmail);
  }
  if (excludeMessageId?.trim()) {
    filter._id = { $ne: excludeMessageId.trim() };
  }

  const row = await db
    .collection<ProcessedGmailMessage>(collections.gmailProcessedMessages)
    .find(filter)
    .sort({ processedAt: 1 })
    .project({ labelName: 1 })
    .limit(1)
    .next();

  if (!row) return { action: "classify" };

  const leaf = row.labelName?.trim() ?? "";
  if (!leaf) return { action: "skip" };
  return { action: "inherit", leaf };
}

export async function markMessageProcessed(
  messageId: string,
  fields: {
    labelName: string;
    monitorEmail?: string;
    threadId?: string;
    subject?: string;
    from?: string;
    to?: string;
    date?: string;
    snippet?: string;
    textBody?: string;
    htmlBody?: string;
    reason?: string;
  }
): Promise<void> {
  const db = await getDb();
  const monitor = fields.monitorEmail?.trim()
    ? accountIdFromEmail(fields.monitorEmail)
    : undefined;
  await db.collection<ProcessedGmailMessage>(collections.gmailProcessedMessages).updateOne(
    { _id: messageId },
    {
      $set: {
        labelName: fields.labelName,
        ...(monitor ? { monitorEmail: monitor } : {}),
        threadId: fields.threadId?.trim() || messageId,
        subject: fields.subject ?? "",
        from: fields.from ?? "",
        to: fields.to ?? "",
        date: fields.date ?? "",
        snippet: fields.snippet ?? "",
        textBody: fields.textBody ?? "",
        htmlBody: fields.htmlBody ?? "",
        reason: fields.reason,
        processedAt: new Date(),
        read: false,
      },
      $unset: {
        labelId: "",
        status: "",
      },
    },
    { upsert: true }
  );
}

export async function setInboxMessagesRead(
  messageIds: string[],
  read: boolean
): Promise<number> {
  const ids = [...new Set(messageIds.map((id) => id.trim()).filter(Boolean))];
  if (ids.length === 0) return 0;
  const db = await getDb();
  const result = await db
    .collection<ProcessedGmailMessage>(collections.gmailProcessedMessages)
    .updateMany({ _id: { $in: ids } }, { $set: { read } });
  return result.modifiedCount;
}

/** Remove webhook-inbox rows (admin UI only; does not trash Gmail). */
export async function deleteInboxMessages(messageIds: string[]): Promise<number> {
  const ids = [...new Set(messageIds.map((id) => id.trim()).filter(Boolean))];
  if (ids.length === 0) return 0;
  const db = await getDb();
  const result = await db
    .collection<ProcessedGmailMessage>(collections.gmailProcessedMessages)
    .deleteMany({ _id: { $in: ids } });
  return result.deletedCount;
}

function mapInboxRow(row: ProcessedGmailMessage): InboxEmailItem {
  return {
    id: row._id,
    threadId: row.threadId?.trim() || row._id,
    subject: row.subject?.trim() || "(no subject)",
    from: row.from?.trim() || "(unknown sender)",
    to: row.to?.trim() || "",
    date: row.date?.trim() || "",
    snippet: row.snippet?.trim() || "",
    textBody: row.textBody?.trim() || "",
    htmlBody: row.htmlBody?.trim() || "",
    labelName: row.labelName,
    reason: row.reason,
    processedAt:
      row.processedAt instanceof Date
        ? row.processedAt.toISOString()
        : new Date(row.processedAt).toISOString(),
    read: row.read === true,
    monitorEmail: row.monitorEmail?.trim() || "",
  };
}

const INBOX_VISIBLE = {
  // Internal / legacy markers are not shown.
  labelName: { $nin: ["AI/(filtered)", "AI/(existing)", "(existing)", ""] },
};

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export type ListInboxEmailsOpts = {
  labels?: string[];
  monitors?: string[];
  tos?: string[];
  page?: number;
  limit?: number;
  since?: string;
};

export type ListInboxEmailsResult = {
  emails: InboxEmailItem[];
  total: number;
  page: number;
  limit: number;
};

/** Inbox rows written by the Pub/Sub webhook (newest first), including full threads. */
export async function listInboxEmails(
  opts: ListInboxEmailsOpts = {}
): Promise<ListInboxEmailsResult> {
  const labels = [
    ...new Set((opts.labels ?? []).map((value) => value.trim()).filter(Boolean)),
  ];
  const monitors = [
    ...new Set(
      (opts.monitors ?? [])
        .map((value) => accountIdFromEmail(value))
        .filter(Boolean)
    ),
  ];
  const tos = [
    ...new Set(
      (opts.tos ?? [])
        .map((value) => extractEmailAddress(value) || value.trim().toLowerCase())
        .filter(Boolean)
    ),
  ];
  const limit = Math.min(Math.max(opts.limit ?? 40, 1), 100);
  const requestedPage = Math.max(opts.page ?? 1, 1);

  const and: Record<string, unknown>[] = [];
  if (labels.length) {
    and.push({
      $or: labels.map((label) => ({
        labelName: { $regex: `^${escapeRegex(label)}$`, $options: "i" },
      })),
    });
  } else {
    and.push({ ...INBOX_VISIBLE });
  }
  if (monitors.length) {
    and.push({ monitorEmail: { $in: monitors } });
  }
  if (tos.length) {
    and.push({
      $or: tos.map((email) => ({
        to: { $regex: escapeRegex(email), $options: "i" },
      })),
    });
  }
  if (opts.since) {
    const since = new Date(opts.since);
    if (Number.isFinite(since.getTime())) {
      and.push({ processedAt: { $gt: since } });
    }
  }
  const baseFilter: Record<string, unknown> = and.length === 1 ? and[0]! : { $and: and };

  const db = await getDb();
  const collection = db.collection<ProcessedGmailMessage>(
    collections.gmailProcessedMessages
  );
  const total = await collection.countDocuments(baseFilter);
  const maxPage = Math.max(1, Math.ceil(total / limit) || 1);
  const page = Math.min(requestedPage, maxPage);
  const skip = (page - 1) * limit;

  const recent = total
    ? await collection
        .find(baseFilter)
        .sort({ processedAt: -1 })
        .skip(skip)
        .limit(limit)
        .toArray()
    : [];

  if (recent.length === 0) {
    return { emails: [], total, page, limit };
  }

  // Admin inbox groups conversations; skip expansion when filtering to specific labels
  // so paginated bidder lists stay exact matches.
  if (labels.length) {
    return { emails: recent.map(mapInboxRow), total, page, limit };
  }

  const threadIds = [
    ...new Set(recent.map((row) => row.threadId?.trim() || row._id)),
  ];

  const threadFilter: Record<string, unknown> = {
    ...INBOX_VISIBLE,
    $or: [
      { threadId: { $in: threadIds } },
      { _id: { $in: threadIds }, threadId: { $exists: false } },
    ],
  };
  if (monitors.length) {
    threadFilter.monitorEmail = { $in: monitors };
  }

  const threadRows = await collection
    .find(threadFilter)
    .sort({ processedAt: -1 })
    .limit(300)
    .toArray();

  const byId = new Map<string, ProcessedGmailMessage>();
  for (const row of threadRows) byId.set(row._id, row);
  for (const row of recent) byId.set(row._id, row);

  const emails = [...byId.values()]
    .map(mapInboxRow)
    .sort(
      (a, b) =>
        new Date(b.processedAt).getTime() - new Date(a.processedAt).getTime()
    );
  return { emails, total, page, limit };
}

/** All visible processed messages in one Gmail thread. */
export async function listInboxThreadEmails(
  threadId: string
): Promise<InboxEmailItem[]> {
  const id = threadId.trim();
  if (!id) return [];
  const db = await getDb();
  const rows = await db
    .collection<ProcessedGmailMessage>(collections.gmailProcessedMessages)
    .find({
      ...INBOX_VISIBLE,
      $or: [{ threadId: id }, { _id: id, threadId: { $exists: false } }],
    })
    .sort({ processedAt: 1 })
    .limit(100)
    .toArray();

  return rows.map(mapInboxRow);
}
