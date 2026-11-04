import type { Db } from "mongodb";
import { collections } from "@/lib/db";
import { SITE_URL } from "@/lib/siteUrl";

/** Bot scopes: post as the app, and list public/private channels it has been invited to. */
export const SLACK_BOT_SCOPES = ["chat:write", "channels:read", "groups:read"] as const;
export const SLACK_SETTINGS_DOC_ID = "global" as const;

/** One workspace install stored on the Slack app document. Bot token stays server-side. */
export type SlackWorkspaceInstall = {
  teamId: string;
  teamName: string;
  botUserId: string;
  botToken: string;
  refreshToken?: string;
  tokenExpiresAt?: Date;
  scope: string;
  installedBy?: string;
  installedAt: Date;
  updatedAt: Date;
};

/** One Slack app. Client credentials and every workspace install live on this document. */
export type SlackSettingsDoc = {
  _id: string;
  clientId?: string;
  clientSecret?: string;
  workspaces?: SlackWorkspaceInstall[];
  updatedAt?: Date;
};

export type SlackWorkspacePublic = {
  teamId: string;
  teamName: string;
};

export type SlackAppCredentials = {
  clientId: string;
  clientSecret: string;
};

export type SlackIntegrationPublic = {
  configured: boolean;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  workspaces: SlackWorkspacePublic[];
};

export type SlackChannelOption = {
  id: string;
  name: string;
  isPrivate: boolean;
};

type SlackApiResponse = {
  ok: boolean;
  error?: string;
  needed?: string;
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  bot_user_id?: string;
  team?: { id?: string; name?: string };
  channel?: { is_member?: boolean; is_archived?: boolean };
  channels?: Array<{ id?: string; name?: string; is_private?: boolean; is_archived?: boolean }>;
  response_metadata?: { next_cursor?: string };
};

/** Origin Slack should send the user back to. Production always uses the public site. */
export function publicAppOrigin(request?: Request): string {
  if (process.env.NODE_ENV === "production") return SITE_URL.replace(/\/$/, "");

  const forwardedHost = request?.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProto = request?.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (forwardedHost) {
    const hostname = forwardedHost.split(":")[0] ?? "";
    if (hostname && hostname !== "localhost" && hostname !== "127.0.0.1") {
      return `${forwardedProto || "https"}://${forwardedHost}`;
    }
  }

  const env = (process.env.NEXTAUTH_URL ?? "").trim().replace(/\/$/, "");
  if (env) return env;
  if (request) return new URL(request.url).origin;
  return "http://localhost:3000";
}

export function publicAppUrl(request: Request, path: string): URL {
  return new URL(path, `${publicAppOrigin(request)}/`);
}

export function slackRedirectUri(): string {
  return `${publicAppOrigin()}/api/admin/slack/callback`;
}

function slackSettingsCollection(db: Db) {
  return db.collection<SlackSettingsDoc>(collections.slackSettings);
}

function workspaceList(doc: SlackSettingsDoc | null): SlackWorkspaceInstall[] {
  return Array.isArray(doc?.workspaces) ? doc.workspaces.filter((workspace) => workspace.teamId) : [];
}

async function loadSlackSettings(db: Db): Promise<SlackSettingsDoc | null> {
  return slackSettingsCollection(db).findOne({ _id: SLACK_SETTINGS_DOC_ID });
}

async function writeSlackSettings(db: Db, doc: SlackSettingsDoc): Promise<void> {
  await slackSettingsCollection(db).replaceOne({ _id: SLACK_SETTINGS_DOC_ID }, { ...doc, updatedAt: new Date() }, { upsert: true });
}

export async function loadSlackAppCredentials(db: Db): Promise<SlackAppCredentials | null> {
  const doc = await loadSlackSettings(db);
  const clientId = doc?.clientId?.trim() ?? "";
  const clientSecret = doc?.clientSecret?.trim() ?? "";
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export function buildSlackAuthUrl(clientId: string, state: string): string {
  const params = new URLSearchParams({
    client_id: clientId,
    scope: SLACK_BOT_SCOPES.join(","),
    redirect_uri: slackRedirectUri(),
    state,
  });
  return `https://slack.com/oauth/v2/authorize?${params.toString()}`;
}

function slackErrorMessage(method: string, json: SlackApiResponse): string {
  if (
    json.error === "invalid_auth" ||
    json.error === "token_revoked" ||
    json.error === "token_expired" ||
    json.error === "account_inactive"
  ) {
    return "Reconnect this Slack workspace";
  }
  if (json.error === "missing_scope") {
    return "Reconnect this Slack workspace so the app can read channels and post messages";
  }
  const needed = json.needed ? ` (needs ${json.needed})` : "";
  return `Slack ${method} failed: ${json.error || "unknown error"}${needed}`;
}

async function slackOauthAccess(
  credentials: SlackAppCredentials,
  params: Record<string, string>
): Promise<SlackApiResponse> {
  const res = await fetch("https://slack.com/api/oauth.v2.access", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
      ...params,
    }),
  });
  const json = (await res.json().catch(() => null)) as SlackApiResponse | null;
  if (!json?.ok) {
    throw new Error(json ? slackErrorMessage("oauth.v2.access", json) : "Slack OAuth failed");
  }
  return json;
}

