import { createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";
import { ObjectId } from "mongodb";
import { resolveAvatarUrl } from "./avatar";
import { sessionVersionOf } from "./auth";
import { collections, getDb } from "./db";

const CODE_TTL_MS = 2 * 60 * 1000;
const TOKEN_TTL_SEC = 30 * 24 * 60 * 60;

export type DesktopProfile = {
  id: string;
  name: string;
  email: string;
  avatarUrl: string;
};

type TokenPayload = {
  sub: string;
  sv: number;
  exp: number;
};

type UserRow = {
  _id: ObjectId;
  email?: string;
  name?: string;
  avatar?: string | null;
  banned?: boolean;
  sessionVersion?: number;
};

function secret(): string {
  const value = process.env.NEXTAUTH_SECRET;
  if (!value) throw new Error("NEXTAUTH_SECRET is not set");
  return value;
}

function base64Url(value: Buffer): string {
  return value.toString("base64url");
}

function displayName(name: unknown, email: string): string {
  if (typeof name === "string" && name.trim()) return name.trim();
  const local = email.split("@")[0]?.trim();
  return local || email;
}

export function requestOrigin(request: Request): string {
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (forwardedHost) return `${forwardedProto || "https"}://${forwardedHost}`;
  return new URL(request.url).origin;
}

function absoluteAvatar(avatar: string | null | undefined, origin: string): string {
  const path = resolveAvatarUrl(avatar);
  if (/^https?:\/\//i.test(path)) return path;
  return new URL(path, `${origin}/`).href;
}

function signToken(payload: TokenPayload): string {
  const body = base64Url(Buffer.from(JSON.stringify(payload)));
  const sig = base64Url(createHmac("sha256", secret()).update(body).digest());
  return `${body}.${sig}`;
}

function readToken(token: string): TokenPayload | null {
  const [body, sig] = token.split(".");
  if (!body || !sig || token.split(".").length !== 2) return null;
  const expected = base64Url(createHmac("sha256", secret()).update(body).digest());
  const actual = Buffer.from(sig);
  const wanted = Buffer.from(expected);
  if (actual.length !== wanted.length || !timingSafeEqual(actual, wanted)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Partial<TokenPayload>;
    if (!payload.sub || !ObjectId.isValid(payload.sub)) return null;
    if (typeof payload.exp !== "number" || payload.exp * 1000 <= Date.now()) return null;
    return { sub: payload.sub, sv: sessionVersionOf(payload.sv), exp: payload.exp };
  } catch {
    return null;
  }
}

async function loadAccount(id: ObjectId): Promise<{ user: UserRow; sessionVersion: number } | null> {
  const db = await getDb();
  const user = await db.collection<UserRow>(collections.users).findOne(
    { _id: id },
    { projection: { email: 1, name: 1, avatar: 1, banned: 1, sessionVersion: 1 } }
  );
  if (!user || user.banned === true || typeof user.email !== "string" || !user.email.trim()) return null;
  return { user, sessionVersion: sessionVersionOf(user.sessionVersion) };
}

function toProfile(user: UserRow, origin: string): DesktopProfile {
  const email = user.email?.trim() ?? "";
  return {
    id: user._id.toString(),
    name: displayName(user.name, email),
    email,
    avatarUrl: absoluteAvatar(user.avatar, origin),
  };
}

export async function issueDesktopLoginCode(userId: string): Promise<string> {
  if (!ObjectId.isValid(userId)) throw new Error("Invalid user");
  const code = randomBytes(32).toString("base64url");
  const db = await getDb();
  const now = new Date();
  await db.collection(collections.desktopLoginCodes).deleteMany({ expiresAt: { $lt: now } });
  await db.collection(collections.desktopLoginCodes).insertOne({
    codeHash: createHash("sha256").update(code).digest("hex"),
    userId: new ObjectId(userId),
    expiresAt: new Date(now.getTime() + CODE_TTL_MS),
    createdAt: now,
  });
  return code;
}

export function desktopDeepLink(code: string): string {
  return `cuiz://auth?code=${encodeURIComponent(code)}`;
}

export async function exchangeDesktopLoginCode(
  code: string,
  origin: string
): Promise<{ token: string; user: DesktopProfile } | null> {
  if (!/^[A-Za-z0-9_-]{20,128}$/.test(code)) return null;
  const db = await getDb();
  const record = await db
    .collection<{ codeHash: string; userId: ObjectId; expiresAt: Date }>(collections.desktopLoginCodes)
    .findOneAndDelete({
      codeHash: createHash("sha256").update(code).digest("hex"),
      expiresAt: { $gt: new Date() },
    });
  if (!record?.userId) return null;
  const account = await loadAccount(record.userId);
  if (!account) return null;
  const token = signToken({
    sub: account.user._id.toString(),
    sv: account.sessionVersion,
    exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SEC,
  });
  return { token, user: toProfile(account.user, origin) };
}

export async function readDesktopProfile(token: string, origin: string): Promise<DesktopProfile | null> {
  const payload = readToken(token);
  if (!payload) return null;
  const account = await loadAccount(new ObjectId(payload.sub));
  if (!account || account.sessionVersion !== payload.sv) return null;
  return toProfile(account.user, origin);
}

export function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  return match?.[1] ?? null;
}