function expiryFromSeconds(expiresIn: unknown): Date | undefined {
  const seconds = Number(expiresIn);
  if (!Number.isFinite(seconds) || seconds <= 0) return undefined;
  return new Date(Date.now() + seconds * 1000);
}

export async function exchangeSlackCode(
  db: Db,
  code: string,
  installedBy: string
): Promise<SlackWorkspacePublic> {
  const credentials = await loadSlackAppCredentials(db);
  if (!credentials) throw new Error("Save the Slack client ID and secret first");
  const json = await slackOauthAccess(credentials, {
    code,
    redirect_uri: slackRedirectUri(),
  });
  const teamId = json.team?.id?.trim() ?? "";
  const teamName = json.team?.name?.trim() || teamId;
  const botToken = json.access_token?.trim() ?? "";
  if (!teamId || !botToken) throw new Error("Slack did not return a workspace token");

  const now = new Date();
  const tokenExpiresAt = expiryFromSeconds(json.expires_in);
  const current = (await loadSlackSettings(db)) ?? {
    _id: SLACK_SETTINGS_DOC_ID,
    clientId: credentials.clientId,
    clientSecret: credentials.clientSecret,
    workspaces: [],
  };
  const workspaces = workspaceList(current);
  const previous = workspaces.find((workspace) => workspace.teamId === teamId);
  const next: SlackWorkspaceInstall = {
    teamId,
    teamName,
    botUserId: json.bot_user_id?.trim() ?? "",
    botToken,
    scope: json.scope?.trim() || SLACK_BOT_SCOPES.join(","),
    installedBy,
    installedAt: previous?.installedAt ?? now,
    updatedAt: now,
  };
  if (json.refresh_token) next.refreshToken = json.refresh_token;
  if (tokenExpiresAt) next.tokenExpiresAt = tokenExpiresAt;
  const rest = workspaces.filter((workspace) => workspace.teamId !== teamId);
  await writeSlackSettings(db, { ...current, workspaces: [...rest, next] });
  return { teamId, teamName };
}

export async function listSlackWorkspaces(db: Db): Promise<SlackWorkspacePublic[]> {
  const workspaces = workspaceList(await loadSlackSettings(db));
  return workspaces
    .map((workspace) => ({
      teamId: workspace.teamId,
      teamName: workspace.teamName || workspace.teamId,
    }))
    .sort((a, b) => a.teamName.localeCompare(b.teamName, undefined, { sensitivity: "base" }));
}

export async function slackIntegration(db: Db): Promise<SlackIntegrationPublic> {
  const credentials = await loadSlackAppCredentials(db);
  return {
    configured: Boolean(credentials),
    clientId: credentials?.clientId ?? "",
    clientSecret: credentials?.clientSecret ?? "",
    redirectUri: slackRedirectUri(),
    workspaces: await listSlackWorkspaces(db),
  };
}

export async function saveSlackAppCredentials(
  db: Db,
  clientId: string,
  clientSecret: string
): Promise<SlackIntegrationPublic> {
  const nextId = clientId.trim();
  if (!nextId) throw new Error("Client ID is required");
  const nextSecret = clientSecret.trim();
  const current = (await loadSlackSettings(db)) ?? {
    _id: SLACK_SETTINGS_DOC_ID,
    workspaces: [],
  };
  const keptSecret = nextSecret || current.clientSecret?.trim() || "";
  if (!keptSecret) throw new Error("Client secret is required");
  await writeSlackSettings(db, {
    ...current,
    _id: SLACK_SETTINGS_DOC_ID,
    clientId: nextId,
    clientSecret: keptSecret,
    workspaces: workspaceList(current),
  });
  return slackIntegration(db);
}

export async function disconnectSlackWorkspace(db: Db, teamId: string): Promise<SlackIntegrationPublic> {
  const id = teamId.trim();
  if (!id) throw new Error("Workspace is required");
  const current = await loadSlackSettings(db);
  if (!current) return slackIntegration(db);
  await writeSlackSettings(db, {
    ...current,
    workspaces: workspaceList(current).filter((workspace) => workspace.teamId !== id),
  });
  return slackIntegration(db);
}

async function refreshInstallation(db: Db, workspace: SlackWorkspaceInstall): Promise<string> {
  if (!workspace.refreshToken) throw new Error("Reconnect this Slack workspace");
  const credentials = await loadSlackAppCredentials(db);
  if (!credentials) throw new Error("Save the Slack client ID and secret first");
  const json = await slackOauthAccess(credentials, {
    grant_type: "refresh_token",
    refresh_token: workspace.refreshToken,
  });
  const botToken = json.access_token?.trim() ?? "";
  if (!botToken) throw new Error("Reconnect this Slack workspace");
  const tokenExpiresAt = expiryFromSeconds(json.expires_in);
  const current = await loadSlackSettings(db);
  if (!current) throw new Error("Connect this Slack workspace first");
  const next: SlackWorkspaceInstall = {
    ...workspace,
    botToken,
    updatedAt: new Date(),
  };
  if (json.refresh_token) next.refreshToken = json.refresh_token;
  else delete next.refreshToken;
  if (tokenExpiresAt) next.tokenExpiresAt = tokenExpiresAt;
  else delete next.tokenExpiresAt;
  await writeSlackSettings(db, {
    ...current,
    workspaces: workspaceList(current).map((item) => (item.teamId === workspace.teamId ? next : item)),
  });
  return botToken;
}

export async function getSlackBotToken(db: Db, teamId: string): Promise<string> {
  const id = teamId.trim();
  const workspace = workspaceList(await loadSlackSettings(db)).find((item) => item.teamId === id);
  if (!workspace?.botToken) throw new Error("Connect this Slack workspace first");
  const expires = workspace.tokenExpiresAt ? new Date(workspace.tokenExpiresAt).getTime() : 0;
  if (workspace.refreshToken && expires && expires < Date.now() + 60_000) {
    return refreshInstallation(db, workspace);
  }
  return workspace.botToken;
}

async function slackRequest(
  token: string,
  method: string,
  params: Record<string, string>,
  httpMethod: "GET" | "POST" = "GET"
): Promise<SlackApiResponse> {
  const url = new URL(`https://slack.com/api/${method}`);
  let body: string | undefined;
  if (httpMethod === "GET") {
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  } else {
    body = JSON.stringify(params);
  }
  const res = await fetch(url, {
    method: httpMethod,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(httpMethod === "POST" ? { "Content-Type": "application/json; charset=utf-8" } : {}),
    },
    body,
  });
  const json = (await res.json().catch(() => null)) as SlackApiResponse | null;
  if (!json) throw new Error(`Slack ${method} failed`);
  return json;
}

async function slackApi(
  token: string,
  method: string,
  params: Record<string, string>,
  httpMethod: "GET" | "POST" = "GET"
): Promise<SlackApiResponse> {
  const json = await slackRequest(token, method, params, httpMethod);
  if (!json.ok) throw new Error(slackErrorMessage(method, json));
  return json;
}

/** Channels the installed app has been invited to. */
export async function listSlackChannels(token: string): Promise<SlackChannelOption[]> {
  const out: SlackChannelOption[] = [];
  const seen = new Set<string>();
  let cursor = "";
  for (let page = 0; page < 15; page++) {
    const params: Record<string, string> = {
      types: "public_channel,private_channel",
      exclude_archived: "true",
      limit: "200",
    };
    if (cursor) params.cursor = cursor;
    const json = await slackApi(token, "users.conversations", params);
    for (const channel of json.channels ?? []) {
      const id = channel.id?.trim() ?? "";
      const name = channel.name?.trim() ?? "";
      if (!id || !name || channel.is_archived || seen.has(id)) continue;
      seen.add(id);
      out.push({ id, name, isPrivate: Boolean(channel.is_private) });
    }
    const next = json.response_metadata?.next_cursor?.trim() ?? "";
    if (!next || next === cursor) break;
    cursor = next;
  }
  out.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  return out;
}

export async function listSlackChannelsForTeam(db: Db, teamId: string): Promise<SlackChannelOption[]> {
  const token = await getSlackBotToken(db, teamId);
  return listSlackChannels(token);
}

export async function assertSlackChannelAvailable(db: Db, teamId: string, channelId: string): Promise<void> {
  const token = await getSlackBotToken(db, teamId);
  const json = await slackRequest(token, "conversations.info", { channel: channelId });
  if (!json.ok) {
    if (json.error === "channel_not_found" || json.error === "not_in_channel") {
      throw new Error("Invite the Slack app to that channel before saving");
    }
    throw new Error(slackErrorMessage("conversations.info", json));
  }
  if (json.channel?.is_archived) throw new Error("That Slack channel is archived");
  if (!json.channel?.is_member) throw new Error("Invite the Slack app to that channel before saving");
}

export async function postSlackChatMessage(token: string, channelId: string, text: string): Promise<void> {
  await slackApi(token, "chat.postMessage", { channel: channelId, text }, "POST");
}
